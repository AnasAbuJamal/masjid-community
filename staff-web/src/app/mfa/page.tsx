"use client";
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";

type Info = {
  role: string;
  email: string;
  mfaRequired: boolean;
  mfaSetupRequired: boolean;
  isVerified: boolean;
  mfaEnabled: boolean;
};

export default function MfaGate() {
  const [user, setUser] = useState<Info | null>(null);
  const [password, setPassword] = useState("");
  const [secret, setSecret] = useState("");
  const [otpauthUri, setOtpauthUri] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const read = useCallback(async () => {
    try {
      const r = await fetch("/api/v1/auth/me", { cache: "no-store" });
      const v = await r.json();
      if (!v.data) {
        window.location.replace("/");
        return;
      }
      const enroll = new URLSearchParams(window.location.search).get("enroll") === "1";
      const memberEnrollment = enroll && v.data.role === "member";
      setUser({
        ...v.data,
        mfaSetupRequired: v.data.mfaSetupRequired || (memberEnrollment && !v.data.mfaEnabled),
      });
      if (
        !v.data.mfaRequired &&
        !memberEnrollment &&
        (v.data.role !== "staff" || !v.data.mfaSetupRequired)
      ) {
        window.location.replace(
          v.data.role === "finance" ? "/admin/finance" : v.data.role === "staff" ? "/staff" : "/admin"
        );
      }
    } catch {
      setError("Could not check your current sign-in status.");
    }
  }, []);

  useEffect(() => {
    void read();
  }, [read]);

  async function action(endpoint: string, body: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/v1/auth/" + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error?.message || "Authenticator request failed.");
      if (endpoint === "mfa-setup") {
        const uri = typeof result.data?.otpauthUri === "string" ? result.data.otpauthUri : "";
        setSecret(result.data.secret);
        setOtpauthUri(uri);
        if (uri.startsWith("otpauth://")) {
          // Rendered strictly in-browser as a data URL; the MFA secret never leaves this device.
          const dataUrl = await QRCode.toDataURL(uri, {
            errorCorrectionLevel: "M",
            margin: 2,
            width: 240,
            color: { dark: "#122B43", light: "#FFFFFF" },
          });
          setQrDataUrl(dataUrl);
        } else {
          setQrDataUrl("");
        }
        setNotice(
          "Scan the QR code with Duo Mobile, Google Authenticator, or Apple Passwords, then enter the 6-digit code."
        );
      } else if (
        endpoint === "mfa-enable" &&
        Array.isArray(result.data?.recoveryCodes) &&
        result.data.recoveryCodes.length
      ) {
        setRecoveryCodes(result.data.recoveryCodes);
        setQrDataUrl("");
        setOtpauthUri("");
        setSecret("");
        setNotice(
          "MFA enabled. Save these one-time recovery codes offline before continuing; they will not be shown again."
        );
      } else {
        setNotice("MFA verified. Opening your authorized workspace.");
        await read();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Authenticator request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="panel narrow">
        <div className="brand">
          <span className="mark">✧</span>
          <span>Masjid Community · Security</span>
        </div>
        <div className="section">
          <p className="eyebrow">PRIVILEGED ACCESS</p>
          <h1>Protect your community.</h1>
          <p className="small">
            Administrators and finance officers must use an authenticator. Confidential-care staff
            must enroll and verify their authenticator too. Codes cannot be reused.
          </p>
        </div>
        {user?.isVerified === false ? (
          <p className="notice">Verify your email address before enrolling in MFA.</p>
        ) : null}
        {recoveryCodes.length ? (
          <div className="notice" role="status">
            <p className="small">
              <strong>One-time recovery codes (store offline):</strong>
            </p>
            <ul style={{ fontFamily: "monospace", paddingLeft: 18, margin: "8px 0" }}>
              {recoveryCodes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <button className="primary" onClick={() => void read()}>
              I have saved my codes — continue
            </button>
          </div>
        ) : null}
        {user?.mfaSetupRequired && !recoveryCodes.length ? (
          <div className="form">
            <div className="field">
              <label htmlFor="password">Confirm your account password</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <button
              className="secondary"
              disabled={busy || !password || !user.isVerified}
              onClick={() => void action("mfa-setup", { password })}
            >
              {secret ? "Regenerate authenticator QR code" : "Generate authenticator QR code"}
            </button>
            {secret ? (
              <div className="notice" style={{ textAlign: "center" }}>
                {qrDataUrl ? (
                  <div
                    style={{
                      display: "inline-block",
                      background: "#ffffff",
                      padding: 10,
                      borderRadius: 16,
                      border: "1px solid #d7eaf8",
                      marginBottom: 12,
                    }}
                  >
                    <img
                      src={qrDataUrl}
                      width={220}
                      height={220}
                      alt="Scan this QR code in Duo Mobile, Google Authenticator, or another authenticator app"
                      style={{ display: "block", width: 220, height: 220 }}
                    />
                  </div>
                ) : null}
                <p className="small" style={{ marginBottom: 10 }}>
                  Scan with <strong>Duo Mobile</strong>, <strong>Google Authenticator</strong>,{" "}
                  <strong>Microsoft Authenticator</strong>, or your phone camera.
                </p>
                {otpauthUri.startsWith("otpauth://") ? (
                  <p style={{ margin: "0 0 12px" }}>
                    <a className="secondary" href={otpauthUri} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                      Open in authenticator app
                    </a>
                  </p>
                ) : null}
                <details style={{ textAlign: "left", marginTop: 8 }}>
                  <summary className="small" style={{ cursor: "pointer" }}>
                    Enter key manually instead
                  </summary>
                  <p className="small" style={{ marginTop: 8, overflowWrap: "anywhere" }}>
                    <code>{secret}</code>
                  </p>
                </details>
              </div>
            ) : null}
          </div>
        ) : null}
        {!recoveryCodes.length ? (
          <div className="form section">
            <div className="field">
              <label htmlFor="otp">Authenticator code (6 digits)</label>
              <input
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="[0-9]{6}"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <button
              className="primary"
              disabled={busy || !user || code.length !== 6 || (!!user.mfaSetupRequired && !secret)}
              onClick={() => void action(user?.mfaSetupRequired ? "mfa-enable" : "mfa-verify", { code })}
            >
              {busy ? "Checking…" : "Continue securely"}
            </button>
          </div>
        ) : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : null}
        {user?.role === "member" ? (
          <p className="small">
            If you opened this page for a staff invitation, return to your original one-time
            invitation link after enabling or verifying your authenticator. No staff permissions are
            granted here.
          </p>
        ) : null}
        {typeof window !== "undefined" &&
        new URLSearchParams(window.location.hash.slice(1)).has("invite") ? (
          <a
            href={
              "/invite#token=" +
              encodeURIComponent(
                new URLSearchParams(window.location.hash.slice(1)).get("invite") || ""
              )
            }
          >
            Return to my invitation
          </a>
        ) : null}
        <a href="/visit">Public mosque website</a>
      </section>
    </main>
  );
}
