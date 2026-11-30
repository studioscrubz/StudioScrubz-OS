import "server-only";
import {randomUUID} from "node:crypto";
import {contractorContext,requireMaster,uuid,required,optional,ContractorAccessError,handleContractorError,noCache,audited} from "@/lib/contractors/server";
import {sendResendEmail} from "@/lib/email/resend";
import {escapeEmailHtml} from "@/lib/email/studioScrubzTemplate";
const bucket="contractor-insurance-private",table="contractor_insurance_certificates";
const fields="id,company_id,certificate_holder,insurance_type,provider,policy_number,effective_date,expires_date,additional_insured,file_name,created_at,archived_at";
export async function GET(request:Request){
 try{
 const ctx=await contractorContext(),params=new URL(request.url).searchParams;
 const companyId=ctx.type==="partner"?ctx.companyId:uuid(params.get("companyId"));
 const id=params.get("id");
 if(id){
 let query=ctx.admin.from(table).select(fields+",storage_path").eq("company_id",companyId).eq("id",uuid(id));
 if(ctx.type==="partner")query=query.is("archived_at",null);
 const {data,error}=await query.maybeSingle();
 if(error||!data)throw new ContractorAccessError("Certificate unavailable.",404);
 const file=await ctx.admin.storage.from(bucket).download(data.storage_path);
 if(file.error||!file.data)throw new ContractorAccessError("Certificate unavailable.",404);
 return new Response(file.data,{headers:{"Content-Type":"application/pdf","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Disposition":(params.get("download")==="1"?"attachment":"inline")+'; filename="Certificate_of_Insurance.pdf"'}});
 }
 let query=ctx.admin.from(table).select(fields).eq("company_id",companyId);
 if(ctx.type==="partner")query=query.is("archived_at",null);
 const {data,error}=await query.order("created_at",{ascending:false});if(error)throw error;
 return noCache({certificates:data??[]});
 }catch(e){return handleContractorError(e);}
}
export async function POST(request:Request){
 try{
 const ctx=await contractorContext();requireMaster(ctx);
 const form=await request.formData(),companyId=uuid(form.get("companyId")),action=form.get("action");
 const {data:company,error:ce}=await ctx.admin.from("contractor_companies").select("id,name,status,operations_email,contact_email").eq("id",companyId).single();
 if(ce||!company||company.status!=="Active")throw new ContractorAccessError("Select an active company.",400);
 if(action==="upload"){
 const file=form.get("file");
 if(!(file instanceof File)||file.type!=="application/pdf"||file.size<5||file.size>3145728)throw new ContractorAccessError("Upload a PDF up to 3 MB.",400);
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw new ContractorAccessError("Invalid PDF.",400);
 const effective=required(form.get("effective"),"effective date",10),expires=required(form.get("expires"),"expiration date",10);
 const valid=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!valid(effective)||!valid(expires)||expires<effective)throw new ContractorAccessError("Enter valid policy dates.",400);
 const metadata={company_id:companyId,certificate_holder:required(form.get("holder"),"certificate holder",200),insurance_type:required(form.get("insuranceType"),"insurance type",120),provider:required(form.get("provider"),"insurance provider",200),policy_number:optional(form.get("policy"),150),effective_date:effective,expires_date:expires,additional_insured:form.get("additional")==="true",file_name:file.name.slice(0,180),uploaded_by:ctx.userId};
 const path=companyId+"/"+randomUUID()+".pdf";
 const upload=await ctx.admin.storage.from(bucket).upload(path,bytes,{contentType:"application/pdf",upsert:false});if(upload.error)throw upload.error;
 const {data,error}=await ctx.admin.from(table).insert({...metadata,storage_path:path}).select("id").single();
 if(error){await ctx.admin.storage.from(bucket).remove([path]);throw error;}
 await audited(ctx,{companyId,type:"Insurance Certificate Uploaded",detail:{certificateId:data.id}});
 }else if(action==="archive"||action==="email"){
 const id=uuid(form.get("id"));
 const {data,error}=await ctx.admin.from(table).select("*").eq("company_id",companyId).eq("id",id).is("archived_at",null).single();
 if(error||!data)throw new ContractorAccessError("Certificate unavailable.",404);
 if(action==="archive"){
 const {error:e}=await ctx.admin.from(table).update({archived_at:new Date().toISOString()}).eq("id",id).eq("company_id",companyId);if(e)throw e;
 }else{
 const recipient=required(company.operations_email||company.contact_email,"operations email",320);
 if(form.get("recipient")!==recipient)throw new ContractorAccessError("Recipient changed; reload and review.",409);
 const file=await ctx.admin.storage.from(bucket).download(data.storage_path);if(file.error||!file.data)throw new ContractorAccessError("Certificate unavailable.",404);
 const message="Attached is the StudioScrubz certificate of insurance for "+company.name+". Please retain it for your records.";
 const delivery=await sendResendEmail({recipientEmail:recipient,subject:"StudioScrubz | Certificate of Insurance",text:message,html:"<p>"+escapeEmailHtml(message)+"</p>",replyTo:"info@studioscrubz.com",idempotencyKey:randomUUID(),contractorOperationsDelivery:true,attachments:[{filename:"StudioScrubz_Certificate_of_Insurance.pdf",content:Buffer.from(await file.data.arrayBuffer()).toString("base64"),contentType:"application/pdf"}]});
 await audited(ctx,{companyId,type:"Insurance Certificate Emailed",detail:{certificateId:id,providerId:delivery.id}});
 }
 }else throw new ContractorAccessError("Unknown action.",400);
 return noCache({success:true});
 }catch(e){return handleContractorError(e);}
}
