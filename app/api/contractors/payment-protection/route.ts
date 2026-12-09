import {randomUUID} from "node:crypto";
import {brandedContractorAgreementPdfBytes} from "@/lib/invoices/downloadPdf";
import {readFile} from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {sendResendEmail} from "@/lib/email/resend";
import {escapeEmailHtml} from "@/lib/email/studioScrubzTemplate";
import {contractorContext,requireMaster,required,uuid,noCache,handleContractorError,ContractorAccessError,audited} from "@/lib/contractors/server";
import {paymentProtection} from "@/lib/contractors/paymentProtectionServer";
import {PAYMENT_AGREEMENT_VERSION,paymentAgreementTerms} from "@/lib/contractors/paymentAgreement";
async function agreementPdf(state:Awaited<ReturnType<typeof paymentProtection>>,db:Awaited<ReturnType<typeof contractorContext>>["admin"],companyId:string,draftDays=7){
 const a=state.agreement;
 if(!a){
 const logo=await sharp(await readFile(path.join(process.cwd(),"public/branding/studioscrubz-logo.png"))).resize(220,220,{fit:"contain",background:"#143d1a"}).flatten({background:"#143d1a"}).jpeg({quality:88}).toBuffer();
 return Buffer.from(await brandedContractorAgreementPdfBytes(paymentAgreementTerms(state.company.name,draftDays),"DRAFT - NOT SIGNED\nStudioScrubz signature: __________________________\nAuthorized contractor signature: __________________________\nPrinted name: __________________________  Date: ______________",logo));
 }
 const signed=Boolean(a.partner_signed_at);
 const signatures="StudioScrubz: "+a.studio_signer+" | "+a.studio_signed_at+"\nContractor: "+(a.partner_signer??"Awaiting signature")+" | "+(a.partner_signed_at??"Pending");
 const logo=await sharp(await readFile(path.join(process.cwd(),"public/branding/studioscrubz-logo.png"))).resize(220,220,{fit:"contain",background:"#143d1a"}).flatten({background:"#143d1a"}).jpeg({quality:88}).toBuffer();
 let pdf=Buffer.from(await brandedContractorAgreementPdfBytes(a.terms,signatures+(signed?"":"\n\nAuthorized contractor signature: __________________________\nPrinted name: __________________________  Date: ______________"),logo));
 if(signed&&a.partner_user_id===null){const {data,error}=await db.storage.from("signed-agreements").download(`contractor-payment/${companyId}/${a.version}/signed.pdf`);if(error||!data)throw new ContractorAccessError("Executed PDF unavailable; email not sent.",409);pdf=Buffer.from(await data.arrayBuffer());}
 return pdf;
}
export async function GET(request:Request){
 try{
 const ctx=await contractorContext();
 const companyId=ctx.type==="partner"?ctx.companyId:uuid(new URL(request.url).searchParams.get("companyId"));
 const state=await paymentProtection(ctx,companyId);
 const params=new URL(request.url).searchParams;
 if(params.get("format")==="pdf"){
 requireMaster(ctx);
 const days=Number(params.get("days")??7);
 if(![7,15,30,45].includes(days))throw new ContractorAccessError("Invalid payment terms.",400);
 const pdf=await agreementPdf(state,ctx.admin,companyId,days);
 return new Response(new Uint8Array(pdf),{headers:{"Content-Type":"application/pdf","Content-Disposition":'inline; filename="StudioScrubz_Contractor_Agreement.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }
 return noCache(state);
 }catch(e){return handleContractorError(e);}
}
export async function POST(request:Request){
 try{
 const ctx=await contractorContext();
 const multipart=request.headers.get("content-type")?.includes("multipart/form-data");
 const form=multipart?await request.formData():null;
 const input=form?Object.fromEntries(form.entries()):await request.json();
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
 const a=state.agreement,signed=Boolean(a.partner_signed_at);
 const pdf=await agreementPdf(state,db,companyId);
 const message=signed?"Attached is the mutually signed StudioScrubz contractor agreement for your records.":"Please review the attached StudioScrubz contractor agreement and sign all required sections and return the completed PDF by replying directly to this email. The agreement remains pending until management verifies all signatures. Existing accepted work retains its agreed compensation and payment terms.";
 const delivery=await sendResendEmail({recipientEmail:email,subject:signed?"StudioScrubz — Signed Contractor Agreement":"StudioScrubz — Contractor Service Agreement",text:message,html:"<p>"+escapeEmailHtml(message)+"</p>",idempotencyKey:randomUUID(),replyTo:"info@studioscrubz.com",contractorAgreementDelivery:true,attachments:[{filename:"StudioScrubz_Contractor_Agreement.pdf",content:pdf.toString("base64"),contentType:"application/pdf"}]});
 await audited(ctx,{companyId,type:"Payment Agreement Emailed",detail:{recipient:email,providerId:delivery.id,version:a.version,signed}});
 return noCache({...await paymentProtection(ctx,companyId),emailSent:true});
 }else if(input.action==="sign"){
 throw new ContractorAccessError("Return the signed PDF by email. Management must verify it.",409);
 }else if(input.action==="verifyReturnedPdf"){
 requireMaster(ctx);
 const a=state.agreement;
 if(!a||a.partner_signed_at)throw new ContractorAccessError("No unsigned agreement is available.",409);
 if(!form||input.confirmed!=="true")throw new ContractorAccessError("Verify all signatures before completing.",400);
 const signer=required(input.signer,"authorized contractor signer",160),file=form.get("file");
 if(!(file instanceof File)||file.type!=="application/pdf"||file.size<5||file.size>3*1024*1024)throw new ContractorAccessError("Upload a signed PDF up to 3 MB.",400);
 const bytes=Buffer.from(await file.arrayBuffer());
 if(bytes.subarray(0,5).toString()!=="%PDF-")throw new ContractorAccessError("Invalid PDF file.",400);
 const path=`contractor-payment/${companyId}/${a.version}/signed.pdf`;
 const upload=await db.storage.from("signed-agreements").upload(path,bytes,{contentType:"application/pdf",upsert:false});
 if(upload.error)throw upload.error;
 const {data,error}=await db.from("contractor_payment_agreements").update({partner_signer:signer,partner_signed_at:new Date().toISOString(),partner_user_id:null}).eq("company_id",companyId).eq("version",a.version).is("partner_signed_at",null).select("company_id").maybeSingle();
 if(error||!data){await db.storage.from("signed-agreements").remove([path]);throw error??new ContractorAccessError("Agreement changed.",409);}
 await audited(ctx,{companyId,type:"Returned Payment Agreement PDF Verified",detail:{version:a.version,storagePath:path,signer}});
 }else if(input.action==="hold"||input.action==="exception"||input.action==="endException"){
 requireMaster(ctx);
 const reason=required(input.reason,"reason",1000);
 const patch=input.action==="hold"?{manual_hold:input.hold===true,exception_until:null,exception_reason:null}:input.action==="endException"?{exception_until:null,exception_reason:null}:{exception_until:new Date(Date.now()+24*60*60*1000).toISOString(),exception_reason:reason};
 const {error}=await db.from("contractor_payment_controls").upsert({company_id:companyId,...patch,updated_by:ctx.userId,updated_at:new Date().toISOString()});
 if(error)throw error;
 await audited(ctx,{companyId,type:"Payment Control Updated",detail:{action:input.action,reason,...patch}});
 }else throw new ContractorAccessError("Unknown action.",400);
 return noCache(await paymentProtection(ctx,companyId));
 }catch(e){return handleContractorError(e);}
}
