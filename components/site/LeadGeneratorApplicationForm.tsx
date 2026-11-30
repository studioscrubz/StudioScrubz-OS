"use client";
import {MAX_RESUME_BYTES} from "@/lib/recruiting/resumes";
import { useState,type FormEvent } from "react";
import { LEAD_GENERATOR_CONTACT_INTERESTS,isLeadGeneratorContactInterest } from "@/lib/recruiting/leadGeneratorApplicationOptions";
const field="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-base focus:border-[#d4af37] focus:outline-none focus:ring-2 focus:ring-[#d4af37]/30";
const referenceNumbers = [1, 2, 3] as const;

type Submission={opening?:"scrub-tech";fullName:FormDataEntryValue|null;email:FormDataEntryValue|null;phone:FormDataEntryValue|null;city:FormDataEntryValue|null;mailingAddress:Record<string, FormDataEntryValue|null>;references:Record<string, FormDataEntryValue|null>[];preferredContactMethod:FormDataEntryValue|null;hasRelevantExperience:boolean|null;contactInterests:FormDataEntryValue[];fitReason:FormDataEntryValue|null;commissionAcknowledged:boolean;contactConsent:boolean;website:FormDataEntryValue|null};
function validate(body:Submission){
  for(const [label,value] of [["Full name",body.fullName],["Email",body.email],["Phone",body.phone],["City",body.city],["Preferred contact method",body.preferredContactMethod],["Why you would be a good fit",body.fitReason]] as const)if(typeof value!=="string"||!value.trim())return `${label} is required.`;
  const { street, state, postalCode } = body.mailingAddress;
  if (!street?.toString().trim() || !state?.toString().trim() || !postalCode?.toString().trim()) return "Enter your street address, state or province, and ZIP or postal code.";
  for (const [index, reference] of (body.opening === "scrub-tech" ? body.references : []).entries()) {
    if (!reference.name?.toString().trim() || !reference.type || !reference.relationship?.toString().trim()) return `Enter the name, type, and relationship for reference ${index + 1}.`;
    if (!reference.phone?.toString().trim() && !reference.email?.toString().trim()) return `Enter a phone number or email for reference ${index + 1}.`;
  }
  if(body.hasRelevantExperience===null)return "Select Yes or No for relevant experience.";
  if(!body.opening&&!body.contactInterests.length)return "Select at least one contact-interest area.";
  if(body.contactInterests.some(value=>!isLeadGeneratorContactInterest(value))||new Set(body.contactInterests).size!==body.contactInterests.length)return "Select valid contact-interest areas without duplicates.";
  if(!body.opening&&!body.commissionAcknowledged)return "Acknowledge the commission-based compensation terms.";
  if(!body.contactConsent)return "Consent to contact is required.";
  return null;
}
export function LeadGeneratorApplicationForm({opening}:{opening?:"scrub-tech"}={}){const scrubTech=opening==="scrub-tech",title=scrubTech?"Scrub Technician":"Lead Generator";const[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState(false);async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();setError("");const form=new FormData(event.currentTarget),experienceValue=form.get("hasRelevantExperience"),body:Submission={opening,fullName:form.get("fullName"),email:form.get("email"),phone:form.get("phone"),city:form.get("city"),mailingAddress:{street:form.get("street"),unit:form.get("unit"),state:form.get("state"),postalCode:form.get("postalCode")},references:scrubTech ? referenceNumbers.map(number=>({
  name:form.get(`reference-${number}-name`),
  type:form.get(`reference-${number}-type`),
  relationship:form.get(`reference-${number}-relationship`),
  phone:form.get(`reference-${number}-phone`),
  email:form.get(`reference-${number}-email`),
})) : [],preferredContactMethod:form.get("preferredContactMethod"),hasRelevantExperience:experienceValue==="yes"?true:experienceValue==="no"?false:null,contactInterests:form.getAll("contactInterests"),fitReason:form.get("fitReason"),commissionAcknowledged:form.get("commissionAcknowledged")==="on",contactConsent:form.get("contactConsent")==="on",website:form.get("website")};const validationError=validate(body);if(validationError){setError(validationError);return}setBusy(true);try{const resume = form.get("resume");
const upload = scrubTech && resume instanceof File && resume.size > 0 ? new FormData() : null;
if (upload && resume instanceof File) {
  if (resume.size > MAX_RESUME_BYTES) throw new Error("Upload a PDF résumé up to 3 MB.");
  upload.set("application", JSON.stringify(body));
  upload.set("resume", resume);
}
const response=await fetch("/api/public/careers/lead-generator",{method:"POST",headers:upload?undefined:{"Content-Type":"application/json"},body:upload??JSON.stringify(body)}),result=await response.json() as{error?:string};if(!response.ok)throw new Error(result.error||"Application could not be submitted.");setSuccess(true)}catch(cause){setError(cause instanceof Error?cause.message:"Application could not be submitted.")}finally{setBusy(false)}}if(success)return <div role="status" className="rounded-2xl border border-[#d4af37]/35 bg-white p-8 shadow-sm"><h2 className="text-2xl font-extrabold text-[#143d1a]">Application received</h2><p className="mt-3 leading-7 text-neutral-600">Thank you for your interest. StudioScrubz will review your application and contact you if your experience and interests align with the program.</p></div>;return <form onSubmit={submit} noValidate className="rounded-2xl border border-[#143d1a]/12 bg-white p-6 shadow-xl shadow-[#143d1a]/5 sm:p-8" aria-describedby={error?(scrubTech?"scrub-tech-application-error":"application-error"):undefined}><h2 className="text-2xl font-extrabold text-[#143d1a]">Apply for {title}</h2><p className="mt-2 text-sm text-neutral-600">{scrubTech?"You can attach a résumé with your application.":"No résumé is needed."}</p>{error&&<p id={scrubTech?"scrub-tech-application-error":"application-error"} role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}<div className="mt-6 grid gap-5 sm:grid-cols-2"><Input name="fullName" label="Full name" autoComplete="name"/><Input name="email" label="Email" type="email" autoComplete="email"/><Input name="phone" label="Phone" type="tel" autoComplete="tel"/><label className="text-sm font-bold text-[#143d1a]">Preferred contact method<select required name="preferredContactMethod" className={field} defaultValue=""><option value="" disabled>Select one</option><option>Email</option><option>Phone</option><option>Text</option></select></label></div>
<fieldset className="mt-6">
  <legend className="font-bold text-[#143d1a]">Mailing address</legend>
  <div className="mt-3 grid gap-4 sm:grid-cols-2">
    <Input name="street" label="Street address" autoComplete="address-line1" maxLength={160}/>
    <Input name="unit" label="Apt, suite, or unit (optional)" autoComplete="address-line2" maxLength={40} required={false}/>
    <Input name="city" label="City" autoComplete="address-level2" maxLength={100}/>
    <Input name="state" label="State or province" autoComplete="address-level1" maxLength={80}/>
    <Input name="postalCode" label="ZIP or postal code" autoComplete="postal-code" maxLength={20}/>
  </div>
</fieldset>
{scrubTech && <section className="mt-6 space-y-4" aria-label="References">
  <div>
    <h3 className="font-bold text-[#143d1a]">Three references</h3>
    <p className="mt-1 text-sm text-neutral-600">References can be business or personal. Include a phone number or email for each person and ask their permission before sharing it.</p>
  </div>
  {referenceNumbers.map(number => <fieldset key={number} className="rounded-lg border px-4 pb-4">
    <legend className="px-1 text-sm font-bold text-[#143d1a]">Reference {number}</legend>
    <div className="mt-2 grid gap-4 sm:grid-cols-2">
      <Input name={`reference-${number}-name`} label="Full name"/>
      <label className="text-sm font-bold text-[#143d1a]">Reference type
        <select required name={`reference-${number}-type`} className={field} defaultValue="">
          <option value="" disabled>Select one</option>
          <option>Business</option>
          <option>Personal</option>
        </select>
      </label>
      <Input name={`reference-${number}-relationship`} label="How you know them"/>
      <Input name={`reference-${number}-phone`} label="Phone" type="tel" maxLength={40} required={false}/>
      <Input name={`reference-${number}-email`} label="Email" type="email" maxLength={254} required={false}/>
    </div>
  </fieldset>)}
</section>}
<fieldset className="mt-6"><legend className="text-sm font-bold text-[#143d1a]">{scrubTech?"Do you have professional cleaning experience?":"Do you have relevant sales or lead-generation experience?"}</legend><div className="mt-2 flex gap-6"><Radio value="yes" label="Yes"/><Radio value="no" label="No"/></div></fieldset>{!scrubTech&&<fieldset className="mt-6"><legend className="text-sm font-bold text-[#143d1a]">Which areas are you most interested in contacting?</legend><p className="mt-1 text-sm text-neutral-500">Select at least one.</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{LEAD_GENERATOR_CONTACT_INTERESTS.map(option=><label key={option} className="flex gap-3 text-sm leading-6 text-neutral-700"><input name="contactInterests" value={option} type="checkbox" className="mt-1 size-4 accent-[#143d1a]"/><span>{option}</span></label>)}</div></fieldset>}<div className="mt-5"><TextArea name="fitReason" label="Why would you be a good fit?"/></div>{scrubTech&&<label className="mt-5 block text-sm font-bold text-[#143d1a]">Résumé (optional)
 <input name="resume" type="file" accept=".pdf,application/pdf" className={field}/>
 <span className="mt-1 block text-xs font-normal text-neutral-600">PDF only, up to 3 MB.</span>
</label>}<div className="sr-only" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div><div className="mt-6 space-y-3">{!scrubTech&&<Check name="commissionAcknowledged" label="I acknowledge that this is a commission-based opportunity and compensation is earned only on qualifying bookings."/>}<Check name="contactConsent" label="I consent to StudioScrubz contacting me regarding this application."/></div><button disabled={busy} className="mt-7 rounded-full bg-[#143d1a] px-7 py-3 font-extrabold text-white transition hover:bg-[#0d2b12] disabled:opacity-60">{busy?"Submitting…":"Submit application"}</button></form>}
function Input({name,label,type="text",autoComplete,maxLength=120,required=true}:{name:string;label:string;type?:string;autoComplete?:string;maxLength?:number;required?:boolean}){return <label className="text-sm font-bold text-[#143d1a]">{label}<input required={required} name={name} type={type} autoComplete={autoComplete} maxLength={maxLength} className={field}/></label>};function TextArea({name,label}:{name:string;label:string}){return <label className="text-sm font-bold text-[#143d1a]">{label}<textarea required name={name} maxLength={2000} rows={4} className={field}/></label>};function Check({name,label}:{name:string;label:string}){return <label className="flex gap-3 text-sm leading-6 text-neutral-700"><input required name={name} type="checkbox" className="mt-1 size-4 accent-[#143d1a]"/><span>{label}</span></label>};function Radio({value,label}:{value:"yes"|"no";label:string}){return <label className="flex items-center gap-2 text-sm text-neutral-700"><input required type="radio" name="hasRelevantExperience" value={value} className="size-4 accent-[#143d1a]"/>{label}</label>}
