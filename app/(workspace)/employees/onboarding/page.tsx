"use client";
import { PageHeader } from "@/components/layout/PageHeader";

import {useCallback,useEffect,useMemo,useState} from "react";
import {ONBOARDING_FOLLOW_UP,ONBOARDING_STEPS} from "@/lib/onboarding/steps";

import { PacketControls } from "@/components/onboarding/PacketControls";

type Case={id:string;employee_id:string;application_id:string|null;candidate_email:string;position:string;hourly_rate:number;status:string;invite_sent_at:string|null;candidate_ack_at:string|null;approved_at:string|null;start_date:string|null;created_at:string};
type Step={case_id:string;code:string;completed_at:string|null;completed_by:string|null};
type Employee={id:string;first_name:string;last_name:string;email:string|null;department:string;employment_type:string|null;employment_status:string};
type Application={id:string;full_name:string;email:string;status:string};
type Data={cases:Case[];steps:Step[];followUp:Step[];employees:Employee[];selectedApplications:Application[];screenings:{employee_id:string;status:string;conditional_offer_at:string|null}[]};
const statuses:Record<string,string>={draft:"Not invited",invited:"Invitation sent",in_progress:"In progress",ready_for_review:"Review needed",completed:"Ready for assignment",canceled:"Canceled"};

export default function EmployeeOnboarding(){
 const [data,setData]=useState<Data|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [mode,setMode]=useState<"indeed"|"application"|"employee">("indeed");
 const [applicationId,setApplicationId]=useState("");
 const [employeeId,setEmployeeId]=useState("");
 const [fullName,setFullName]=useState("");
 const [email,setEmail]=useState("");
 const [phone,setPhone]=useState("");
 const [position,setPosition]=useState<"Scrub Technician"|"Crew Lead"|"Lead Generator">("Scrub Technician");
 const [startDate,setStartDate]=useState("");
 const [chosen,setChosen]=useState("");
 const [references,setReferences]=useState<Record<string,string>>({});
 const refresh=useCallback(async()=>{
  const r=await fetch("/api/employees/onboarding",{cache:"no-store"});
  const json=await r.json();
  if(!r.ok)throw new Error(json.error||"Could not load onboarding.");
  setData(json);
  return json as Data;
 },[]);
 useEffect(()=>{const preset=new URLSearchParams(window.location.search).get("application");
  if(preset){setMode("application");setApplicationId(preset);}
  const employee=new URLSearchParams(window.location.search).get("employee");
  if(!preset&&employee){setMode("employee");setEmployeeId(employee);}
 },[]);
 useEffect(()=>{let active=true;void refresh().catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[refresh]);
 const selected=data?.cases.find(c=>c.id===chosen)??data?.cases[0];
 const person=data?.employees.find(e=>e.id===selected?.employee_id);
 const steps=(data?.steps??[]).filter(x=>x.case_id===selected?.id);
 const followUp=(data?.followUp??[]).filter(item=>item.case_id===selected?.id);
 const done=steps.filter(s=>s.completed_at).length;
 const eligible=data?.screenings.some(s=>s.employee_id===selected?.employee_id&&s.status==="cleared")??false;
 const allDone=ONBOARDING_STEPS.every(([code])=>steps.some(s=>s.code===code&&!!s.completed_at));
 const counts=useMemo(()=>{
  const cases=data?.cases??[];
  return [
   ["Pending",cases.filter(c=>c.status==="draft").length],
   ["Training",cases.filter(c=>["invited","in_progress","ready_for_review"].includes(c.status)).length],
   ["Approval",cases.filter(c=>c.status!=="completed"&&c.status!=="canceled"&&c.candidate_ack_at&&data?.screenings.some(s=>s.employee_id===c.employee_id&&s.status==="cleared")&&ONBOARDING_STEPS.every(([code])=>data?.steps.some(s=>s.case_id===c.id&&s.code===code&&s.completed_at))).length],
   ["Ready",cases.filter(c=>c.status==="completed").length],
   ["Follow-up",cases.filter(c=>c.status==="completed"&&ONBOARDING_FOLLOW_UP.some(([code])=>!data?.followUp.some(item=>item.case_id===c.id&&item.code===code&&item.completed_at))).length],
  ] as const;
 },[data]);
 async function execute(body:Record<string,unknown>,success:string){
  setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/employees/onboarding",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   const json=await r.json();
   if(!r.ok)throw new Error(json.error||"Onboarding action failed.");
   await refresh();
   if(json.caseId)setChosen(json.caseId);
   setNotice(success);
   return true;
  }catch(e){setError(e instanceof Error?e.message:"Onboarding action failed.");return false;}
  finally{setBusy(false);}
 }
 const canCreate=mode==="indeed"?!!fullName.trim()&&!!email.trim()&&!!phone.trim():mode==="application"?!!applicationId:!!employeeId;
 return <main className="space-y-6">
  <PageHeader eyebrow="Human Resources" title="Employee Onboarding" description="Prepare part-time W-2 Scrub Technicians and Crew Leads for their first assignment. Sensitive payroll, identity and screening documents remain in authorized systems." />
  {loading&&<p>Loading onboarding…</p>}
  {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
  {notice&&<p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-900">{notice}</p>}
  <div className="grid grid-cols-5 divide-x divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2">
   {counts.map(([title,count])=><div key={title} className="min-w-0 px-1 text-center"><p className="text-lg font-bold text-[var(--brand-green)]">{count}</p><p className="text-[11px] leading-tight text-[var(--muted)]">{title}</p></div>)}
  </div>
  <section className="rounded-2xl border bg-[var(--surface)] p-5 space-y-4">
   <h2 className="text-lg font-bold">Start new employee onboarding</h2>
   <label className="block text-sm font-semibold">Candidate source
    <select value={mode} onChange={e=>setMode(e.target.value as typeof mode)} className="mt-1 w-full rounded-lg border p-3">
     <option value="indeed">Indeed / external applicant</option>
     <option value="application">Selected StudioScrubz application</option>
     <option value="employee">Existing employee record</option>
    </select>
   </label>
   {mode==="indeed"&&<div className="grid gap-3 md:grid-cols-2">
    <label className="text-sm">Applicant name<input className="mt-1 w-full rounded-lg border p-3" value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="First and last name"/></label>
    <label className="text-sm">Applicant email<input type="email" className="mt-1 w-full rounded-lg border p-3" value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label className="text-sm">Phone (required)<input type="tel" autoComplete="tel" required maxLength={30} className="mt-1 w-full rounded-lg border p-3" value={phone} onChange={e=>setPhone(e.target.value)}/></label>
   </div>}
   {mode==="application"&&<label className="block text-sm">Selected applicant
     <select value={applicationId} onChange={e=>setApplicationId(e.target.value)} className="mt-1 w-full rounded-lg border p-3">
      <option value="">Choose selected applicant</option>
      {data?.selectedApplications.map(a=><option key={a.id} value={a.id}>{a.full_name} — {a.email}</option>)}
     </select>
   </label>}
   {mode==="employee"&&<label className="block text-sm">Employee
    <select value={employeeId} onChange={e=>setEmployeeId(e.target.value)} className="mt-1 w-full rounded-lg border p-3">
     <option value="">Choose employee</option>
     {data?.employees.filter(e=>e.department==="Scrub Technicians"&&e.employment_status==="Inactive"&&e.employment_type==="Part-Time").map(e=><option value={e.id} key={e.id}>{e.first_name} {e.last_name} — {e.employment_status}</option>)}
    </select>
   </label>}
   <div className="grid gap-3 md:grid-cols-2">
    <label className="block text-sm">Position
     <select value={position} onChange={e=>setPosition(e.target.value as typeof position)} className="mt-1 w-full rounded-lg border p-3">
      <option>Scrub Technician</option><option>Crew Lead</option><option>Lead Generator</option>
     </select>
    </label>
    <label className="block text-sm">Proposed start date (optional)
     <input className="mt-1 w-full rounded-lg border p-3" type="date" value={startDate} onChange={e=>setStartDate(e.target.value)}/>
    </label>
   </div>
   {position==="Lead Generator"?<p className="rounded-lg border p-3 text-sm">Lead Generator is a commission-based position. Use <a href="/applications" className="underline font-bold">Applications</a> to manage candidates. The separate agreement and onboarding workflow is not yet available; employee payroll paperwork will not be generated.</p>:<p className="text-sm text-[var(--muted)]">Starting pay: <strong>${position==="Crew Lead"?"27":"25"}/hour</strong>. Two company-guaranteed paid hours per scheduled shift; StudioScrubz provides supplies and equipment. This creates an inactive employee record for new external/selected candidates, not an active job assignment.</p>}
   <button disabled={busy||!canCreate||position==="Lead Generator"} onClick={()=>void execute({
    action:"create",source:mode,
    ...(mode==="indeed"?{fullName,email,phone}:mode==="application"?{applicationId}:{employeeId}),
    position,startDate
   },"Onboarding record created. Complete screening and verify each requirement before approval.")}
     className="rounded-lg bg-[var(--brand-green)] px-5 py-3 font-bold text-white disabled:opacity-50">
    {busy?"Processing…":"Start Onboarding"}
   </button>
  </section>
  <details className="rounded-2xl border bg-[var(--surface)] p-5">
   <summary className="cursor-pointer text-lg font-bold">Manage employee onboarding</summary>
   <div className="mt-4 space-y-4">
   <label className="block text-sm">Employee
    <select value={selected?.id??""} onChange={e=>setChosen(e.target.value)} className="mt-1 w-full rounded-lg border p-3">
     {!data?.cases.length&&<option value="">No onboarding cases yet</option>}
     {data?.cases.map(c=>{
      const emp=data.employees.find(e=>e.id===c.employee_id);
      return <option key={c.id} value={c.id}>{emp?.first_name} {emp?.last_name} — {statuses[c.status]??c.status}</option>;
     })}
    </select>
   </label>
   {selected&&<>
    <div className="rounded-xl bg-neutral-50 p-4 space-y-1">
     <h3 className="font-bold text-[var(--brand-green)]">{person?.first_name} {person?.last_name}</h3>
     <p className="text-sm">Position: {selected.position} · ${selected.hourly_rate}/hour · {selected.status==="invited"&&!selected.invite_sent_at?"Invitation delivery not confirmed":(statuses[selected.status]??selected.status)}</p>
     <p className="text-sm">Candidate orientation: {selected.candidate_ack_at?"Acknowledged":"Pending"}</p>
     <p className="text-sm">Conditional offer: {data?.screenings.some(s=>s.employee_id===selected.employee_id&&s.conditional_offer_at)?"Issued":"Pending"}</p>
     <p className="text-sm">Background Screening: <strong>{eligible?"Cleared":"Not cleared"}</strong></p>
     <p className="text-sm">First-shift requirements verified: <strong>{done}/{ONBOARDING_STEPS.length}</strong></p>
     <a className="text-sm font-semibold text-[var(--brand-green)] underline" href={`/employees/background-screening?employee=${encodeURIComponent(selected.employee_id)}`}>View Background Screening</a>
    </div>
    {selected.status==="draft"&&(!data?.screenings.some(screening=>screening.employee_id===selected.employee_id&&screening.status!=="not_started"))&&
     <details className="rounded-lg border p-4">
      <summary className="cursor-pointer font-bold">Send Conditional Offer</summary>
      <form key={selected.id} className="mt-3 space-y-3" onSubmit={async event=>{
       event.preventDefault();
       const form=event.currentTarget;
       const payload=new FormData(form);
       payload.set("caseId",selected.id);
       setBusy(true);setError("");setNotice("");
       try{
        const response=await fetch("/api/employees/onboarding/offer",{method:"POST",body:payload});
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||"Could not send the offer.");
        form.reset();
        setNotice("Conditional offer sent. Wait for the candidate to return the signed offer before starting screening.");
        await refresh();
       }catch(cause){setError(cause instanceof Error?cause.message:"Could not send the offer.");}
       finally{setBusy(false);}
      }}>
       <p className="text-sm">The offer will be emailed to <strong>{selected.candidate_email}</strong>. Verify the recipient and upload the completed candidate-specific offer PDF.</p>
       <label className="block text-sm font-semibold">Conditional offer PDF (up to 4 MB)
        <input type="file" name="file" accept="application/pdf,.pdf" required disabled={busy} className="block" />
       </label>
       <button type="submit" disabled={busy} className="rounded-lg bg-[var(--brand-green)] px-4 py-2 font-bold text-white disabled:opacity-40">Send Conditional Offer</button>
      </form>
     </details>}
    <PacketControls key={selected.id} caseId={selected.id} position={selected.position} hourlyRate={selected.hourly_rate} canEdit={selected.status==="draft"&&!selected.invite_sent_at} />
    <button disabled={busy||!eligible||selected.status==="completed"||selected.status==="canceled"} className="rounded-lg border border-green-800 px-4 py-2 text-sm font-semibold text-green-900 disabled:opacity-40" onClick={()=>void execute({action:"invite",caseId:selected.id},"New-hire packet link submitted by email. Link expires in seven days.")}>{selected.invite_sent_at ? "Resend New-Hire Packet" : "Send New-Hire Packet"}</button>
    {!eligible&&<p className="text-sm text-amber-800">An invitation can be sent after background screening clearance. The packet includes the position overview, documents you add, and instructions for secure paperwork.</p>}
    <div className="space-y-3 border-t pt-4">
     <h3 className="font-bold">First-shift readiness checklist</h3>
     <p className="text-xs text-[var(--muted)]">Check an item only after completing or verifying the actual requirement. Sensitive documents stay in authorized payroll/I-9 systems. Keep supporting references generic, not private form contents.</p>
     {ONBOARDING_STEPS.map(([code,label])=>{
      const step=steps.find(s=>s.code===code);
      const verified=!!step?.completed_at;
      return <div key={code} className="rounded-lg border p-3">
       <label className="flex gap-3 text-sm">
        <input type="checkbox" checked={verified} disabled={busy||selected.status==="completed"||selected.status==="canceled"}
         onChange={e=>void execute({action:"verify_step",caseId:selected.id,code,verified:e.target.checked,reference:references[code]??""},e.target.checked?"Requirement verified.":"Verification reset.")}/>
        <span className={verified?"font-semibold text-green-900":""}>{label}</span>
       </label>
       {!verified&&<input value={references[code]??""} onChange={e=>setReferences(p=>({...p,[code]:e.target.value}))}
        className="mt-2 w-full rounded border p-2 text-xs" placeholder="Optional verification reference (no sensitive details)" maxLength={200}/>}
      </div>;
     })}
    </div>
    <div className="rounded-lg border p-4 space-y-3">
     <h3 className="font-bold">Final management approval</h3>
     <p className="text-sm">Approval requires all {ONBOARDING_STEPS.length} verified steps, candidate orientation acknowledgment, and cleared background screening. Newly created employee records remain inactive until this step.</p>
     <button disabled={busy||!allDone||!selected.candidate_ack_at||!eligible||selected.status==="completed"||selected.status==="canceled"} onClick={()=>void execute({action:"approve",caseId:selected.id},"Onboarding completed and employee activated.")}
      className="rounded-lg bg-[var(--brand-green)] px-5 py-3 font-bold text-white disabled:opacity-40">{selected.status==="completed"?"Approved":"Approve & Activate Employee"}</button>
    </div>
    <div className="space-y-3 rounded-lg border p-4">
     <h3 className="font-bold">Hiring follow-up</h3>
     <p className="text-sm text-[var(--muted)]">Record completion here as each task is done. These checks stay available after employee activation.</p>
     {ONBOARDING_FOLLOW_UP.map(([code,label])=>{
      const completed=followUp.find(item=>item.code===code)?.completed_at;
      return <label key={code} className="flex gap-3 rounded-lg border p-3 text-sm">
       <input type="checkbox" checked={!!completed} disabled={busy||selected.status==="canceled"}
        onChange={e=>void execute({action:"verify_follow_up",caseId:selected.id,code,verified:e.target.checked},e.target.checked?"Follow-up recorded.":"Follow-up reset.")}/>
       <span>{label}{completed&&<span className="block text-xs text-[var(--muted)]">
        Recorded {new Date(completed).toLocaleDateString("en-US",{timeZone:"America/Los_Angeles"})}
       </span>}</span>
      </label>;
     })}
    </div>
   </>}
   </div>
  </details>
 </main>;
}
