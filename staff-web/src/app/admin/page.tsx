"use client";
import { useCallback, useEffect, useRef, useState } from "react";
type Data={applicationPage:{nextCursor:string|null;limit:number;status:string};organization:{name:string}|null;role:"admin"|"staff";counts:Record<string,number>;construction:{id:string;title:string;status:string}[];venues:{id:string;name:string;timeZone:string}[];prayers:{id:string;localDate:string;fajr:string;dhuhr:string;asr:string;maghrib:string;isha:string;published:boolean}[];announcements:{id:string;title:string;status:string}[];events:{id:string;title:string;status:string;startAt:string}[];applications:{id:string;status:string;decisionReason:string|null;reviewedAt:string|null;reviewedById:string|null;opportunity:{title:string};user:{firstName:string;lastName:string}}[]};
type Kind="announcement"|"event"|"program"|"campaign"|"volunteer"|"job"|"proposal"|"rental"|"article"|"construction"|"milestone";
const fields:Record<Kind,{key:string;label:string;type?:string}[]>={
 announcement:[{key:"title",label:"Headline"},{key:"body",label:"Announcement",type:"textarea"}],
 event:[{key:"title",label:"Event title"},{key:"description",label:"Details",type:"textarea"},{key:"location",label:"Displayed location"},
  {key:"venueId",label:"Verified venue (optional)"},
  {key:"category",label:"Gathering category (optional)"},
  {key:"audience",label:"Intended audience (optional)"},
  {key:"accessibilityNotes",label:"Reviewed accommodation details (optional)",type:"textarea"},
  {key:"startAt",label:"Start (local device time)",type:"datetime-local"},
  {key:"endAt",label:"End (local device time)",type:"datetime-local"},
  {key:"rsvpDeadlineAt",label:"RSVP deadline (optional, local time)",type:"datetime-local"},
  {key:"cancellationDeadlineAt",label:"Cancellation cutoff (optional, local time)",type:"datetime-local"},
  {key:"cancellationTerms",label:"Cancellation terms (optional)",type:"textarea"},
  {key:"capacity",label:"Capacity",type:"number"}],
 program:[{key:"title",label:"Program"},{key:"description",label:"Description",type:"textarea"}],
 campaign:[{key:"title",label:"Campaign title"},{key:"purpose",label:"Purpose",type:"textarea"},{key:"goalMinor",label:"Goal in cents",type:"number"}],
 volunteer:[{key:"title",label:"Opportunity"},{key:"description",label:"Description",type:"textarea"},{key:"startsAt",label:"Start",type:"datetime-local"},{key:"capacity",label:"Capacity",type:"number"}],
 job:[{key:"title",label:"Position"},{key:"company",label:"Organization"},{key:"description",label:"Details",type:"textarea"}],
 proposal:[{key:"title",label:"Proposal"},{key:"description",label:"Details",type:"textarea"}],
 rental:[{key:"title",label:"Resource"},{key:"description",label:"Description",type:"textarea"}],
 article:[{key:"title",label:"Article title"},{key:"body",label:"Article body",type:"textarea"}],
 construction:[{key:"title",label:"Project title"},{key:"description",label:"Project description",type:"textarea"},{key:"goalMinor",label:"Goal (minor units)",type:"number"}],
 milestone:[{key:"projectId",label:"Construction project"},{key:"title",label:"Milestone title"},{key:"description",label:"Milestone details",type:"textarea"},{key:"completedAt",label:"Completion time (optional)",type:"datetime-local"}],
};
const names:Record<Kind,string>={announcement:"Announcement",event:"Event",program:"School program",campaign:"Giving campaign",volunteer:"Volunteer opportunity",job:"Job",proposal:"Proposal",rental:"Rental resource",article:"Article",construction:"Construction project",milestone:"Construction milestone"};
const navGroups=[
 {title:"Overview",items:[
  {label:"Dashboard",href:"/admin",active:true},
  {label:"Public kiosk",href:"/kiosk",active:false},
  {label:"Mobile app & QR",href:"/download",active:false},
 ]},
 {title:"Worship",items:[
  {label:"Prayer review",href:"/admin/prayer-revisions",active:false},
  {label:"Worship calendar",href:"/admin/worship",active:false},
 ]},
 {title:"Community",items:[
  {label:"Community desk",href:"/admin/community",active:false},
  {label:"Gathering hosts",href:"/admin/event-hosts",active:false},
  {label:"Manage circles",href:"/admin/circles",active:false},
  {label:"Host circles",href:"/host/circles",active:false},
  {label:"Host check-in",href:"/host/check-in",active:false},
  {label:"Volunteer shifts",href:"/admin/volunteers",active:false},
  {label:"Job applications",href:"/admin/jobs",active:false},
 ]},
 {title:"Education",items:[
  {label:"School",href:"/admin/school",active:false},
  {label:"Teaching",href:"/admin/schoolwork",active:false},
  {label:"Tuition",href:"/admin/invoices",active:false},
 ]},
 {title:"Finance",items:[
  {label:"Verified giving",href:"/admin/finance",active:false},
  {label:"Finance controls",href:"/admin/finance/manage",active:false},
  {label:"Refund requests",href:"/admin/refunds",active:false},
  {label:"Reconciliation",href:"/admin/reconciliation",active:false},
 ]},
 {title:"Operations & Security",items:[
  {label:"Team & permissions",href:"/admin/team",active:false},
  {label:"Facility requests",href:"/admin/operations",active:false},
  {label:"Support desk",href:"/admin/support",active:false},
  {label:"Event analytics",href:"/admin/analytics",active:false},
  {label:"Privacy requests",href:"/admin/privacy",active:false},
  {label:"Protected audit",href:"/admin/integrity-audit",active:false},
 ]},
];
export default function Admin(){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [kind,setKind]=useState<Kind>("announcement"),[form,setForm]=useState<Record<string,string>>({}),[published,setPublished]=useState(false),[waitlistEnabled,setWaitlistEnabled]=useState(false),[busy,setBusy]=useState(false);
 const [accessibilityFeatures,setAccessibilityFeatures]=useState<string[]>([]);
 const [reviewStatus,setReviewStatus]=useState("all"),[reviewReasons,setReviewReasons]=useState<Record<string,string>>({});
 const [menuOpen,setMenuOpen]=useState(false);
 const refreshEpoch=useRef(0),selectedReviewStatus=useRef("all");
 const [reviewLoading,setReviewLoading]=useState(false);
 const reload=useCallback(async()=>{
  const epoch=++refreshEpoch.current,status=selectedReviewStatus.current;
  const current=()=>refreshEpoch.current===epoch&&selectedReviewStatus.current===status;
  setReviewLoading(true);setError("");
  setData(old=>old?{...old,applications:[],applicationPage:{...old.applicationPage,status,nextCursor:null}}:old);
  try{const res=await fetch("/api/v1/admin?applicationsStatus="+status,{cache:"no-store"});const json=await res.json();
   if(!current())return;
   if(!res.ok)throw new Error(json.error?.message||"Admin access required / يلزم تصريح الإدارة");
   if(json.data.applicationPage.status!==status)throw new Error("Review filter mismatch / عدم تطابق تصفية المراجعة");
   setData(json.data);setError("");
  }catch(e){if(current())setError(e instanceof Error?e.message:"Unable to connect / تعذر الاتصال");}
  finally{if(current())setReviewLoading(false);}
 },[]);
 useEffect(()=>{void reload();return ()=>{refreshEpoch.current++;};},[reload]);
 function changeReviewStatus(status:string){
  selectedReviewStatus.current=status;
  setReviewStatus(status);setReviewReasons({});
  void reload();
 }
 const set=(key:string,value:string)=>setForm(old=>({...old,[key]:value}));
 async function submit(){
  if(!data||busy||data.role!=="admin")return;
  setBusy(true);setError("");setNotice("");
  const raw:Record<string,unknown>={kind,published,...form,...(kind==="event"?{waitlistEnabled,accessibilityFeatures}:{})};
  for(const key of ["capacity","goalMinor"])if(raw[key]!==undefined&&raw[key]!=="")raw[key]=Number(raw[key]);
  for(const key of ["startAt","endAt","startsAt","completedAt","rsvpDeadlineAt","cancellationDeadlineAt"])
   if(raw[key])raw[key]=new Date(String(raw[key])).toISOString();
  for(const key of ["capacity","goalMinor","completedAt","rsvpDeadlineAt","cancellationDeadlineAt","cancellationTerms","venueId","category","audience","accessibilityNotes"])
   if(raw[key]==="")delete raw[key];
  try{const res=await fetch("/api/v1/admin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(raw)});const json=await res.json();if(!res.ok)throw new Error(json.error?.message||"Unable to save.");setNotice(names[kind]+" saved successfully.");setForm({});setPublished(false);setWaitlistEnabled(false);setAccessibilityFeatures([]);await reload();}
  catch(e){setError(e instanceof Error?e.message:"Save failed.");}
  finally{setBusy(false);}
 }
 async function decide(applicationId:string,decision:"approved"|"declined"){
  const reason=(reviewReasons[applicationId]||"").trim();
  if(busy||reviewLoading||data?.applicationPage.status!==selectedReviewStatus.current||!data.applications.some(a=>a.id===applicationId&&a.status==="submitted")||reason.length<5||reason.length>1000)return;
  setBusy(true);setError("");
  try{const res=await fetch("/api/v1/admin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"volunteer-decision",applicationId,decision,reason})});const json=await res.json();if(!res.ok)throw new Error(json.error?.message||"Decision failed.");setNotice("Decision saved / تم حفظ القرار.");await reload();}
  catch(e){setError(e instanceof Error?e.message:"Request failed.");}
  finally{setBusy(false);}
 }
 async function moreApplications(){
  if(!data?.applicationPage.nextCursor||busy||reviewLoading||data.applicationPage.status!==selectedReviewStatus.current)return;
  const epoch=++refreshEpoch.current,status=selectedReviewStatus.current,cursor=data.applicationPage.nextCursor;
  const current=()=>refreshEpoch.current===epoch&&selectedReviewStatus.current===status;
  setReviewLoading(true);setError("");
  try{const res=await fetch("/api/v1/admin?applicationsStatus="+status+"&applicationsCursor="+encodeURIComponent(cursor),{cache:"no-store"});
   const json=await res.json();if(!current())return;
   if(!res.ok)throw new Error(json.error?.message||"Unable to load / تعذر التحميل");
   if(json.data.applicationPage.status!==status)throw new Error("Review filter mismatch / عدم تطابق تصفية المراجعة");
   setData(old=>current()&&old?.applicationPage.status===status?{...old,applications:[...old.applications,...json.data.applications.filter((a:Data["applications"][number])=>!old.applications.some(x=>x.id===a.id))],applicationPage:json.data.applicationPage}:old);
  }catch(e){if(current())setError(e instanceof Error?e.message:"Unable to load / تعذر التحميل");}
  finally{if(current())setReviewLoading(false);}
 }
 async function logout(){await fetch("/api/v1/auth/logout",{method:"POST"});window.location.assign("/visit");}
 return <div className="admin-shell">
  <header className="admin-topbar">
   <div className="admin-topbar-left">
    <button type="button" className="admin-top-btn admin-menu-toggle" aria-expanded={menuOpen} aria-controls="admin-sidebar-nav" onClick={()=>setMenuOpen(o=>!o)}>{menuOpen?"Close":"Menu"}</button>
    <a className="admin-brand" href="/admin"><span className="mark" aria-hidden="true">✧</span><span>SILA Admin</span></a>
    {data?.organization?.name?<span className="admin-org-pill">{data.organization.name}</span>:null}
   </div>
   <div className="admin-topbar-right">
    <a className="admin-top-btn admin-top-btn-subtle" href="/visit">Public site</a>
    <button type="button" onClick={()=>void reload()} className="admin-top-btn">Refresh</button>
    <button type="button" onClick={()=>void logout()} className="admin-top-btn admin-top-btn-subtle">Sign out</button>
   </div>
  </header>
  <div className="admin-body">
   <aside id="admin-sidebar-nav" className={"admin-sidebar"+(menuOpen?" open":"")} aria-label="Admin navigation">
    {navGroups.map(group=><div className="admin-nav-group" key={group.title}>
     <p className="admin-nav-title">{group.title}</p>
     <nav className="admin-nav-list" aria-label={group.title}>
      {group.items.map(item=><a key={item.href} href={item.href} className={"admin-nav-link"+(item.active?" active":"")} aria-current={item.active?"page":undefined}><span className="admin-nav-dot" aria-hidden="true"/><span>{item.label}</span></a>)}
     </nav>
    </div>)}
   </aside>
   <main className="admin-main">
    <section className="admin-hero-banner" aria-label="Mosque overview">
     <div className="admin-hero-copy">
      <p className="eyebrow">{data?.organization?.name||"Masjid Administration"} · Control Center</p>
      <h1>Simple, calm mosque operations.</h1>
      <p>Manage verified prayer schedules, gatherings, education, and community services from one organized workspace.</p>
      <div className="admin-hero-actions">
       <a className="primary" href="/admin/prayer-revisions">Open prayer schedule review</a>
       <a className="secondary" href="/visit">View public website</a>
      </div>
     </div>
     <div className="admin-hero-media">
      <img src="/images/hero-mosque.png" width={1152} height={864} alt="Sunlit white limestone mosque courtyard and reflecting pool" />
     </div>
    </section>
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
    {!data?<section className="admin-card">{error?"Check your account permissions and connection.":"Loading administrative data…"}</section>:<>
     <section className="admin-stats-strip" aria-label="Operating overview">
      {Object.entries(data.counts).map(([key,value])=><div className="admin-stat-cell" key={key}>
       <strong className="admin-stat-num">{value.toLocaleString()}</strong>
       <span className="admin-stat-label">{key.replace(/([A-Z])/g," $1")}</span>
      </div>)}
     </section>
     <section className="admin-feature-grid" aria-label="Quick workspaces">
      <a className="admin-feature-card" href="/admin/prayer-revisions">
       <div className="admin-feature-thumb">
        <img src="/images/prayer-hall.png" width={900} height={675} alt="Peaceful sunlit mosque prayer hall arches" />
        <span className="admin-feature-num">01</span>
       </div>
       <div className="admin-feature-body">
        <h3>Prayer &amp; Worship</h3>
        <p>Draft, review, and publish verified daily prayer schedules and Friday sessions.</p>
        <div className="admin-feature-tags"><span className="admin-feature-tag">Salah</span><span className="admin-feature-tag">Jummah</span></div>
       </div>
      </a>
      <a className="admin-feature-card" href="/admin/community">
       <div className="admin-feature-thumb">
        <img src="/images/community-hall.png" width={900} height={675} alt="Welcoming modern mosque community lounge" />
        <span className="admin-feature-num">02</span>
       </div>
       <div className="admin-feature-body">
        <h3>Community &amp; Gatherings</h3>
        <p>Coordinate events, circles, facility bookings, and volunteer opportunities.</p>
        <div className="admin-feature-tags"><span className="admin-feature-tag">Events</span><span className="admin-feature-tag">Volunteers</span></div>
       </div>
      </a>
      <a className="admin-feature-card" href="/admin/school">
       <div className="admin-feature-thumb">
        <img src="/images/library-school.png" width={900} height={675} alt="Sunlit modern mosque library and learning room" />
        <span className="admin-feature-num">03</span>
       </div>
       <div className="admin-feature-body">
        <h3>School &amp; Learning</h3>
        <p>Oversee classes, teachers, family links, progress reports, and tuition.</p>
        <div className="admin-feature-tags"><span className="admin-feature-tag">Classes</span><span className="admin-feature-tag">Families</span></div>
       </div>
      </a>
     </section>
     <section className="admin-workspace-grid">
      <div className="admin-card">
       <div className="admin-card-head"><h2>Create &amp; publish</h2><p>Drafts remain hidden until published.</p></div>
       <div className="admin-pill-tabs" role="group" aria-label="Content type">
        {(Object.keys(names) as Kind[]).map(k=><button key={k} type="button" className={"admin-pill-tab"+(kind===k?" active":"")} onClick={()=>{setKind(k);setForm({});setPublished(false);setWaitlistEnabled(false);setAccessibilityFeatures([])}}>{names[k]}</button>)}
       </div>
       {data.role!=="admin"?<p className="notice">Your staff role is read-only in this workspace.</p>:<div className="form">
        <div className="admin-form-grid">
         {fields[kind].map(f=>{
          const full=f.type==="textarea"||f.key==="title"||f.key==="location"||f.key==="projectId";
          return <div className={"field"+(full?" field-full":"")} key={f.key}><label htmlFor={f.key}>{f.label}</label>{f.key==="venueId"?<select id={f.key} value={form[f.key]||""} onChange={e=>set(f.key,e.target.value)}><option value="">Unassigned venue</option>{data.venues.map(v=><option key={v.id} value={v.id}>{v.name} ({v.timeZone})</option>)}</select>
          :f.key==="category"||f.key==="audience"?<select id={f.key} value={form[f.key]||""} onChange={e=>set(f.key,e.target.value)}><option value="">Not specified</option>{(f.key==="category"?["lecture","workshop","community_meal","youth","service","other"]:["everyone","adults","families","youth","children","women","men"]).map(x=><option key={x} value={x}>{x.replaceAll("_"," ")}</option>)}</select>
          :f.key==="projectId"?<select id={f.key} value={form[f.key]||""} onChange={e=>set(f.key,e.target.value)}><option value="">Select project</option>{data.construction.map(p=><option key={p.id} value={p.id}>{p.title} · {p.status}</option>)}</select>:f.type==="textarea"?<textarea id={f.key} value={form[f.key]||""} onChange={e=>set(f.key,e.target.value)}/>:<input id={f.key} type={f.type||"text"} value={form[f.key]||""} onChange={e=>set(f.key,e.target.value)}/>}</div>;
         })}
        </div>
        {kind==="event"?<fieldset className="field" style={{border:"1px solid rgba(255,255,255,0.28)",borderRadius:14,padding:14}}><legend className="small" style={{fontWeight:700,padding:"0 6px"}}>Verified accessibility accommodations (only check confirmed features)</legend>
         <div className="actions">{([["step_free","Step-free access"],["hearing_support","Hearing support"],["quiet_space","Quiet space"]] as const).map(([id,label])=><label key={id} className="admin-check-row"><input type="checkbox" checked={accessibilityFeatures.includes(id)} onChange={e=>setAccessibilityFeatures(current=>e.target.checked?[...current,id]:current.filter(x=>x!==id))}/>{label}</label>)}</div>
         <p className="small" style={{marginBottom:0}}>If unknown, leave unchecked. Do not imply that every venue is accessible.</p>
        </fieldset>:null}
        {kind==="event"?<div className="field"><label className="admin-check-row"><input type="checkbox" checked={waitlistEnabled}
         onChange={e=>setWaitlistEnabled(e.target.checked)}/> Allow a waitlist when confirmed places are full</label>
         <p className="small" style={{marginBottom:0}}>Waitlisted members are not confirmed. When a confirmed attendee cancels, the earliest waitlisted member gets that place.</p>
        </div>:null}
        <div className="admin-form-footer">
         <label className="admin-check-row"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)}/> Publish for community</label>
         <button className="primary" onClick={()=>void submit()} disabled={busy}>{busy?"Saving…":"Save "+names[kind]}</button>
        </div>
       </div>}
      </div>
      <div className="admin-card">
       <div className="admin-card-head"><h2>Current operations</h2><p>Live schedules &amp; review queues.</p></div>
       <div className="admin-ops-section">
        <h3>Salah schedules</h3>
        {data.prayers.length?data.prayers.slice(0,6).map(p=><div className="admin-ops-row" key={p.id}><span>{p.localDate} · Fajr {p.fajr}</span><span className="pill">{p.published?"Published":"Draft"}</span></div>):<p className="small" style={{marginBottom:0}}>No prayer schedules entered yet.</p>}
       </div>
       <div className="admin-ops-section">
        <h3>Announcements</h3>
        {data.announcements.length?data.announcements.slice(0,6).map(p=><div className="admin-ops-row" key={p.id}><span>{p.title}</span><span className="pill">{p.status}</span></div>):<p className="small" style={{marginBottom:0}}>No announcements yet.</p>}
       </div>
       <div className="admin-ops-section">
        <h3>Volunteer review / مراجعة التطوع</h3>
        <div className="field"><label>Status / الحالة<select value={reviewStatus} disabled={busy} onChange={e=>changeReviewStatus(e.target.value)}><option value="all">All / الكل</option><option value="submitted">Awaiting review / بانتظار المراجعة</option><option value="approved">Approved / مقبول</option><option value="declined">Declined / مرفوض</option><option value="withdrawn">Withdrawn / مسحوب</option></select></label></div>
        {data.applications.length?data.applications.map(a=><div key={a.id} className="admin-review-card"><strong>{a.user.firstName} {a.user.lastName}</strong><p className="small" style={{margin:"4px 0 0"}}>{a.opportunity.title} · {a.status==="approved"?"Approved / مقبول":a.status==="declined"?"Declined / مرفوض":a.status==="withdrawn"?"Withdrawn / مسحوب":"Awaiting review / بانتظار المراجعة"}</p>
         {a.decisionReason&&<p className="small" style={{margin:"6px 0 0"}}>Decision reason / سبب القرار: {a.decisionReason}</p>}
         {a.reviewedAt&&<p className="small" style={{margin:"4px 0 0"}}>Reviewed / تمت المراجعة: <time dateTime={a.reviewedAt}>{new Date(a.reviewedAt).toISOString()} UTC</time> · {a.reviewedById}</p>}
         {a.status==="submitted"&&data.role==="admin"&&<><label className="small" style={{display:"block",marginTop:8,fontWeight:650}}>Decision reason (required, 5–1000 characters) / سبب القرار (مطلوب)<textarea minLength={5} maxLength={1000} required value={reviewReasons[a.id]||""} onChange={e=>setReviewReasons(old=>({...old,[a.id]:e.target.value}))}/></label><div className="actions" style={{marginTop:8}}><button className="secondary" disabled={busy||reviewLoading||data.applicationPage.status!==reviewStatus||(reviewReasons[a.id]||"").trim().length<5} onClick={()=>void decide(a.id,"approved")}>Approve / قبول</button><button className="secondary" disabled={busy||reviewLoading||data.applicationPage.status!==reviewStatus||(reviewReasons[a.id]||"").trim().length<5} onClick={()=>void decide(a.id,"declined")}>Decline / رفض</button></div></>}
        </div>):<p className="small" style={{margin:"8px 0 0"}}>{reviewLoading?"Loading applications / جارٍ تحميل الطلبات":"No matching applications / لا توجد طلبات مطابقة."}</p>}
        {data.applicationPage.nextCursor&&data.applicationPage.status===reviewStatus&&<button disabled={busy||reviewLoading} className="secondary" style={{marginTop:10}} onClick={()=>void moreApplications()}>Load more applications / عرض المزيد من الطلبات</button>}
       </div>
      </div>
     </section>
    </>}
    <footer className="footer">Every publication and decision must match the mosque&apos;s policies. Payments, verification and migration gates must pass before production release.</footer>
   </main>
  </div>
 </div>;
}
