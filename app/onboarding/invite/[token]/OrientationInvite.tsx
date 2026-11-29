"use client";
import {useEffect,useState} from "react";
import { NewHirePacket } from "@/components/onboarding/NewHirePacket";
import type { PacketDocument } from "@/lib/onboarding/packet";
export default function OrientationInvite({token}:{token:string}){
 const [state,setState]=useState<{position:string;hourlyRate:number;minimumShiftHours:number;documents:PacketDocument[];acknowledged:boolean}|null>(null);
 const [confirmed,setConfirmed]=useState(false);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [success,setSuccess]=useState(false);
 useEffect(()=>{
  let active=true;
  void fetch("/api/onboarding/invite/"+encodeURIComponent(token),{cache:"no-store"})
   .then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error||"Unable to open invitation.");return data;})
   .then(data=>{if(active)setState(data);})
   .catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[token]);
 async function acknowledge(){
  setSaving(true);setError("");
  try{
   const response=await fetch("/api/onboarding/invite/"+encodeURIComponent(token),
    {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({acknowledgeTerms:confirmed})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"Could not save confirmation.");
   setSuccess(true);
  }catch(e){setError(e instanceof Error?e.message:"Could not save confirmation.");}
  finally{setSaving(false);}
 }
 return <main className="mx-auto max-w-xl space-y-5 p-6">
  <h1 className="text-3xl font-extrabold text-[#143d1a]">Welcome to StudioScrubz</h1>
  <p>New Employee Orientation</p>
  {loading&&<p>Loading your invitation…</p>}
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
  {state&&<section className="rounded-2xl border bg-white p-5 space-y-4">
   <NewHirePacket {...state} downloadBase={"/api/onboarding/invite/"+encodeURIComponent(token)} />
   <p className="text-sm text-neutral-600">Do not upload or email sensitive documents.</p>
   {state.acknowledged||success?
    <p role="status" className="rounded-lg bg-green-50 p-3 font-semibold text-green-900">Orientation overview acknowledgment recorded. Your hiring manager will contact you about the remaining steps.</p>
    :<>
      <label className="flex gap-3 text-sm">
       <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
       I have reviewed the packet and understand that my hiring manager will verify paperwork, policy acknowledgments, and training separately.
      </label>
      <button disabled={!confirmed||saving} className="rounded-lg bg-[#143d1a] px-5 py-3 font-bold text-white disabled:opacity-40" onClick={()=>void acknowledge()}>{saving?"Saving…":"Confirm orientation overview"}</button>
     </>}
  </section>}
 </main>;
}
