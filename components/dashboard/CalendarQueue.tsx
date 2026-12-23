"use client";
import Link from "next/link";
import { useEffect,useState } from "react";
import { useAttentionRefresh } from "@/components/attention/useAttentionRefresh";

type Backlog = {count:number;visits:{id:string;scheduled_date:string;job_number:string}[]};
async function readQueue():Promise<Backlog> {
  const response=await fetch("/api/integrations/google-calendar/backlog",{cache:"no-store"});
  if (!response.ok) throw new Error("Unable to check Google Calendar.");
  return response.json();
}
export function CalendarQueue() {
  const [queue,setQueue]=useState<Backlog|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [result,setResult]=useState("");
  async function refresh(){
    try { setQueue(await readQueue()); setError(""); }
    catch { setError("Unable to check Google Calendar."); }
  }
  useAttentionRefresh(refresh,["jobs"]);
  useEffect(()=>{
    let active=true;
    void readQueue().then(data=>{if(active)setQueue(data)}).catch(()=>{if(active)setError("Unable to check Google Calendar.")});
    return ()=>{active=false};
  },[]);
  async function retry(){
    setBusy(true);setError("");setResult("");
    try {
      const response=await fetch("/api/integrations/google-calendar/process",{method:"POST"});
      if (!response.ok) throw new Error();
      const outcome=await response.json();
      setResult(`${outcome.synced} synced · ${outcome.failed} failed · ${outcome.skipped} skipped. Check remaining jobs for details.`);
      await refresh();
    } catch { setError("Could not confirm sync. Refresh the queue before retrying."); }
    finally { setBusy(false); }
  }
  if (!queue?.count && !error && !result) return null;
  return <section className="my-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
    {error&&<p role="alert">{error} <button className="font-bold underline" onClick={()=>void refresh()}>Refresh</button></p>}
    {result&&<p role="status">{result}</p>}
    {queue && queue.count>0 && <>
      <details>
        <summary className="cursor-pointer py-2 font-bold">Google Calendar · {queue.count} upcoming jobs need sync</summary>
        {queue.visits.map(job=><Link className="block break-words py-2 underline" key={job.id} href={"/jobs/"+job.id}>{job.scheduled_date} · {job.job_number}</Link>)}
      </details>
      <p>Retries up to 20 jobs using your staff invitation settings. Completed and archived jobs are skipped.</p>
      <button type="button" disabled={busy||Boolean(error)} onClick={()=>void retry()} className="mt-2 rounded-lg bg-[#143d1a] px-4 py-3 font-bold text-white disabled:opacity-50">{busy?"Syncing…":"Retry upcoming jobs"}</button>
    </>}
  </section>;
}
