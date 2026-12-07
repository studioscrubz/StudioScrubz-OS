"use client";
import { useEffect,useId,useState } from "react";
import { getEquipmentCatalog } from "@/lib/services/equipmentAccountability";
import { getSavedEquipmentChecklist,saveEquipmentChecklistProgress,submitEquipmentClearance,type EquipmentCheckpoint,type EquipmentDraftItem,type EquipmentItem } from "@/lib/services/equipmentClearance";

const BASE_ITEMS:{name:string;kind:EquipmentItem["kind"]}[]=[
  {name:"Cleaning caddy",kind:"Equipment"},{name:"Vacuum and attachments",kind:"Equipment"},{name:"Mop, bucket, and handles",kind:"Equipment"},{name:"Extension cords and chargers",kind:"Equipment"},{name:"Reusable towels and microfiber",kind:"Supply"},{name:"Cleaning chemicals and containers",kind:"Supply"},{name:"PPE and safety equipment",kind:"Equipment"},
];
export function EquipmentClearanceChecklist({jobId,checkpoint,onSubmitted}:{jobId:string;checkpoint:EquipmentCheckpoint;onSubmitted?:()=>void}) {
  const radioGroupId = useId();
  const [items,setItems]=useState<EquipmentDraftItem[]>(BASE_ITEMS.map(item=>({...item,status:"Pending"})));
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [result,setResult]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[error,setError]=useState<string|null>(null);
  useEffect(()=>{let active=true;void Promise.all([getEquipmentCatalog(jobId),getSavedEquipmentChecklist(jobId,checkpoint)]).then(([catalog,saved])=>{if(!active)return;setItems(saved.length?saved.map(row=>({name:row.name,kind:row.kind,status:row.status,description:row.description??undefined})):catalog.map(row=>({name:row.item_name,kind:row.item_kind,status:"Pending"})));if(saved[0]?.submitted)setResult("submitted")}).catch(()=>{if(active)setError("Unable to load the service-specific equipment checklist. Submission is disabled.")}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[jobId,checkpoint]);
  const change=(index:number,patch:Partial<EquipmentDraftItem>)=>setItems(current=>current.map((item,i)=>i===index?{...item,...patch}:item));
  async function save(){setBusy(true);setError(null);setNotice(null);try{await saveEquipmentChecklistProgress(jobId,checkpoint,items);setNotice("Checklist progress saved.")}catch(cause){setError(cause instanceof Error?cause.message:"Checklist progress could not be saved.")}finally{setBusy(false)}}
  async function submit(){setBusy(true);setError(null);try{const verified=items.filter((item):item is EquipmentItem=>item.status!=="Pending");if(verified.length!==items.length)throw new Error("Verify every equipment item.");const id=await submitEquipmentClearance(jobId,checkpoint,verified);setResult(id);setNotice(null);onSubmitted?.()}catch(cause){setError(cause instanceof Error?cause.message:"Equipment clearance failed.")}finally{setBusy(false)}}
  return <section id={`equipment-checkoff-${jobId}`} className="rounded-xl border border-[#143d1a]/20 bg-white p-3">
    <h3 className="text-sm font-extrabold text-[#143d1a]">{checkpoint} · Equipment &amp; Supplies Check-Off</h3><p className="mt-1 text-xs text-neutral-600">Physically verify each item. Save progress safely, and report anything missing or damaged.</p>
    {!loading && <p className="mt-2 text-sm font-semibold" role="status">
      {items.filter(item => item.status !== "Pending" && (item.status !== "Missing" || item.description?.trim())).length} of {items.length} reviewed
    </p>}
    <div className="mt-3 space-y-4">
      {(["Equipment", "Supply"] as const).map(kind => {
        const group = items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind === kind);
        if (!group.length) return null;
        return <section key={kind} className="overflow-hidden rounded-lg border">
          <h4 className="bg-neutral-100 px-3 py-2 text-sm font-bold text-[#143d1a]">{kind === "Supply" ? "Supplies" : "Equipment"}</h4>
          <div className="divide-y">
            {group.map(({ item, index }) => <div key={index} className="px-3 py-3">
              <fieldset disabled={busy || Boolean(result)}>
                <legend className="text-sm font-semibold">{item.name}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(["Checked", "Not Needed", "Missing"] as const).map(status => <label key={status} className={`flex min-h-11 items-center gap-2 rounded-lg border px-2 text-xs ${item.status === status ? "border-[#143d1a] bg-green-50 font-semibold text-[#143d1a]" : "border-neutral-200"}`}>
                    <input type="radio" className="accent-[#143d1a]" name={`${radioGroupId}-${index}`} checked={item.status === status} onChange={() => change(index, { status })}/>
                    {status === "Missing" ? "Missing / Damaged" : status}
                  </label>)}
                </div>
                {item.status === "Missing" && <label className="mt-2 block text-xs font-semibold">
                  Missing or damaged details
                  <textarea aria-label={`${item.name} missing or damaged details`} className="mt-1 block w-full rounded-lg border p-2 text-sm font-normal" value={item.description ?? ""} onChange={event => change(index, { description: event.target.value })} placeholder="What is missing or damaged? Last known location and who was notified…"/>
                </label>}
              </fieldset>
            </div>)}
          </div>
        </section>;
      })}
    </div>
    {!result&&<div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy||loading||!!error} className="rounded-lg border border-[#143d1a] bg-white px-3 py-2 text-sm font-bold text-[#143d1a] disabled:opacity-50" onClick={()=>void save()}>Save Progress</button><button type="button" disabled={busy||loading||!!error||items.some(item=>item.status==="Pending"||(item.status==="Missing"&&!item.description?.trim()))} className="rounded-lg bg-[#143d1a] px-3 py-2 text-sm font-bold text-white disabled:opacity-50" onClick={()=>void submit()}>{busy?"Submitting…":"Submit Equipment Clearance"}</button></div>}
    {notice&&<p role="status" className="mt-2 text-sm font-bold text-[#143d1a]">{notice}</p>}{result&&<p role="status" className="mt-2 text-sm font-bold text-[#143d1a]">Checklist submitted. {items.some(item=>item.status==="Missing")?"Supervisor resolution is required before clearance.":"Equipment clearance complete."}</p>}{error&&<p role="alert" className="mt-2 text-sm font-bold text-red-700">{error}</p>}
  </section>;
}
