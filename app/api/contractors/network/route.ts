import "server-only";
import {createHash} from "node:crypto";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {contractorContext,requireInternal,requireMaster,required,optional,uuid,noCache,handleContractorError,ContractorAccessError} from "@/lib/contractors/server";
const types=["Contracting Partner","Service Partner","Vendor"];
export async function GET(){try{const ctx=await contractorContext();requireInternal(ctx);const {data,error}=await ctx.admin.from("partner_network_applications").select("*").order("created_at",{ascending:false}).limit(500);if(error)throw error;return noCache({applications:data,canApprove:ctx.role==="Master Admin"});}catch(e){return handleContractorError(e);}}
export async function POST(request:Request){try{
 const raw=await request.text();if(raw.length>12000)throw new ContractorAccessError("Request too large.",413);
 const input=JSON.parse(raw);if(!input||typeof input!=="object")throw new ContractorAccessError("Invalid request.",400);
 if(input.action==="review"){
  const ctx=await contractorContext();requireMaster(ctx);
  const status=required(input.status,"status",30);if(!["Under Review","Approved","Declined"].includes(status))throw new ContractorAccessError("Invalid status.",400);
  const {data,error}=await ctx.admin.from("partner_network_applications").update({status,review_notes:optional(input.notes,2000)??"",reviewed_by:ctx.userId,reviewed_at:new Date().toISOString()}).eq("id",uuid(input.id)).select("id").single();if(error||!data)throw error??new Error("Application missing.");return noCache({ok:true});
 }
 if(input.action!=="apply")throw new ContractorAccessError("Invalid action.",400);
 const db=createSupabaseAdminClient();
 const fingerprint=createHash("sha256").update(request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()||"unknown").digest("hex");
 const {data:allowed,error:rateError}=await db.rpc("consume_partner_network_rate_limit",{p_fingerprint:fingerprint});
 if(rateError)throw rateError;if(!allowed)throw new ContractorAccessError("Too many applications. Please try again later.",429);
 const email=required(input.email,"email",320).toLowerCase();if(!/^\S+@\S+\.\S+$/.test(email))throw new ContractorAccessError("Enter a valid email.",400);
 const partnership_type=required(input.partnershipType,"partnership type",30),division=required(input.division,"division",30);
 if(!types.includes(partnership_type)||!["Residential","Commercial","Both","Not applicable"].includes(division))throw new ContractorAccessError("Select valid partnership details.",400);
 if(input.websiteConfirm)return noCache({ok:true});
 if(input.consent!==true)throw new ContractorAccessError("Please confirm your application.",400);
 const {error}=await db.from("partner_network_applications").insert({company_name:required(input.companyName,"company name",200),contact_name:required(input.contactName,"contact name",160),email,phone:optional(input.phone,60)??"",partnership_type,division,details:optional(input.details,2000)??""});if(error)throw error;
 return noCache({ok:true});
 }catch(e){return handleContractorError(e);}}
