"use client";
import {useState} from "react";
import {StudioScrubzLogo} from "@/components/branding/StudioScrubzLogo";
const input="mt-1 min-h-10 w-full rounded-md border border-[var(--border)] bg-[var(--input-background)] px-2 py-1.5 text-sm";
export function PartnerApplicationForm(){
 const [busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState("");
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");const data=Object.fromEntries(new FormData(e.currentTarget));try{const res=await fetch("/api/contractors/network",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...data,action:"apply",consent:data.consent==="on"})});const body=await res.json();if(!res.ok)throw new Error(body.error||"Application could not be submitted.");setDone(true);}catch(e){setError(e instanceof Error?e.message:"Application could not be submitted.");}finally{setBusy(false);}}
 return <main className="mx-auto max-w-xl p-3 sm:p-5"><section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><StudioScrubzLogo size={96} className="mx-auto"/><h1 className="text-xl font-extrabold text-[var(--brand-green)]">Join the StudioScrubz Partner Network</h1><p className="mt-1 text-sm text-[var(--muted)]">Apply to become an approved business partner. Membership is subject to review, applicable agreements and separate portal authorization.</p>
 {done?<p role="status" className="mt-4 text-sm font-bold text-[var(--brand-green)]">Application received. Our operations team will review your information. This does not activate a portal account.</p>:<form onSubmit={submit} className="mt-3 grid gap-2 sm:grid-cols-2">
 {([["Company name","companyName","text",200],["Contact name","contactName","text",160],["Business email","email","email",320],["Phone","phone","tel",60]] as const).map(([label,name,type,max])=><label key={name} className="text-xs font-bold">{label}<input className={input} name={name} type={type} maxLength={max} required={name!=="phone"}/></label>)}
 <label className="text-xs font-bold">Partnership type<select name="partnershipType" className={input}><option>Contracting Partner</option><option>Service Partner</option><option>Vendor</option></select></label>
 <label className="text-xs font-bold">Division<select name="division" className={input}><option>Residential</option><option>Commercial</option><option>Both</option><option>Not applicable</option></select></label>
 <label className="text-xs font-bold sm:col-span-2">Tell us about your business<textarea name="details" rows={3} maxLength={2000} className={input}/></label>
 <label className="hidden" aria-hidden="true">Leave blank<input name="websiteConfirm" tabIndex={-1} autoComplete="off"/></label>
 <label className="flex items-start gap-2 text-xs sm:col-span-2"><input type="checkbox" name="consent" required/>I authorize StudioScrubz to review this information and contact me about my application. Do not include tax IDs or other sensitive documents.</label>
 {error&&<p role="alert" className="text-xs text-red-700 sm:col-span-2">{error}</p>}
 <button disabled={busy} className="rounded-md bg-[#143d1a] px-3 py-2 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">{busy?"Submitting…":"Submit application"}</button></form>}
 <a href="https://partners.studioscrubz.com/login" className="mt-3 inline-block text-xs font-bold text-[var(--brand-green)] underline">Existing partner? Sign in</a></section></main>;
}
