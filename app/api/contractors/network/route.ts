import "server-only";
import { scheduleAttentionPushAfterResponse } from "@/lib/push/postResponse";
import {createHash} from "node:crypto";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {contractorContext,requireInternal,requireMaster,required,optional,uuid,noCache,handleContractorError,ContractorAccessError} from "@/lib/contractors/server";
import { sendPartnerApplicationWelcome } from "@/lib/email/partnerApplicationWelcome";

const welcomeFields = "id,contact_name,email,status,welcome_letter_sent_at";
const types=["Contracting Partner","Service Partner","Vendor"];
export async function GET(){try{const ctx=await contractorContext();requireInternal(ctx);const {data,error}=await ctx.admin.from("partner_network_applications").select("*").order("created_at",{ascending:false}).limit(500);if(error)throw error;return noCache({applications:data,canApprove:ctx.role==="Master Admin"});}catch(e){return handleContractorError(e);}}
export async function POST(request:Request){try{
 const raw=await request.text();if(raw.length>12000)throw new ContractorAccessError("Request too large.",413);
 const input=JSON.parse(raw);if(!input||typeof input!=="object")throw new ContractorAccessError("Invalid request.",400);
 if (input.action === "review" || input.action === "sendWelcomeLetter") {
  const ctx = await contractorContext();
  requireMaster(ctx);
  const id = uuid(input.id);
  const applications = () => ctx.admin.from("partner_network_applications");
  let application;

  if (input.action === "review") {
   const status = required(input.status, "status", 30);
   if (!["Under Review", "Approved", "Declined"].includes(status)) {
    throw new ContractorAccessError("Invalid status.", 400);
   }

   const review = {
    status,
    review_notes: optional(input.notes, 2000) ?? "",
    reviewed_by: ctx.userId,
    reviewed_at: new Date().toISOString(),
   };
   const update = applications().update(review).eq("id", id);
   if (status === "Under Review") {
    update.neq("status", status);
   }
   const result = await update.select(welcomeFields).maybeSingle();
   if (result.error) throw result.error;
   application = result.data;

   if (!application && status === "Under Review") {
    const { data, error } = await applications().update(review).eq("id", id).eq("status", status).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new ContractorAccessError("The application changed. Refresh and try again.", 409);
    return noCache({ ok: true });
   }
   if (!application) throw new ContractorAccessError("Application missing.", 404);
   if (status !== "Under Review") return noCache({ ok: true });
  } else {
   const { data, error } = await applications().select(welcomeFields).eq("id", id).maybeSingle();
   if (error) throw error;
   if (!data) throw new ContractorAccessError("Application missing.", 404);
   application = data;
   if (!["Submitted", "Under Review"].includes(application.status)) {
    throw new ContractorAccessError("Welcome letters can be sent for submitted applications and applications under review.", 409);
   }
  }

  if (application.welcome_letter_sent_at) return noCache({ ok: true });
  try {
   await sendPartnerApplicationWelcome(application);
   const { error } = await applications()
    .update({ welcome_letter_sent_at: new Date().toISOString() })
    .eq("id", id)
    .is("welcome_letter_sent_at", null);
   if (error) throw error;
  } catch (error) {
   console.error("Partner application welcome letter could not be confirmed", { applicationId: id, error });
   const message = "The welcome letter could not be confirmed. Use Send Welcome Letter to retry.";
   return noCache({ ok: true, warning: input.action === "review" ? `Review saved. ${message}` : message });
  }
  return noCache({ ok: true });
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
 scheduleAttentionPushAfterResponse();
 return noCache({ok:true});
 }catch(e){return handleContractorError(e);}}
