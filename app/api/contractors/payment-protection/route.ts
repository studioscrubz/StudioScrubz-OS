import {randomUUID} from "node:crypto";
import {contractorAgreementPdf} from "@/lib/contractors/paymentAgreementPdf";
import {sendResendEmail} from "@/lib/email/resend";
import {escapeEmailHtml} from "@/lib/email/studioScrubzTemplate";
import {contractorContext,requireMaster,requirePartner,required,uuid,noCache,handleContractorError,ContractorAccessError,audited} from "@/lib/contractors/server";
import {paymentProtection} from "@/lib/contractors/paymentProtectionServer";
import {PAYMENT_AGREEMENT_VERSION,paymentAgreementTerms} from "@/lib/contractors/paymentAgreement";
export async function GET(request:Request){
 try{
 const ctx=await contractorContext();
 const companyId=ctx.type==="partner"?ctx.companyId:uuid(new URL(request.url).searchParams.get("companyId"));
 return noCache(await paymentProtection(ctx,companyId));
 }catch(e){return handleContractorError(e);}
}
export async function POST(request:Request){
 try{
 const ctx=await contractorContext(),input=await request.json();
 const companyId=ctx.type==="partner"?ctx.companyId:uuid(input.companyId);
 const state=await paymentProtection(ctx,companyId),db=ctx.admin;
 if(input.action==="issue"){
 requireMaster(ctx);
 if(input.consent!==true)throw new ContractorAccessError("Electronic signature consent required.",400);
 const signer=required(input.signer,"authorized signer",160),days=Number(input.days);
 if(![7,15,30,45].includes(days))throw new ContractorAccessError("Choose Net 7, 15, 30 or 45.",400);
 const {error}=await db.from("contractor_payment_agreements").insert({company_id:companyId,version:PAYMENT_AGREEMENT_VERSION,terms:paymentAgreementTerms(state.company.name,days),payment_days:days,issued_by:ctx.userId,studio_signer:signer});
 if(error)throw error;
 await audited(ctx,{companyId,type:"Payment Agreement Issued",detail:{version:PAYMENT_AGREEMENT_VERSION}});
 }else if(input.action==="email"){
 requireMaster(ctx);
 if(!state.agreement)throw new ContractorAccessError("Sign and issue the agreement first.",409);
 const {data:contact,error:contactError}=await db.from("contractor_companies").select("contact_email,agreements_email").eq("id",companyId).single();
 if(contactError)throw contactError;
 const email=required(contact.agreements_email||contact.contact_email,"contractor email",320);
 if(input.recipient!==email)throw new ContractorAccessError("Recipient changed; reload and review before sending.",409);
 const a=state.agreement, signed=Boolean(a.partner_signed_at);
 const signatures="StudioScrubz: "+a.studio_signer+" | "+a.studio_signed_at+"\nContractor: "+(a.partner_signer??"Awaiting signature")+" | "+(a.partner_signed_at??"Pending");
 const pdf=contractorAgreementPdf(a.terms,signatures);
 const url="https://partners.studioscrubz.com/";
 const message=signed?"Attached is the mutually signed StudioScrubz contractor agreement for your records.":"Please review the attached StudioScrubz contractor agreement and sign in your secure contractor portal. Existing accepted work retains its agreed compensation and payment terms.";
 const delivery=await sendResendEmail({recipientEmail:email,subject:signed?"StudioScrubz — Signed Contractor Agreement":"StudioScrubz — Contractor Service Agreement",text:message+"\n\n"+url,html:"<p>"+escapeEmailHtml(message)+'</p><p><a href="'+url+'">Open contractor portal</a></p>',idempotencyKey:randomUUID(),replyTo:"info@studioscrubz.com",contractorAgreementDelivery:true,attachments:[{filename:"StudioScrubz_Contractor_Agreement.pdf",content:pdf.toString("base64"),contentType:"application/pdf"}]});
 await audited(ctx,{companyId,type:"Payment Agreement Emailed",detail:{recipient:email,providerId:delivery.id,version:a.version,signed}});
 return noCache({...await paymentProtection(ctx,companyId),emailSent:true});
 }else if(input.action==="sign"){
 requirePartner(ctx);
 if(ctx.role!=="Company Admin"||input.consent!==true)throw new ContractorAccessError("Authorized company signature and consent required.");
 const signer=required(input.signer,"authorized signer",160);
 if(!state.agreement||state.agreement.partner_signed_at||input.version!==state.agreement.version)throw new ContractorAccessError("Agreement unavailable or already signed.",409);
 const {data,error}=await db.from("contractor_payment_agreements").update({partner_signer:signer,partner_signed_at:new Date().toISOString(),partner_user_id:ctx.userId}).eq("company_id",companyId).eq("version",input.version).is("partner_signed_at",null).select("company_id").maybeSingle();
 if(error)throw error;if(!data)throw new ContractorAccessError("Agreement changed.",409);
 await audited(ctx,{companyId,type:"Payment Agreement Signed",detail:{version:input.version}});
 }else if(input.action==="hold"||input.action==="exception"){
 requireMaster(ctx);
 const reason=required(input.reason,"reason",1000);
 const patch=input.action==="hold"?{manual_hold:input.hold===true}:{exception_until:new Date(Date.now()+24*60*60*1000).toISOString(),exception_reason:reason};
 const {error}=await db.from("contractor_payment_controls").upsert({company_id:companyId,...patch,updated_by:ctx.userId,updated_at:new Date().toISOString()});
 if(error)throw error;
 await audited(ctx,{companyId,type:"Payment Control Updated",detail:{action:input.action,reason,...patch}});
 }else throw new ContractorAccessError("Unknown action.",400);
 return noCache(await paymentProtection(ctx,companyId));
 }catch(e){return handleContractorError(e);}
}
