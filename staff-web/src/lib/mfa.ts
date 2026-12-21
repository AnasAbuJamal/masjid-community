import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import {HttpError} from "./http";
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const recoveryAlphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function parseKey(raw:string|undefined):Buffer|null{
  if(!raw)return null;
  if(!/^[a-f0-9]{64}$/i.test(raw))throw new HttpError(503,"MFA_NOT_CONFIGURED","Authenticator encryption must be configured by the operator.");
  return Buffer.from(raw,"hex");
}
function encodingKey():Buffer {
  const key=parseKey(process.env.MFA_ENCRYPTION_KEY);
  if(!key)throw new HttpError(503,"MFA_NOT_CONFIGURED","Authenticator encryption must be configured by the operator.");
  return key;
}
function previousEncodingKey():Buffer|null{
  return parseKey(process.env.MFA_ENCRYPTION_KEY_PREVIOUS);
}
export function currentMfaKeyVersion():number{
  const parsed=Number(process.env.MFA_KEY_VERSION||"1");
  return Number.isSafeInteger(parsed)&&parsed>=1&&parsed<=1000?parsed:1;
}
export function generateMfaSecret():string{
  const bytes=randomBytes(20);
  let carry=0,bits=0,text="";
  for(const value of bytes){carry=(carry<<8)|value;bits+=8;while(bits>=5){bits-=5;text+=alphabet[(carry>>>bits)&31];}}
  if(bits>0)text+=alphabet[(carry<<(5-bits))&31];
  return text;
}
function decodeBase32(value:string):Buffer{
  let carry=0,bits=0;const result:number[]=[];
  for(const ch of value.toUpperCase().replace(/=+$/,"")){
    const digit=alphabet.indexOf(ch);if(digit<0)throw new Error("Invalid authenticator key.");
    carry=(carry<<5)|digit;bits+=5;
    if(bits>=8){bits-=8;result.push((carry>>>bits)&255);}
  }
  return Buffer.from(result);
}
export function encryptMfaSecret(value:string):string{
  const iv=randomBytes(12);
  const version=currentMfaKeyVersion();
  const cipher=createCipheriv("aes-256-gcm",encodingKey(),iv);
  const ciphertext=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);
  const packed=[iv,cipher.getAuthTag(),ciphertext].map(x=>x.toString("base64url")).join(".");
  return `v2:${version}:${packed}`;
}
function decryptWithKey(packed:string,key:Buffer):string{
  const components=packed.split(".");
  if(components.length!==3)throw new Error("Malformed secret");
  const [iv,tag,body]=components.map(x=>Buffer.from(x,"base64url"));
  const decipher=createDecipheriv("aes-256-gcm",key,iv);decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body),decipher.final()]).toString("utf8");
}
export function decryptMfaSecretWithMeta(value:string):{secret:string;keyVersion:number;needsRotation:boolean}{
  const isV2=value.startsWith("v2:");
  let version=1;
  let packed=value;
  if(isV2){
    const parts=value.split(":");
    if(parts.length!==3||!/^\d+$/.test(parts[1]))throw new HttpError(503,"MFA_KEY_INVALID","Authenticator configuration needs administrator attention.");
    version=Number(parts[1]);
    packed=parts[2];
  }
  const active=encodingKey();
  const currentVersion=currentMfaKeyVersion();
  try{
    const secret=decryptWithKey(packed,active);
    return {secret,keyVersion:version,needsRotation:!isV2||version!==currentVersion};
  }catch{
    const previous=previousEncodingKey();
    if(previous){
      try{
        const secret=decryptWithKey(packed,previous);
        return {secret,keyVersion:version,needsRotation:true};
      }catch{}
    }
    throw new HttpError(503,"MFA_KEY_INVALID","Authenticator configuration needs administrator attention.");
  }
}
export function decryptMfaSecret(value:string):string{
  return decryptMfaSecretWithMeta(value).secret;
}
function codeAt(secret:string,step:number){
  const count=Buffer.alloc(8);count.writeBigUInt64BE(BigInt(step));
  const digest=createHmac("sha1",decodeBase32(secret)).update(count).digest();
  const off=digest[digest.length-1]&0x0f;
  const value=(digest.readUInt32BE(off)&0x7fffffff)%1000000;
  return value.toString().padStart(6,"0");
}
export function verifyMfaCode(secret:string,code:string,now=Date.now()):number|null{
  if(!/^\d{6}$/.test(code))return null;
  const current=Math.floor(now/30000);
  for(const diff of [-1,0,1]){
    const step=current+diff;
    if(step<0)continue;
    const expected=codeAt(secret,step);
    if(timingSafeEqual(Buffer.from(expected),Buffer.from(code)))return step;
  }
  return null;
}
export function generateRecoveryCodes(count=10):string[]{
  const out:string[]=[];
  for(let i=0;i<count;i++){
    const bytes=randomBytes(12);
    let raw="";
    for(const b of bytes)raw+=recoveryAlphabet[b%recoveryAlphabet.length];
    out.push(`${raw.slice(0,4)}-${raw.slice(4,8)}-${raw.slice(8,12)}`);
  }
  return out;
}
export function normalizeRecoveryCode(input:string):string|null{
  const cleaned=input.trim().toUpperCase().replace(/[\s-]+/g,"");
  if(cleaned.length!==12||!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(cleaned))return null;
  return cleaned;
}
export function hashRecoveryCode(userId:string,normalizedCode:string):string{
  return createHash("sha256").update(`mfa-recovery-v1:${userId}:${normalizedCode}`,"utf8").digest("hex");
}
