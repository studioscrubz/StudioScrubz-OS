import "server-only";
import type { ApplicationAddress, ApplicationReference } from "@/types/jobApplication";
import { MAX_RESUME_BYTES, RESUME_BUCKET } from "./resumes";
import { createHash, randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendResendEmail } from "@/lib/email/resend";
import { resolveEmailSenderProfile } from "@/lib/email/senderProfiles";
import { isLeadGeneratorContactInterest } from "@/lib/recruiting/leadGeneratorApplicationOptions";

export type LeadGeneratorApplicationInput = { opening?:unknown;fullName?:unknown;email?:unknown;phone?:unknown;city?:unknown;mailingAddress?:unknown;references?:unknown;preferredContactMethod?:unknown;hasRelevantExperience?:unknown;contactInterests?:unknown;fitReason?:unknown;commissionAcknowledged?:unknown;contactConsent?:unknown;website?:unknown };
export class JobApplicationError extends Error { constructor(message:string,public status=400){super(message)} }
const text=(v:unknown,max:number,label:string)=>{if(typeof v!=="string")throw new JobApplicationError(`${label} is required.`);const x=v.trim().replace(/\s+/g," ");if(x.length<2||x.length>max)throw new JobApplicationError(`${label} must be between 2 and ${max} characters.`);return x};
const email=(v:unknown)=>{const x=text(v,254,"Email").toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x))throw new JobApplicationError("Enter a valid email address.");return x};
const phone=(v:unknown)=>{const d=String(v??"").replace(/\D/g,"");const normalized=d.length===10?`+1${d}`:`+${d}`;if(!/^\+[1-9]\d{7,14}$/.test(normalized))throw new JobApplicationError("Enter a valid phone number.");return normalized};
const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
const experience=(v:unknown)=>{if(typeof v!=="boolean")throw new JobApplicationError("Select Yes or No for relevant experience.");return v};
const interests=(v:unknown)=>{if(!Array.isArray(v)||v.length===0)throw new JobApplicationError("Select at least one contact-interest area.");if(v.some(x=>typeof x!=="string"||x.trim()!==x||!isLeadGeneratorContactInterest(x)))throw new JobApplicationError("Select only approved contact-interest areas.");if(new Set(v).size!==v.length)throw new JobApplicationError("Duplicate contact-interest areas are not allowed.");return v};
function parseAddress(value: unknown): ApplicationAddress {
  if (!value || typeof value !== "object") throw new JobApplicationError("Mailing address is required.");
  const { street, unit, state, postalCode } = value as Record<string, unknown>;
  return {
    street: text(street, 160, "Street address"),
    unit: typeof unit === "string" && unit.trim() ? unit.trim().slice(0, 40) : null,
    state: text(state, 80, "State or province"),
    postalCode: text(postalCode, 20, "ZIP or postal code"),
  };
}

function parseReferences(value: unknown): ApplicationReference[] {
  if (!Array.isArray(value) || value.length !== 3) throw new JobApplicationError("Provide three references.");
  return value.map((reference, index) => {
    const label = `Reference ${index + 1}`;
    if (!reference || typeof reference !== "object") throw new JobApplicationError(`${label} is required.`);
    const { name, type, relationship, phone: number, email: address } = reference;
    if (type !== "Business" && type !== "Personal") throw new JobApplicationError(`Select Business or Personal for ${label.toLowerCase()}.`);
    const contactPhone = typeof number === "string" && number.trim() ? phone(number) : null;
    const contactEmail = typeof address === "string" && address.trim() ? email(address) : null;
    if (!contactPhone && !contactEmail) throw new JobApplicationError(`Enter a phone number or email for ${label.toLowerCase()}.`);
    return {
      name: text(name, 120, `${label} name`),
      type,
      relationship: text(relationship, 120, `${label} relationship`),
      phone: contactPhone,
      email: contactEmail,
    };
  });
}

export async function submitLeadGeneratorApplication(raw:LeadGeneratorApplicationInput,ip:string,resume:File|null=null){
  if(!raw||typeof raw!=="object")throw new JobApplicationError("Invalid submission.");
  const opening=raw.opening===undefined?"lead-generator":raw.opening;
  if(opening!=="lead-generator"&&opening!=="scrub-tech")throw new JobApplicationError("Invalid opening.");
  const scrubTech=opening==="scrub-tech",title=scrubTech?"Scrub Technician":"Lead Generator";
  if(raw.website)throw new JobApplicationError("Invalid submission.");
  let resumeBytes: Uint8Array | null = null;
  if (resume) {
    if (!scrubTech || resume.type !== "application/pdf" || resume.size > MAX_RESUME_BYTES || resume.size < 5)
      throw new JobApplicationError("Upload a PDF résumé up to 3 MB.");
    resumeBytes = new Uint8Array(await resume.arrayBuffer());
    if (new TextDecoder().decode(resumeBytes.subarray(0, 5)) !== "%PDF-")
      throw new JobApplicationError("The résumé must be a valid PDF file.");
  }
  const method=text(raw.preferredContactMethod,10,"Preferred contact method");if(!["Email","Phone","Text"].includes(method))throw new JobApplicationError("Select a valid preferred contact method.");
  if(!scrubTech&&raw.commissionAcknowledged!==true)throw new JobApplicationError("Acknowledge the commission-based compensation terms.");
  if(raw.contactConsent!==true)throw new JobApplicationError("Consent to contact is required.");
  const clean={full_name:text(raw.fullName,120,"Full name"),email:email(raw.email),phone:phone(raw.phone),city:text(raw.city,100,"City"),mailing_address:parseAddress(raw.mailingAddress),applicant_references:scrubTech?parseReferences(raw.references):null,preferred_contact_method:method,relevant_experience_boolean:experience(raw.hasRelevantExperience),contact_interests:scrubTech?null:interests(raw.contactInterests),fit_reason:text(raw.fitReason,2000,"Why you would be a good fit"),commission_acknowledged:!scrubTech,contact_consent:true,submission_version:2};
  const db=createSupabaseAdminClient(),ipHash=hash(ip||"unknown"),fingerprint=hash(`${clean.email}|${clean.phone}`),since=new Date(Date.now()-15*60_000).toISOString();
  const [ipCount,contactCount]=await Promise.all([db.from("job_applications").select("id",{count:"exact",head:true}).eq("submitted_ip_hash",ipHash).gte("created_at",since),db.from("job_applications").select("id",{count:"exact",head:true}).eq("contact_fingerprint",fingerprint).eq("opening_identifier",opening).gte("created_at",since)]);
  if(ipCount.error||contactCount.error)throw new JobApplicationError("Application could not be submitted.",500);
  if((ipCount.count??0)>=5)throw new JobApplicationError("Too many applications were submitted from this connection. Please try again later.",429);
  if((contactCount.count??0)>0)throw new JobApplicationError("An application with this email and phone was recently submitted. Please wait before trying again.",429);
  const applicationId = randomUUID();
  const resumePath = `${applicationId}.pdf`;
  if (resumeBytes) {
    const {error} = await db.storage.from(RESUME_BUCKET).upload(resumePath, resumeBytes, {
      contentType: "application/pdf", upsert: false,
    });
    if (error) throw new JobApplicationError("The résumé could not be uploaded. Please try again.", 503);
  }
  const created=await db.from("job_applications").insert({id:applicationId,...(resumeBytes ? {has_resume:true} : {}),...clean,opening_identifier:opening,source_page:"/careers",submitted_ip_hash:ipHash,contact_fingerprint:fingerprint,status:"New"}).select("id,full_name,email,phone,city,created_at").single();
  if (created.error) {
    if (resumeBytes) await db.storage.from(RESUME_BUCKET).remove([resumePath]);
    throw new JobApplicationError("Application could not be submitted.",500);
  }
  let notification:{status:"Sent"|"Failed";id?:string;error?:string};
  const experienceLabel=clean.relevant_experience_boolean?"Yes":"No",interestLabels=clean.contact_interests?.join(", ")??"";
  try{const sent=await sendResendEmail({recipientEmail:"info@studioscrubz.com",...resolveEmailSenderProfile("careers"),replyTo:clean.email,subject:`${title} application — ${clean.full_name}`,text:`New ${title} application\n\nApplicant: ${clean.full_name}\nEmail: ${clean.email}\nPhone: ${clean.phone}\nCity: ${clean.city}\nPreferred contact: ${clean.preferred_contact_method}\nRelevant experience: ${experienceLabel}\n${scrubTech?"":`Contact interests: ${interestLabels}\n`}Why they are a good fit: ${clean.fit_reason}\n${scrubTech?"":"Commission terms acknowledged: Yes\n"}Contact consent: Yes\n\nReview the application in the authenticated StudioScrubz OS.`,html:`<div style="font-family:Arial,sans-serif;line-height:1.6"><h1 style="color:#143d1a">New ${title} application</h1><p><strong>${escapeHtml(clean.full_name)}</strong> from ${escapeHtml(clean.city)}</p><p>Email: ${escapeHtml(clean.email)}<br>Phone: ${escapeHtml(clean.phone)}<br>Preferred contact: ${escapeHtml(clean.preferred_contact_method)}<br>Relevant experience: ${experienceLabel}</p>${scrubTech?"":`<p><strong>Contact interests:</strong> ${escapeHtml(interestLabels)}</p>`}<p><strong>Why they are a good fit:</strong> ${escapeHtml(clean.fit_reason)}</p><p>${scrubTech?"":"Commission terms acknowledged: Yes<br>"}Contact consent: Yes</p><p>Review the application in the authenticated StudioScrubz OS.</p></div>`,idempotencyKey:`job-application:${created.data.id}:notification:v1`});notification={status:"Sent",id:sent.id}}catch(cause){notification={status:"Failed",error:cause instanceof Error?cause.message:"Email delivery failed."}}
  await db.from("job_applications").update({notification_status:notification.status,notification_provider_id:notification.id??null,notification_error:notification.error?.slice(0,1000)??null,notification_updated_at:new Date().toISOString()}).eq("id",created.data.id);
  return {id:created.data.id,submitted:true};
}
function escapeHtml(v:string){return v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;")}
