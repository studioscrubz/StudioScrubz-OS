"use client";
import {useEffect,useState} from "react";
import {PageHeader} from "@/components/layout/PageHeader";
import {SectionCard} from "@/components/ui/SectionCard";
import {MetricCard} from "@/components/ui/MetricCard";
type Application={id:string;company_name:string;contact_name:string;email:string;phone:string;partnership_type:string;division:string;details:string;status:string;review_notes:string;created_at:string;welcome_letter_sent_at:string|null};
const types=["Contracting Partner","Service Partner","Vendor"];
export function PartnerNetworkManagement(){
 const [rows,setRows]=useState<Application[]>([]),[canApprove,setCanApprove]=useState(false),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[filter,setFilter]=useState("All"),[notes,setNotes]=useState<Record<string,string>>({});
 async function load(){try{const r=await fetch("/api/contractors/network",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error);setRows(d.applications);setCanApprove(d.canApprove);}catch(e){setError(e instanceof Error?e.message:"Unable to load applications.");}finally{setLoading(false);}}
 useEffect(()=>{void load();},[]);
 async function updateApplication(row: Application, status?: string) {
  setBusy(row.id);
  setError("");
  try {
   const body = status
    ? { action: "review", id: row.id, status, notes: notes[row.id] ?? row.review_notes }
    : { action: "sendWelcomeLetter", id: row.id };
   const response = await fetch("/api/contractors/network", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
   });
   const result = await response.json();
   if (!response.ok) throw new Error(result.error);
   if (status === "Approved") {
    setRows(current => current.map(application => application.id === row.id
     ? { ...application, status, review_notes: notes[row.id] ?? row.review_notes }
     : application));
    setFilter(current => current === "All" ? current : "Approved");
   }
   await load();
   if (result.warning) setError(result.warning);
  } catch (error) {
   setError(error instanceof Error ? error.message : "Unable to update the application.");
  } finally {
   setBusy("");
  }
 }
 const visibleRows = rows.filter(row => filter === "All" || row.status === filter);
 const sections = [
  { title: "Partner applications", visible: filter !== "Approved", applications: visibleRows.filter(row => row.status !== "Approved") },
  { title: "Approved", visible: filter === "All" || filter === "Approved", applications: visibleRows.filter(row => row.status === "Approved") },
 ];

 return <>
  <PageHeader title="Partner Network" description="Review business applications and manage network membership." actions={<a className="rounded-md bg-[#143d1a] px-3 py-2 text-xs font-bold text-white" href="https://partners.studioscrubz.com/apply" target="_blank" rel="noreferrer">Public application</a>}/>
  <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
   {["Submitted", "Under Review", "Approved", "Declined"].map(status => (
    <MetricCard key={status} label={status} value={loading ? "—" : rows.filter(row => row.status === status).length}/>
   ))}
  </div>
  <div className="mt-3 space-y-2">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <p className="text-xs text-[var(--muted)]">Approval records network eligibility. Agreements, verification and invitation are separate.</p>
    <select aria-label="Application status" className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-1.5 text-xs" value={filter} onChange={event => setFilter(event.target.value)}>
     {["All", "Submitted", "Under Review", "Approved", "Declined"].map(status => <option key={status}>{status}</option>)}
    </select>
   </div>
   {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
   {sections
    .filter(section => section.visible)
    .map(({title, applications}) => (
     <SectionCard key={title} title={title}>
      {types.map(type => {
       const applicationsByType = applications.filter(row => row.partnership_type === type);
       return (
        <details key={type} open className="mb-2 rounded-md border border-[var(--border)]">
         <summary className="cursor-pointer px-2 py-1.5 text-xs font-bold text-[var(--brand-green)]">{type} ({applicationsByType.length})</summary>
         <div className="divide-y divide-[var(--border)]">
          {applicationsByType.map(row => (
           <details key={row.id} className="p-2">
            <summary className="cursor-pointer text-xs font-bold">{row.company_name} · {row.status}</summary>
            <div className="mt-1 space-y-1 text-xs">
             <p>{row.contact_name} · {row.email} · {row.phone}</p>
             <p>{row.division} · {new Date(row.created_at).toLocaleDateString()}</p>
             <p className="whitespace-pre-wrap break-words">{row.details}</p>
             {row.welcome_letter_sent_at && <p>Welcome letter sent {new Date(row.welcome_letter_sent_at).toLocaleString()}</p>}
             {canApprove ? <>
              <label className="block">
               Review / compliance notes
               <textarea className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--input-background)] p-2" rows={2} value={notes[row.id] ?? row.review_notes} maxLength={2000} onChange={event => setNotes(current => ({...current, [row.id]: event.target.value}))}/>
              </label>
              <div className="flex flex-wrap gap-1">
               {["Under Review", "Approved", "Declined"].map(status => (
                <button key={status} type="button" disabled={Boolean(busy)} className="rounded border border-[var(--border)] px-2 py-1 font-bold disabled:opacity-50" onClick={() => void updateApplication(row, status)}>
                 {status === "Approved" ? "Approve membership" : status}
                </button>
               ))}
               {["Submitted", "Under Review"].includes(row.status) && !row.welcome_letter_sent_at &&
                <button type="button" disabled={Boolean(busy)} className="rounded border border-[var(--border)] px-2 py-1 font-bold disabled:opacity-50" onClick={() => void updateApplication(row)}>Send Welcome Letter</button>}
              </div>
             </> : <p>{row.review_notes}</p>}
            </div>
           </details>
          ))}
         </div>
        </details>
       );
      })}
     </SectionCard>
    ))}
   <SectionCard title="Directory & agreements">
    <p className="text-xs text-[var(--muted)]">Existing contracting companies, payment agreements and secure invitations remain in the contractor directory. Approved service partners and vendors are tracked in the application registry; their dedicated portal workflows are not enabled.</p>
    <a className="mt-2 inline-block text-xs font-bold text-[var(--brand-green)] underline" href="/contractors/companies">Open contractor directory</a>
   </SectionCard>
  </div>
 </>;
}
