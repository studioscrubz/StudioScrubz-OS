import { workOrderNumberPattern } from "@/lib/jobs/ljWorkOrder";
import {contractorInvoiceAttachment} from "@/lib/email/contractorInvoiceAttachment";
import {requirePaymentProtection} from "@/lib/contractors/paymentProtectionServer";
import { isLjContractor } from "@/lib/email/ljDeliveryPolicy";
import { LJ_STOREFRONT_SERVICE, ljStorefrontScope, lululemonWorkOrder } from "@/lib/contractors/ljStorefront";
import {contractorServiceScope,starbucksScope,type ContractorScopeCatalog} from "@/lib/contractors/scopeCatalog";
import {contractorBookingFrequency} from "@/lib/contractors/bookingFrequency";
import {bookingClientKind,bravaPayout} from "@/lib/contractors/bravaPayout";
import "server-only";
import {getContractorMonthlyAvailability} from "@/lib/contractors/availability";
import {contractorDateAllowed,contractorStartAllowed,validContractorDivision,type ContractorDivision} from "@/lib/contractors/division";
import {createHash} from "node:crypto";
import { contractorScheduledJobStatuses, type ContractorScheduledJob } from "@/lib/contractors/scheduledJobs";
import { scheduleAttentionPushAfterResponse } from "@/lib/push/postResponse";
import { US_STATE_OPTIONS } from "@/components/forms/UsStateSelect";
import { contractorPropertyConditions, contractorScopeOptions, editableContractorRequestStatuses, type ContractorRequestOptions, type ContractorJobOptions, type ContractorPropertyType } from "@/lib/contractors/jobOptions";
import { loadAuthoritativeCatalog, publicCatalog } from "@/lib/services/publicEstimateRequests";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { calculateProfitability } from "@/lib/pricing/profitability";
import { validateProfitabilitySettings } from "@/lib/pricing/profitabilitySettings";
import type { TravelProjection } from "@/types/profitability";
import { PersonalEmailSetupError, resolvePersonalEmailSenderById } from "@/lib/email/personalSender";
import { sendContractorWelcome } from "@/lib/email/contractorWelcome";
import { sendResendEmail } from "@/lib/email/resend";
import { escapeEmailHtml } from "@/lib/email/studioScrubzTemplate";
import { contractorContext,requireInternal,requireMaster,requirePartner,partnerOpportunity,internalOpportunity,
 audited,required,optional,money,uuid,handleContractorError,noCache,ContractorAccessError,
 type ContractorContext } from "@/lib/contractors/server";

type Input=Record<string,unknown>;
async function body(request:Request):Promise<Input>{
 const raw=await request.text();
 if(raw.length>30000)throw new ContractorAccessError("Request is too large.",413);
 const obj=JSON.parse(raw) as unknown;
 if(!obj||Array.isArray(obj)||typeof obj!=="object")throw new ContractorAccessError("Invalid request.",400);
 return obj as Input;
}
type LinkedJobStatus = {id:string;status:string;scheduled_date:string|null;start_time:string|null;completed_at?:string|null};
type LinkedInvoiceStatus = {id:string;job_id:string;status:string;total:number;amount_paid:number};
function effectiveOpportunityStatuses<T extends {id:string;status:string;linked_job_id:string|null;quality_approved_at?:string|null}>(
  opportunities:T[],jobs:LinkedJobStatus[],invoices:LinkedInvoiceStatus[],
):T[]{
 const jobsById=new Map(jobs.map(j=>[j.id,j]));
 const invoicesByJob=new Map<string,LinkedInvoiceStatus[]>();
 for(const invoice of invoices){
  const all=invoicesByJob.get(invoice.job_id)??[];
  all.push(invoice);invoicesByJob.set(invoice.job_id,all);
 }
 return opportunities.map(op=>{
  if(!op.linked_job_id||["Declined","Cancelled","Disputed"].includes(op.status))return op;
  const job=jobsById.get(op.linked_job_id);
  if(!job)return op;
  let status=op.status;
  if(job.status==="Cancelled"||job.status==="Archived")status="Cancelled";
  else if(job.status==="In Progress")status="In Progress";
  else if(job.status==="Scheduled"||job.status==="Crew Assigned")status="Scheduled";
  else if(job.status==="Ready to Schedule")status="Crew Assignment";
  else if(job.status==="Completed"){
   if(!op.quality_approved_at)status="Pending Quality Review";
   else{
    const linkedInvoices=invoicesByJob.get(job.id)??[];
    if(!linkedInvoices.length)status="Completed";
    else if(linkedInvoices.every(x=>Number(x.amount_paid)>=Number(x.total)&&Number(x.total)>0))status="Paid";
    else status="Invoiced";
   }
  }
  return {...op,status};
 });
}
async function activeOperationsManager(ctx:ContractorContext,managerId:string|null){
 if(!managerId)return null;
 const {data,error}=await ctx.admin.from("user_profiles").select("id,display_name")
  .eq("id",managerId).eq("is_active",true).in("role",["Manager","Master Admin"]).maybeSingle();
 if(error)throw error;
 return data;
}

async function opportunityPartner(ctx:ContractorContext,opportunity:{company_id:string;submitted_by:string|null}){
 if(opportunity.submitted_by)return opportunity.submitted_by;
 const {data,error}=await ctx.admin.from("contractor_members").select("user_id")
  .eq("company_id",opportunity.company_id).eq("member_role","Company Admin").eq("is_active",true)
  .order("joined_at",{ascending:true}).order("id").limit(1).maybeSingle();
 if(error)throw error;
 if(!data)throw new ContractorAccessError("The contractor needs an active portal owner to receive this message.",409);
 return data.user_id;
}
async function privateThread(ctx:ContractorContext,companyId:string,partnerUserId:string){
 const {data:company,error}=await ctx.admin.from("contractor_companies").select("assigned_manager_id,status")
  .eq("id",companyId).maybeSingle();
 if(error)throw error;
 if(!company||company.status!=="Active")throw new ContractorAccessError("An active contractor company is required.",404);
 const manager=await activeOperationsManager(ctx,company.assigned_manager_id);
 if(!manager)throw new ContractorAccessError("StudioScrubz must assign an Operations Manager before you can send messages.",409);
 if(ctx.type==="internal"&&manager.id!==ctx.userId)
  throw new ContractorAccessError("Only the assigned Operations Manager can access this conversation.");
 const {data:member,error:memberError}=await ctx.admin.from("contractor_members").select("user_id")
  .eq("company_id",companyId).eq("user_id",partnerUserId).eq("is_active",true).maybeSingle();
 if(memberError)throw memberError;
 if(!member)throw new ContractorAccessError("Select an active contractor profile.",404);
 return {company_id:companyId,partner_user_id:partnerUserId,manager_user_id:manager.id};
}

async function postPrivateMessage(ctx:ContractorContext,thread:Awaited<ReturnType<typeof privateThread>>,opportunityId:string|null,message:string){
 const {data,error}=await ctx.admin.from("contractor_private_messages").insert({...thread,
  opportunity_id:opportunityId,sender_side:ctx.type==="partner"?"Contractor":"StudioScrubz",body:message}).select("id").single();
 if(error)throw error;
 await audited(ctx,{companyId:thread.company_id,opportunityId:opportunityId??undefined,type:"Private Message Posted",detail:{messageId:data.id}});
 return data.id;
}

async function contractorInvoiceTotals(db:ContractorContext["admin"],clientIds:string[]){
 const totals:Record<string,{total:number;balanceDue:number}>={};
 for(let start=0;start<clientIds.length;start+=100){
  const ids=clientIds.slice(start,start+100);
  const pageSize=500;
  for(let offset=0;;offset+=pageSize){
   const {data,error}=await db.from("invoices").select("client_id,total,balance_due")
    .in("client_id",ids).is("archived_at",null).not("status","in","(Cancelled,Archived)")
    .order("id").range(offset,offset+pageSize-1);
   if(error)throw error;
   for(const invoice of data){
    if(!invoice.client_id)continue;
    const entry=totals[invoice.client_id]??={total:0,balanceDue:0};
    entry.total+=Number(invoice.total);
    entry.balanceDue+=Number(invoice.balance_due);
   }
   if(data.length<pageSize)break;
  }
 }
 return totals;
}

async function upcomingContractorJobs(db:ContractorContext["admin"],clientIds:string[],includeOpportunitySource=false):Promise<ContractorScheduledJob[]>{
 if(!clientIds.length)return [];
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const {data,error}=await db.from("jobs")
  .select("id,client_id,job_number,service_name,property_name,scheduled_date,start_time,source_contractor_opportunity_id,client:clients!jobs_client_id_fkey!inner(id),property:properties!jobs_property_id_fkey(client_id,address,address_line_2,city,state,zip)")
  .in("client_id",clientIds).eq("client.client_type","Contractor").eq("client.status","Active").is("client.archived_at",null)
  .is("archived_at",null).in("status",contractorScheduledJobStatuses).gte("scheduled_date",today)
  .order("scheduled_date").order("start_time").order("id");
 if(error)throw error;
 return (data??[]).flatMap(row=>{
  if(!row.scheduled_date)return [];
  const linkedProperty=Array.isArray(row.property)?row.property[0]:row.property;
  const property=linkedProperty?.client_id===row.client_id?linkedProperty:null;
  const location=property?[property.address,property.address_line_2,property.city,[property.state,property.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "):null;
  return [{id:row.id,job_number:row.job_number,service_name:row.service_name,property_name:row.property_name,
   location,scheduled_date:row.scheduled_date,start_time:row.start_time,
   ...(includeOpportunitySource?{sourceOpportunityId:row.source_contractor_opportunity_id}:{})}];
 });
}

async function contractorInvoiceHistory(db:ContractorContext["admin"],companyId:string,clientId:string|null){
 if(!clientId)return [];
 const history=[];
 const pageSize=100;
 for(let offset=0;;offset+=pageSize){
  const {data,error}=await db.from("invoices")
   .select("id,invoice_number,status,total,amount_paid,balance_due,issue_date,job_id,job_lines:invoice_job_lines(job_id)")
   .eq("client_id",clientId).is("archived_at",null).not("status","in","(Draft,Cancelled,Archived)")
   .order("issue_date",{ascending:false}).order("id").range(offset,offset+pageSize-1);
  if(error)throw error;
  const rows=data??[];
  const jobIds=[...new Set(rows.flatMap(row=>[row.job_id,...(row.job_lines??[]).map(line=>line.job_id)].filter((id):id is string=>Boolean(id))))];
  const otherCompanyJobs=new Set<string>();
  const jobsAwaitingQualityReview=new Set<string>();
  for(let start=0;start<jobIds.length;start+=100){
   const {data:reviews,error:reviewError}=await db.from("contractor_opportunities")
    .select("linked_job_id,company_id,quality_approved_at").in("linked_job_id",jobIds.slice(start,start+100));
   if(reviewError)throw reviewError;
   for(const review of reviews??[]){
    if(!review.linked_job_id)continue;
    if(review.company_id!==companyId)otherCompanyJobs.add(review.linked_job_id);
    else if(!review.quality_approved_at)jobsAwaitingQualityReview.add(review.linked_job_id);
   }
  }
  for(const {job_id,job_lines,...invoice} of rows){
   const linkedJobs=[job_id,...(job_lines??[]).map(line=>line.job_id)];
   if(linkedJobs.some(id=>id&&otherCompanyJobs.has(id)))continue;
   // A settled billing record can be visible before its jobs' photos are approved.
   if(invoice.status!=="Paid"&&linkedJobs.some(id=>id&&jobsAwaitingQualityReview.has(id)))continue;
   history.push(invoice);
  }
  if(rows.length<pageSize)return history;
 }
}

async function completedContractorJobs(db:ContractorContext["admin"],companyId:string,clientId:string|null){
 if(!clientId)return [];
 const history=[];
 const pageSize=100;
 for(let offset=0;;offset+=pageSize){
  const {data,error}=await db.from("jobs")
   .select("id,job_number,property_name,service_name,completed_at,client:clients!jobs_client_id_fkey!inner(company_name,first_name,last_name)")
   .eq("client_id",clientId).eq("client.client_type","Contractor").eq("client.status","Active").is("client.archived_at",null)
   .eq("status","Completed").is("archived_at",null)
   .order("completed_at",{ascending:false,nullsFirst:false}).order("scheduled_date",{ascending:false,nullsFirst:false})
   .order("id").range(offset,offset+pageSize-1);
  if(error)throw error;
  if(!data.length)return history;
  const {data:foreignLinks,error:linkError}=await db.from("contractor_opportunities")
   .select("linked_job_id").in("linked_job_id",data.map(job=>job.id)).neq("company_id",companyId);
  if(linkError)throw linkError;
  const blockedJobs=new Set(foreignLinks.map(link=>link.linked_job_id));
  for(const {client:linkedClient,...job} of data){
   if(blockedJobs.has(job.id))continue;
   const client=Array.isArray(linkedClient)?linkedClient[0]:linkedClient;
   if(!client)continue;
   history.push({...job,client_name:client.company_name?.trim()||[client.first_name,client.last_name].filter(Boolean).join(" ").trim()||"Contractor client"});
  }
  if(data.length<pageSize)return history;
 }
}

async function completedContractorJobCounts(db:ContractorContext["admin"],clientIds:string[]){
 const counts:Record<string,number>={};
 for(let start=0;start<clientIds.length;start+=20){
  await Promise.all(clientIds.slice(start,start+20).map(async clientId=>{
   const {count,error}=await db.from("jobs").select("id",{count:"exact",head:true})
    .eq("client_id",clientId).eq("status","Completed").is("archived_at",null);
   if(error)throw error;
   counts[clientId]=count??0;
  }));
 }
 return counts;
}

// Dashboard totals can be requested independently from the actionable contractor
// records, so slow history/count queries never gate the main dashboard paint.
async function contractorDashboardSummary(ctx:ContractorContext){
 requireInternal(ctx);
 const db=ctx.admin;
 const [companies,clients]=await Promise.all([
  db.from("contractor_companies").select("client_id,status").not("client_id","is",null),
  db.from("clients").select("id").eq("client_type","Contractor").eq("status","Active").is("archived_at",null),
 ]);
 if(companies.error||clients.error)throw companies.error??clients.error;
 const eligible=new Set((companies.data??[])
  .filter(company=>company.status!=="Archived"&&company.status!=="Suspended")
  .map(company=>company.client_id).filter((id):id is string=>Boolean(id)));
 const ids=(clients.data??[]).map(client=>client.id).filter(id=>eligible.has(id));
 const [invoiceTotals,upcomingJobs,completedJobCounts]=await Promise.all([
  contractorInvoiceTotals(db,ids),
  upcomingContractorJobs(db,ids),
  completedContractorJobCounts(db,ids),
 ]);
 return {invoiceTotals,upcomingJobs,completedJobCounts};
}
async function list(ctx:ContractorContext,includeInvoiceTotals:boolean,includeScheduledJobs=false){
 const db=ctx.admin;
 if(ctx.type==="internal"){
  const [companies,opportunities,offers,invitations,assessments,members,documents,managers,attempts,followups,activeClients]=await Promise.all([
   db.from("contractor_companies").select("*").order("created_at",{ascending:false}).limit(500),
   db.from("contractor_opportunities").select("*").order("created_at",{ascending:false}).limit(500),
   db.from("contractor_offers").select("*").order("created_at",{ascending:false}).limit(500),
   db.from("contractor_invitations").select("id,company_id,invited_email,member_role,expires_at,status,delivery_status,created_at,redeemed_at").order("created_at",{ascending:false}).limit(500),
   db.from("contractor_profitability").select("*").limit(500),
   db.from("contractor_members").select("id,company_id,user_id,email,member_role,is_active,joined_at").limit(500),
   db.from("contractor_documents").select("id,company_id,opportunity_id,file_name,mime_type,file_size,category,created_at").limit(500),
   db.from("user_profiles").select("id,display_name,email,role").in("role",["Master Admin","Manager"]).eq("is_active",true).limit(50),
   db.from("contractor_contact_attempts").select("id,company_id,opportunity_id,method,outcome,notes,attempted_at").order("attempted_at",{ascending:false}).limit(500),
   db.from("contractor_followups").select("id,company_id,opportunity_id,assigned_manager_id,note,due_at,status,created_at").order("due_at",{ascending:true}).limit(500),
   db.from("clients").select("id,company_name,first_name,last_name,phone,email")
    .eq("client_type","Contractor").eq("status","Active").is("archived_at",null),
  ]);
  for(const item of [companies,opportunities,offers,invitations,assessments,members,documents,managers,attempts,followups,activeClients])if(item.error)throw item.error;
  const managedCompanies=(companies.data??[]).filter(c=>c.assigned_manager_id===ctx.userId&&c.status==="Active").map(c=>c.id);
  const activeMembers=new Set((members.data??[]).filter(m=>m.is_active).map(m=>`${m.company_id}:${m.user_id}`));
  const {data:privateMessages,error:messagesError}=managedCompanies.length
   ?await db.from("contractor_private_messages").select("id,company_id,partner_user_id,opportunity_id,sender_side,body,created_at,read_at")
    .eq("manager_user_id",ctx.userId).in("company_id",managedCompanies).order("created_at",{ascending:false}).limit(500)
   :{data:[],error:null};
  if(messagesError)throw messagesError;
  const messages=(privateMessages??[]).filter(m=>activeMembers.has(`${m.company_id}:${m.partner_user_id}`));
  const linkedIds=(opportunities.data??[]).map(x=>x.linked_job_id).filter((x):x is string=>Boolean(x));
  const invoiceFields="id,invoice_number,status,total,amount_paid,due_date,archived_at";
  const [jobs,invoices,invoiceLines]=await Promise.all([
   linkedIds.length?db.from("jobs").select("id,status,scheduled_date,start_time,estimated_duration,completed_at,assigned_team,assigned_crew_id").in("id",linkedIds):Promise.resolve({data:[],error:null}),
   linkedIds.length?db.from("invoices").select(`job_id,${invoiceFields}`).in("job_id",linkedIds).is("archived_at",null).not("status","in","(Cancelled,Archived)"):Promise.resolve({data:[],error:null}),
   linkedIds.length?db.from("invoice_job_lines")
    .select(`job_id,invoice:invoices!invoice_job_lines_invoice_id_fkey!inner(${invoiceFields})`)
    .in("job_id",linkedIds).is("invoice.archived_at",null).not("invoice.status","in","(Cancelled,Archived)"):Promise.resolve({data:[],error:null}),
  ]);
  if(jobs.error||invoices.error||invoiceLines.error)throw jobs.error??invoices.error??invoiceLines.error;
  const invoicesByJob=new Map((invoices.data??[]).map(invoice=>[`${invoice.job_id}:${invoice.id}`,invoice]));
  for(const {job_id,invoice} of invoiceLines.data??[]){
   const linkedInvoice=Array.isArray(invoice)?invoice[0]:invoice;
   if(linkedInvoice)invoicesByJob.set(`${job_id}:${linkedInvoice.id}`,{...linkedInvoice,job_id});
  }
  const jobInvoices=[...invoicesByJob.values()];
  const portalByClient=new Map((companies.data??[]).map(company=>[company.client_id,company]));
  const directory=(activeClients.data??[]).flatMap(client=>{
   const portal=portalByClient.get(client.id);
   if(!portal||portal.status==="Archived"||portal.status==="Suspended")return [];
   const contactName=[client.first_name,client.last_name].filter(Boolean).join(" ");
   return [{
    clientId:client.id,companyId:portal.id,
    name:client.company_name?.trim()||contactName||portal.name,
    contactName:portal.contact_name?.trim()||contactName,
    email:portal.contact_email?.trim()||client.email,
    phone:portal.phone?.trim()||client.phone,portalStatus:portal.status,
   }];
  }).sort((a,b)=>a.name.localeCompare(b.name));
  const directoryClientIds=directory.map(entry=>entry.clientId);
  const [invoiceTotals,upcomingJobs,completedJobCounts]=includeInvoiceTotals?await Promise.all([
   contractorInvoiceTotals(db,directoryClientIds),upcomingContractorJobs(db,directoryClientIds),
   completedContractorJobCounts(db,directoryClientIds),
  ]):[undefined,includeScheduledJobs?await upcomingContractorJobs(db,directoryClientIds,true):[],undefined];
  return {role:ctx.role,companies:companies.data,directory,invoiceTotals,upcomingJobs,completedJobCounts,opportunities:effectiveOpportunityStatuses(opportunities.data??[],jobs.data??[],jobInvoices),offers:offers.data,messages,
   invitations:invitations.data,assessments:assessments.data,members:members.data,documents:documents.data,managers:managers.data,
   viewerId:ctx.userId,attempts:attempts.data,followups:followups.data,
   jobs:jobs.data,invoices:jobInvoices};
 }
 const companyId=ctx.companyId;
 const [company,opportunities,offers,documents]=await Promise.all([
  db.from("contractor_companies").select("id,contractor_code,name,contact_name,contact_email,phone,business_address,territories,service_types,scope_catalog,payment_terms,status,assigned_manager_id,client_id,contractor_division")
   .eq("id",companyId).single(),
  db.from("contractor_opportunities").select("id,opportunity_number,company_id,service_type,property_name,property_address,property_type,request_options,square_feet,bedrooms,bathrooms,scope_of_work,property_condition,requested_date,requested_time,estimated_person_hours,cleaner_count,proposed_amount,pricing_basis,special_instructions,access_arrangements,status,final_scope,agreed_amount,partner_confirmed_at,linked_job_id,quality_approved_at,created_at,updated_at,internal_confirmed_at,submitted_by").eq("company_id",companyId).or("status.neq.Cancelled,linked_job_id.not.is.null").order("created_at",{ascending:false}).limit(500),
  db.from("contractor_offers").select("id,opportunity_id,company_id,offered_by_side,amount,pricing_basis,scope_text,created_at").eq("company_id",companyId).order("created_at",{ascending:false}).limit(500),
  db.from("contractor_documents").select("id,opportunity_id,file_name,mime_type,file_size,category,created_at").eq("company_id",companyId).limit(500),
 ]);
 for(const item of [company,opportunities,offers,documents])if(item.error)throw item.error;
 if(!company.data)throw new ContractorAccessError("Company unavailable.",404);
 const {assigned_manager_id:managerId,client_id:clientId,...publicCompany}=company.data;
 if(publicCompany.status!=="Active")throw new ContractorAccessError("Company portal access is inactive.");
 const manager=await activeOperationsManager(ctx,managerId);
 const {data:messages,error:messagesError}=manager
  ?await db.from("contractor_private_messages").select("id,opportunity_id,sender_side,body,created_at,read_at")
   .eq("company_id",companyId).eq("partner_user_id",ctx.userId).eq("manager_user_id",manager.id)
   .order("created_at",{ascending:false}).limit(500)
  :{data:[],error:null};
 if(messagesError)throw messagesError;
 const linkedIds=(opportunities.data??[]).map(x=>x.linked_job_id).filter((x):x is string=>Boolean(x));
 const approvedJobIds=(opportunities.data??[]).filter(x=>Boolean(x.quality_approved_at))
  .map(x=>x.linked_job_id).filter((x):x is string=>Boolean(x));
 const [upcomingJobs,jobs,invoices,invoiceHistory,completedJobs,scopeChanges]=await Promise.all([
  upcomingContractorJobs(db,clientId?[clientId]:[]),
  linkedIds.length?db.from("jobs").select("id,status,scheduled_date,start_time,completed_at").in("id",linkedIds):Promise.resolve({data:[],error:null}),
  approvedJobIds.length?db.from("invoices").select("id,job_id,invoice_number,status,total,amount_paid,due_date").in("job_id",approvedJobIds).is("archived_at",null).neq("status","Cancelled"):Promise.resolve({data:[],error:null}),
  contractorInvoiceHistory(db,companyId,clientId),
  completedContractorJobs(db,companyId,clientId),
  linkedIds.length ? db.from("change_requests").select("id,job_id,title,description,price_impact,time_impact_minutes,status")
    .in("job_id",linkedIds).in("status",["Sent","Approved","Declined"]).order("created_at",{ascending:false}).limit(500)
    : Promise.resolve({data:[],error:null}),
 ]);
 if(jobs.error||invoices.error||scopeChanges.error)throw jobs.error??invoices.error??scopeChanges.error;
 return {role:ctx.role,company:publicCompany,viewerId:ctx.userId,upcomingJobs,invoiceHistory,completedJobs,scopeChanges:scopeChanges.data,operationsManager:manager?{name:manager.display_name??"Operations Manager"}:null,opportunities:effectiveOpportunityStatuses(opportunities.data??[],jobs.data??[],invoices.data??[]),offers:offers.data,messages,
  documents:ctx.role==="Company Admin"?documents.data:(documents.data??[]).filter(x=>x.category!=="Tax"),
  jobs:jobs.data,invoices:invoices.data};
}
async function loadContractorJobOptions(companyName?: string | null):Promise<ContractorJobOptions>{
 const {services}=publicCatalog(await loadAuthoritativeCatalog());
 const options: ContractorJobOptions["services"] = services.map(({name,division,addons})=>({name,division,addons:[...new Set(addons.map(addon=>addon.name))]}));
 if(ljStorefrontScope(companyName,LJ_STOREFRONT_SERVICE)&&!options.some(option=>option.name===LJ_STOREFRONT_SERVICE&&option.division==="Commercial")){
  options.push({name:LJ_STOREFRONT_SERVICE,division:"Commercial",addons:[]});
 }
 return {services:options};
}
function validatedSelections(value:unknown,available:readonly string[],label:string){
 if(!Array.isArray(value)||value.length>available.length||
   value.some(item=>typeof item!=="string"||!available.includes(item)))
  throw new ContractorAccessError(`Select valid ${label} options.`,400);
 return [...new Set<string>(value)];
}
export async function GET(request:Request){
 try{
  const ctx=await contractorContext();
  const params=new URL(request.url).searchParams;
  const view=params.get("view");
  if(view==="admin-portal-preview"){
   requireMaster(ctx);
   const companyId=uuid(params.get("companyId"));
   const {data:company,error:companyError}=await ctx.admin.from("contractor_companies")
    .select("id,status").eq("id",companyId).maybeSingle();
   if(companyError)throw companyError;
   if(!company||company.status!=="Active")throw new ContractorAccessError("Active contractor company not found.",404);
   // This is a read-only projection; it never creates a contractor session or
   // grants membership. The existing partner data query enforces company scoping.
   const preview=await list({
    type:"partner",userId:ctx.userId,role:"Company Admin",
    companyId,admin:ctx.admin,
   },false);
   return noCache({
    preview:true,
    company:preview.company,
    role:"Company Admin",
    opportunities:preview.opportunities,
    offers:preview.offers,
    upcomingJobs:preview.upcomingJobs,
    completedJobs:preview.completedJobs,
    invoiceHistory:preview.invoiceHistory,
    jobs:preview.jobs,
    invoices:preview.invoices,
    operationsManager:preview.operationsManager,
    // Never expose teammate-private messages or secured documents in the preview.
    messages:[],
    documents:[],
   });
  }
  if(view==="dashboard-summary")return noCache(await contractorDashboardSummary(ctx));
  if(view==="availability-month"){
   if(ctx.type==="internal"){
    requireMaster(ctx);
    const previewCompanyId=uuid(params.get("previewCompanyId"));
    const {data:company,error}=await ctx.admin.from("contractor_companies")
     .select("status").eq("id",previewCompanyId).maybeSingle();
    if(error)throw error;
    if(company?.status!=="Active")throw new ContractorAccessError("Contractor preview unavailable.",404);
   }else requirePartner(ctx);
   const street=params.get("street")?.trim().slice(0,240)||"";
   const city=params.get("city")?.trim().slice(0,120)||"";
   const state=params.get("state")?.trim().slice(0,10)||"";
   const zip=params.get("zip")?.trim().slice(0,20)||"";
   const building=street&&(city||zip)?{address:street,city,state,zip}:undefined;
   const previewId=ctx.type==="internal"?uuid(params.get("previewCompanyId")):ctx.companyId;
   const {data:category,error:categoryError}=await ctx.admin.from("contractor_companies").select("contractor_division").eq("id",previewId).single();
   if(categoryError||!category)throw categoryError??new ContractorAccessError("Contractor division unavailable.",503);
   const requestedDivision=params.get("division");
   if(requestedDivision&&(!validContractorDivision(requestedDivision)||(previewId!=="26bbccfe-91e3-405f-85b8-1ad1f513ae4f"&&requestedDivision!==category.contractor_division)))throw new ContractorAccessError("Booking division unavailable.",403);
   try{return noCache(await getContractorMonthlyAvailability(params.get("month")??"",building,(requestedDivision??category.contractor_division) as ContractorDivision));}
   catch(error){
    if(error instanceof Error&&/Select a valid calendar month|supports this month/.test(error.message))
     throw new ContractorAccessError(error.message,400);
    console.error("Contractor monthly availability unavailable",error);
    if(error instanceof Error&&"status" in error&&(error as {status?:number}).status===403)
     throw new ContractorAccessError("Google Calendar availability needs to be reauthorized by StudioScrubz Operations. Please contact Operations; the calendar cannot confirm slots yet.",503);
    throw new ContractorAccessError("Scheduling availability could not be verified. Please try again.",503);
   }
  }
  if(view==="booking-times"){
   requirePartner(ctx);
   const date=params.get("date");
   if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new ContractorAccessError("Select a valid service date.",400);
   let ownRequestId:string|null=null;
   const editId=params.get("editId");
   if(editId){
    const opportunity=await partnerOpportunity(ctx,uuid(editId));
    if(opportunity.submitted_by===ctx.userId)ownRequestId=opportunity.id;
   }
   const {data:division,error:divisionError}=await ctx.admin.from("contractor_companies").select("contractor_division").eq("id",ctx.companyId).single();
   if(divisionError||!division)throw divisionError??new ContractorAccessError("Contractor division unavailable.",503);
   const {data,error}=await ctx.admin.from("contractor_opportunities").select("id,requested_time")
    .eq("requested_date",date).not("requested_time","is",null).not("status","in","(Declined,Cancelled)");
   if(error)throw error;
   const requestedDivision=params.get("division");
   if(requestedDivision&&(!validContractorDivision(requestedDivision)||(ctx.companyId!=="26bbccfe-91e3-405f-85b8-1ad1f513ae4f"&&requestedDivision!==division.contractor_division)))throw new ContractorAccessError("Booking division unavailable.",403);
   return noCache({division:requestedDivision??division.contractor_division,unavailable:data.filter(row=>row.id!==ownRequestId).map(row=>row.requested_time?.slice(0,5))});
  }
  if(view==="job-options"){
   requirePartner(ctx);
   const {data:company,error}=await ctx.admin.from("contractor_companies").select("name").eq("id",ctx.companyId).single();
   if(error)throw error;
   return noCache(await loadContractorJobOptions(company?.name));
  }
  return noCache(await list(ctx,view==="dashboard",view==="scheduled-jobs"));
 }catch(error){return handleContractorError(error);}
}
export async function POST(request:Request){
 try {
  const ctx=await contractorContext(),input=await body(request),action=required(input.action,"action",50);
  const db=ctx.admin;
  if(action==="createCompany"){
   requireInternal(ctx);
   const name=required(input.name,"company name",200),email=required(input.email,"contact email",320).toLowerCase();
   if(!/^\S+@\S+\.\S+$/.test(email))throw new ContractorAccessError("Valid contact email required.",400);
   const configuredManagerId=process.env.CONTRACTOR_OPERATIONS_MANAGER_ID?.trim();
   const manager=configuredManagerId?await activeOperationsManager(ctx,uuid(configuredManagerId)):null;
   if(configuredManagerId&&!manager)throw new ContractorAccessError("The configured Operations Manager must be an active Manager or Master Admin.",503);
   const contactName=optional(input.contactName,160)??"";
   const paymentTerms=optional(input.paymentTerms,500)??"Net 7";
   if(!["Net 7","Net 15","Net 30","Net 45"].includes(paymentTerms))throw new ContractorAccessError("Choose Net 7, 15, 30 or 45.",400);
   if(paymentTerms!=="Net 7")requireMaster(ctx);
   const {data,error}=await db.from("contractor_companies").insert({
    name,contact_email:email,contact_name:contactName,
    contractor_division:validContractorDivision(input.contractorDivision)?input.contractorDivision:"Residential",
    phone:optional(input.phone,60),business_address:optional(input.address,500),
    territories:Array.isArray(input.territories)?input.territories.filter(x=>typeof x==="string").slice(0,30):[],
    service_types:Array.isArray(input.serviceTypes)?input.serviceTypes.filter(x=>typeof x==="string").slice(0,30):[],
    assigned_manager_id:manager?.id??ctx.userId,payment_terms:paymentTerms,
   }).select("id").single();
   if(error?.code==="P0001")throw new ContractorAccessError(error.message,409);
   if(error||!data)throw error??new Error("Company not saved.");
   await audited(ctx,{companyId:data.id,type:"Company Created"});
   let welcomeEmailSent=false;
   let providerId:string|undefined;
   try {
    const delivery=await sendContractorWelcome({id:data.id,name,contactName,email});
    providerId=delivery.id;
    welcomeEmailSent=true;
   } catch(error) {
    console.error("Contractor welcome email failed",error);
   }
   await audited(ctx,{companyId:data.id,type:welcomeEmailSent?"Welcome Email Sent":"Welcome Email Failed",
    detail:providerId?{providerId}:{}}).catch(error=>console.error("Contractor welcome email audit failed",error));
   return noCache({companyId:data.id,welcomeEmailSent});
  }
  if(action==="updateCompany"){
   const companyId=ctx.type==="internal"?uuid(input.companyId):ctx.companyId;
   const {data:current,error:ce}=await db.from("contractor_companies").select("id,status,payment_terms").eq("id",companyId).single();
   if(ce||!current)throw new ContractorAccessError("Company unavailable.",404);
   const changes:Record<string,unknown>={};
   for(const [key,max] of [["contact_name",160],["phone",60],["business_address",500]] as const)
    if(Object.prototype.hasOwnProperty.call(input,key))changes[key]=optional(input[key],max)??(key==="contact_name"?"":null);
   if(input.contact_email!==undefined){
    const email=required(input.contact_email,"email",320).toLowerCase();
    if(!/^\S+@\S+\.\S+$/.test(email))throw new ContractorAccessError("Valid business email required.",400);
    changes.contact_email=email;
   }
   if(input.name!==undefined){
    const name=required(input.name,"company name",200);
    if(name.length<2)throw new ContractorAccessError("Enter at least two characters for the company name.",400);
    changes.name=name;
   }
   if(input.territories!==undefined){
    if(!Array.isArray(input.territories)||input.territories.length>30||
      !input.territories.every(x=>typeof x==="string"&&x.length<=100))
     throw new ContractorAccessError("Invalid service territory list.",400);
    changes.territories=input.territories;
   }
   if(input.service_types!==undefined){
    if(!Array.isArray(input.service_types)||input.service_types.length>30||
      !input.service_types.every(x=>typeof x==="string"&&x.length<=100))
     throw new ContractorAccessError("Invalid cleaning work types.",400);
    changes.service_types=input.service_types;
   }
   if(ctx.type==="internal"){
    for(const key of ["billing_email","agreements_email","operations_email"] as const){if(input[key]!==undefined){requireMaster(ctx);const email=optional(input[key],320)?.toLowerCase()??null;if(email&&!/^\S+@\S+\.\S+$/.test(email))throw new ContractorAccessError("Invalid "+key,400);changes[key]=email;}}
    if(input.contractor_division!==undefined){
     requireMaster(ctx);
     if(!validContractorDivision(input.contractor_division))throw new ContractorAccessError("Choose Residential or Commercial.",400);
     changes.contractor_division=input.contractor_division;
    }
    if(input.payment_terms!==undefined&&input.payment_terms!==current.payment_terms){
     requireMaster(ctx);
     const terms=required(input.payment_terms,"payment terms",30);
     if(!["Net 7","Net 15","Net 30","Net 45"].includes(terms))throw new ContractorAccessError("Choose Net 7, 15, 30 or 45.",400);
     changes.payment_terms=terms;
    }
    if(input.status!==undefined){
     const status=required(input.status,"status",30);
     if(!["Active","Pending","Suspended","Archived"].includes(status))throw new ContractorAccessError("Invalid company status.",400);
     if(ctx.role!=="Master Admin"&&!(current.status==="Pending"&&status==="Active"))
      throw new ContractorAccessError("Suspension, archiving, and reactivation require Master Admin authorization.");
     changes.status=status;
    }
    for(const key of ["proposed_rates","negotiated_rates"] as const){
     if(input[key]!==undefined){
      const value=input[key];
      if(!value||typeof value!=="object"||Array.isArray(value)||
        JSON.stringify(value).length>8000)
       throw new ContractorAccessError("Rates must be a small structured JSON object.",400);
      changes[key]=value;
     }
    }
    if(input.internal_notes!==undefined)changes.internal_notes=optional(input.internal_notes,10000);
    if(input.assigned_manager_id!==undefined){
     if(input.assigned_manager_id===null||input.assigned_manager_id==="")changes.assigned_manager_id=null;
     else{
      const managerId=uuid(input.assigned_manager_id);
      const {data:manager,error:managerError}=await db.from("user_profiles")
       .select("id").eq("id",managerId).in("role",["Manager","Master Admin"]).eq("is_active",true).maybeSingle();
      if(managerError||!manager)throw new ContractorAccessError("Select an active Operations Manager.",400);
      changes.assigned_manager_id=managerId;
     }
    }
   }
   const {error}=await db.from("contractor_companies").update({...changes,updated_at:new Date().toISOString()}).eq("id",companyId);
   if(error)throw error;
   await audited(ctx,{companyId,type:"Company Updated",detail:{fields:Object.keys(changes)}});
   return noCache({ok:true});
  }
  if(action==="agreementSource"){
   requireInternal(ctx);
   const opportunity=await internalOpportunity(ctx,uuid(input.opportunityId));
   const {data:company,error:companyError}=await db.from("contractor_companies").select("client_id,status").eq("id",opportunity.company_id).single();
   if(companyError)throw companyError;
   if(company.status!=="Active"||!company.client_id||!opportunity.request_property_id)throw new ContractorAccessError("An active contractor and saved property are required.",409);
   const {data:existing,error:agreementError}=await db.from("service_agreements").select("id,status")
    .eq("source_contractor_opportunity_id",opportunity.id).is("archived_at",null).not("status","in","(Cancelled,Archived)").maybeSingle();
   if(agreementError)throw agreementError;
   let agreementId=existing?.id??null;
   if(!agreementId){
    const {data:active,error:activeError}=await db.from("service_agreements").select("id").eq("client_id",company.client_id).eq("property_id",opportunity.request_property_id)
     .ilike("service_name",opportunity.service_type.replace(/[\\%_]/g,"\\$&")).eq("status","Active").is("archived_at",null).neq("frequency","One-Time").limit(2);
    if(activeError)throw activeError;
    if(active&&active.length>1)throw new ContractorAccessError("Multiple active agreements cover this service location. Review Service Agreements before creating another.",409);
    agreementId=active?.[0]?.id??null;
   }
   return noCache({opportunity,clientId:company.client_id,propertyId:opportunity.request_property_id,agreementId});
  }
  if(action==="submitOpportunity"||action==="editOpportunity"||action==="importRoseBooking"||action==="importBravaBooking"||action==="createBravaOpportunity"||action==="importContractorBooking"||action==="createContractorOpportunity"){
   let companyId:string;
   let submitterId:string|null=ctx.userId;
   const manualBrava=action==="createBravaOpportunity";
   const generic=action==="importContractorBooking"||action==="createContractorOpportunity";
   const manualEntry=manualBrava||action==="createContractorOpportunity";
   const brava=action==="importBravaBooking"||manualBrava;
   const importing=brava||generic||action==="importRoseBooking";
   if(importing){
    requireInternal(ctx);
    companyId=uuid(input.companyId);
    const {data:company,error}=await db.from("contractor_companies").select("name,status").eq("id",companyId).maybeSingle();
    if(error)throw error;
    if(!company||(!generic&&bookingClientKind(company.name)!==(brava?"brava":"rose")))
     throw new ContractorAccessError(brava?"Select the BRAVA Home Cleaning record.":"Select the Rose Company record.",409);
    if(company.status!=="Active")
     throw new ContractorAccessError("Activate this contractor company in Contractors before importing a booking.",409);
    submitterId=null;
    if(!brava&&(typeof input.amount!=="string"||!input.amount.trim()))
     throw new ContractorAccessError("Enter the contractor’s proposed price.",400);
   }else{
    requirePartner(ctx);
    companyId=ctx.companyId;
   }
   const editing=action==="editOpportunity"?await partnerOpportunity(ctx,uuid(input.opportunityId)):null;
   if(editing&&editing.submitted_by!==ctx.userId)throw new ContractorAccessError("Only the contractor who submitted this request can edit it.");
   if(editing&&(editing.linked_job_id||editing.internal_confirmed_at||!editableContractorRequestStatuses.includes(editing.status)))
    throw new ContractorAccessError("This request is locked.",409);
   if(editing?.status==="Negotiating"&&editing.final_scope&&editing.agreed_amount!=null)
    throw new ContractorAccessError("Respond to the counteroffer before editing the request.",409);
   if(editing&&input.updatedAt!==editing.updated_at)
    throw new ContractorAccessError("This request changed. Reload it before editing.",409);
   const date=required(input.requestedDate,"service date",10);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new ContractorAccessError("Valid service date required.",400);
   const type=required(input.propertyType,"property type",30);
   if(!["Residential","Commercial"].includes(type))throw new ContractorAccessError("Property type must be Residential or Commercial.",400);
   const propertyName=type==="Residential"?required(input.propertyName,"residential customer or property name",160):optional(input.propertyName,160);
   const serviceType=required(input.serviceType,"service type",160);
   const condition=optional(input.condition,250);
   let scope=input.scope;
   // Read the checklist from the selected company's persisted profile.
   const {data:scopedCompany,error:scopeCompanyError}=await db.from("contractor_companies")
    .select("name,scope_catalog").eq("id",companyId).single();
   if(scopeCompanyError)throw scopeCompanyError;
   const catalog=scopedCompany?.scope_catalog as ContractorScopeCatalog|null;
   const roseChecklist=catalog?.source==="Rose Company Checklist"
    ?contractorServiceScope(catalog,serviceType):null;
   if(catalog?.source==="Rose Company Checklist"&&!roseChecklist&&!manualEntry)
    throw new ContractorAccessError("Select Regular, Deep Cleaning, or Move-In / Move-Out for Rose Company's scope.",400);
   let requestOptions:ContractorRequestOptions|Record<string,never>={};
   if(input.scopeItems!==undefined||input.addons!==undefined){
    const scopeItems=validatedSelections(input.scopeItems,contractorScopeOptions[type as ContractorPropertyType],"scope of work");
    if(!scopeItems.length)throw new ContractorAccessError("Select at least one scope of work option.",400);
    if(!condition||!contractorPropertyConditions.some(option=>option===condition))
     throw new ContractorAccessError("Select a property condition.",400);
    const {services}=await loadContractorJobOptions(scopedCompany?.name);
    const service=services.find(option=>option.division===type&&option.name===serviceType);
    if(!service)throw new ContractorAccessError("Select a service type for this property.",400);
    const addons=validatedSelections(input.addons??[],service.addons,"add-on");
    const details=scopeItems.includes("Other")?required(input.scopeDetails,"other scope details",2000):null;
    requestOptions={scopeItems,scopeDetails:details,addons};
    const areas=scopeItems.filter(item=>item!=="Other");
    scope=[areas.length&&`Scope of work: ${areas.join(", ")}`,details&&`Scope details: ${details}`,
     addons.length&&`Requested add-ons: ${addons.join(", ")}`].filter(Boolean).join("\n");
   }
   if(roseChecklist&&!manualEntry){
    const userNotes=typeof input.scopeDetails==="string"&&input.scopeDetails.trim()
     ?input.scopeDetails.trim().slice(0,2000):"";
    const requestedAddons=Array.isArray(input.addons)&&input.addons.length
     ?input.addons.join(", "):typeof input.addOns==="string"?input.addOns.trim().slice(0,400):"";
    const details=[userNotes&&"Additional scope notes: "+userNotes,
     requestedAddons&&"Requested add-ons (subject to contractor agreement): "+requestedAddons,
     typeof input.frequency==="string"&&input.frequency.trim()&&"Frequency: "+input.frequency.trim().slice(0,80)]
     .filter(Boolean).join("\n");
    scope=roseChecklist+(details?"\n\n"+details:"");
   }
   const storefrontScope=type==="Commercial"?ljStorefrontScope(scopedCompany?.name,serviceType):null;
   if(storefrontScope){
    const notes=typeof input.scopeDetails==="string"?input.scopeDetails.trim().slice(0,2000):"";
    scope=[storefrontScope,notes&&"Additional scope notes: "+notes].filter(Boolean).join("\n\n");
   }
   const defaultStarbucksScope=starbucksScope(scopedCompany?.name,propertyName,serviceType);
   if(defaultStarbucksScope&&type==="Commercial"&&(!manualEntry||typeof scope!=="string"||!scope.trim())){
    const supplied=typeof input.scope==="string"?input.scope.trim():"";
    const details=typeof input.scopeDetails==="string"?input.scopeDetails.trim():"";
    scope=manualEntry?defaultStarbucksScope:[defaultStarbucksScope,supplied&&supplied!==defaultStarbucksScope&&!supplied.startsWith(defaultStarbucksScope)?"Additional scope notes: "+supplied:"",details?"Additional scope notes: "+details:""].filter(Boolean).join("\n\n");
   }
   const hours=money(input.estimatedHours,"estimated person-hours");
   if(hours<=0)throw new ContractorAccessError("Estimated person-hours are required.",400);
   const listedPayout=brava&&type==="Residential"
    ?bravaPayout(serviceType,input.bedrooms,input.bathrooms,optional(input.addOns,500)??"",date)?.total??null:null;
   if(brava&&listedPayout===null&&(typeof input.amount!=="string"||!input.amount.trim()))
    throw new ContractorAccessError("Enter the confirmed BRAVA payout for this booking.",400);
   const proposed=money(listedPayout??input.amount,"proposed payment");
   const address={
    street:required(input.address,"street address",250),
    line2:optional(input.addressLine2,100)??"",
    city:required(input.city,"city",100),
    state:required(input.state,"state",2).toUpperCase(),
    zip:required(input.zip,"ZIP code",10),
   };
   if(!US_STATE_OPTIONS.some(([code])=>code===address.state))
    throw new ContractorAccessError("Select a valid state.",400);
   if(!/^\d{5}(?:-\d{4})?$/.test(address.zip))
    throw new ContractorAccessError("Enter a valid ZIP code.",400);
   const fullAddress=[address.street,address.line2,address.city,`${address.state} ${address.zip}`].filter(Boolean).join(", ");
   const isLJ = type==="Commercial" && scopedCompany?.name?.trim().toLowerCase()==="lj facility services llc";
   const uploadedWorkOrder = action==="createContractorOpportunity" && isLJ
    ? optional(input.workOrderNumber,80)?.toUpperCase() : undefined;
   if (uploadedWorkOrder && !workOrderNumberPattern.test(uploadedWorkOrder))
    throw new ContractorAccessError("Enter a valid LJ work order number.",400);
   const workOrder = uploadedWorkOrder ?? (isLJ && contractorBookingFrequency(input.frequency)==="One-Time"
    ? lululemonWorkOrder({address:address.street,city:address.city,property_name:propertyName},serviceType,date) : null);
   const instructions=optional(input.instructions,5000);

   const startTime=required(input.requestedTime,"start time",5);
   if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime))
    throw new ContractorAccessError("Select a valid start time.",400);
   const {data:submissionCompany,error:divisionLoadError}=await db.from("contractor_companies")
    .select("contractor_division").eq("id",companyId).single();
   if(divisionLoadError||!submissionCompany)throw divisionLoadError??new ContractorAccessError("Contractor division unavailable.",503);
   const division=(companyId==="26bbccfe-91e3-405f-85b8-1ad1f513ae4f"&&validContractorDivision(type)?type:submissionCompany.contractor_division) as ContractorDivision;
   if(!contractorDateAllowed(division,date))throw new ContractorAccessError("Residential bookings are unavailable on this date. Please choose an available date.",400);
   if(type!==division)throw new ContractorAccessError(`This is a ${division.toLowerCase()} contractor account. Choose ${division.toLowerCase()} service.`,400);
   const cleanersRequested=Math.max(1,Math.min(100,Math.trunc(Number(input.cleaners)||1)));
   const estimatedMinutes=Math.max(1,Math.ceil(hours/cleanersRequested*60));
   if(!contractorStartAllowed(division,startTime,estimatedMinutes))
    throw new ContractorAccessError("Residential bookings must start between 8:00 AM and 6:00 PM and finish by 8:00 PM Pacific time.",400);
   const values={
    service_type:serviceType,property_name:propertyName,request_options:{...requestOptions,address,bookingFrequency:contractorBookingFrequency(input.frequency)},
    property_address:fullAddress,property_type:type,
    square_feet:input.squareFeet==null||(typeof input.squareFeet==="string"&&!input.squareFeet.trim())?null:money(input.squareFeet,"square footage"),
    bedrooms:type!=="Residential"||input.bedrooms===null||input.bedrooms===""?null:money(brava&&String(input.bedrooms).trim().toLowerCase()==="studio"?0:input.bedrooms,"bedrooms"),
    bathrooms:type!=="Residential"||input.bathrooms===null||input.bathrooms===""?null:money(input.bathrooms,"bathrooms"),
    scope_of_work:required(scope,"scope of work",10000),
    property_condition:condition,requested_date:date,
    requested_time:startTime,estimated_person_hours:hours,
    cleaner_count:cleanersRequested,
    proposed_amount:proposed,pricing_basis:required(input.pricingBasis??"Flat Price","pricing basis",80),
    special_instructions:[workOrder&&`LJ work order number: ${workOrder}`,instructions].filter(Boolean).join("\n\n")||null,access_arrangements:optional(input.access,2500),
   };
   const confirmedSubmission=!importing&&input.confirmedSubmission===true;
   const summary=confirmedSubmission
    ? {status:"Awaiting Approval",final_scope:values.scope_of_work,agreed_amount:proposed,partner_confirmed_at:new Date().toISOString()}
    : {status:"New Opportunity",final_scope:null,agreed_amount:null,partner_confirmed_at:null};
   if(editing){
    const {data,error}=await db.from("contractor_opportunities").update({...values,
     request_revision:editing.request_revision+1,updated_at:new Date().toISOString(),...summary,internal_confirmed_at:null,
    }).eq("id",editing.id).eq("company_id",companyId).eq("submitted_by",ctx.userId)
     .eq("updated_at",editing.updated_at).in("status",editableContractorRequestStatuses)
     .is("linked_job_id",null).is("internal_confirmed_at",null).select("id,opportunity_number").maybeSingle();
    if(error?.code==="23505"&&error.message.includes("contractor_opportunities_held_start_idx"))
     throw new ContractorAccessError("That start time is already reserved. Choose another time.",409);
    if(error)throw error;
    if(!data)throw new ContractorAccessError("This request changed or was approved. Reload it before editing.",409);
    await audited(ctx,{companyId,opportunityId:data.id,type:"Opportunity Edited"});
    await notify(ctx,"Contractor request updated",`Opportunity ${data.opportunity_number} was updated and needs review.`,companyId,data.id,"internal");
    return noCache({opportunity:data});
   }
   // Require a stable submission key so browser retries cannot create duplicate jobs.
   const externalRef=importing
    ?`${generic?(manualEntry?"contractor-manual":"contractor"):manualBrava?"brava-manual":brava?"brava":"rose"}:${createHash("sha256").update(JSON.stringify([
     values.requested_date,values.requested_time,values.property_address.toLowerCase(),values.property_name?.toLowerCase(),
    ])).digest("hex")}`
    :uuid(input.externalReference);
   const {data,error}=await db.from("contractor_opportunities").insert({...values,
    company_id:companyId,submitted_by:submitterId,external_reference:externalRef,
    ...(confirmedSubmission ? summary : importing&&!manualEntry ? {status:"Awaiting Approval",agreed_amount:proposed,final_scope:values.scope_of_work,
     partner_confirmed_at:new Date().toISOString()} : {}),
   }).select("id,opportunity_number").single();
   if(error){if(error.code==="23505"&&error.message.includes("contractor_opportunities_held_start_idx"))throw new ContractorAccessError("That start time is already reserved. Choose another time.",409);if(error.code==="23505")throw new ContractorAccessError("This external reference was already submitted.",409);throw error;}
   scheduleAttentionPushAfterResponse();
   await audited(ctx,{companyId,opportunityId:data.id,type:generic?(manualEntry?"Contractor Opportunity Created":"Contractor Booking Imported"):manualBrava?"BRAVA Opportunity Created":brava?"BRAVA Booking Imported":importing?"Rose Booking Imported":"Opportunity Submitted",
    ...(importing&&!manualEntry?{detail:{confirmationSource:"Contractor text dispatch",amount:proposed}}:{})});
   await notify(ctx,"New contractor opportunity",companyName=>[
    `Opportunity ${data.opportunity_number} was submitted for review.`,
    `Contractor: ${companyName}`,
    `Service type: ${values.service_type}`,
    ...(values.bedrooms===null?[]:[`Bedrooms: ${values.bedrooms}`]),
    ...(values.bathrooms===null?[]:[`Bathrooms: ${values.bathrooms}`]),
    `Proposed price: ${new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(values.proposed_amount)}`,
   ].join("\n"),companyId,data.id,"internal");
   if(contractorBookingFrequency(input.frequency)==="One-Time"){
    const {data:source,error:sourceError}=await db.from("contractor_opportunities").select("request_property_id").eq("id",data.id).single();
    if(sourceError)throw sourceError;
    const {data:owner,error:ownerError}=await db.from("contractor_companies").select("client_id").eq("id",companyId).single();
    if(ownerError)throw ownerError;
    if(source.request_property_id&&owner.client_id){
     const {data:existing,error:existingError}=await db.from("service_agreements").select("frequency").eq("client_id",owner.client_id)
      .eq("property_id",source.request_property_id).ilike("service_name",serviceType.replace(/[\\%_]/g,"\\$&"))
      .eq("status","Active").is("archived_at",null).neq("frequency","One-Time").limit(1);
     if(existingError)throw existingError;
     if(existing?.length){
      const {error:updateError}=await db.from("contractor_opportunities").update({request_options:{...values.request_options,bookingFrequency:existing[0].frequency},updated_at:new Date().toISOString()}).eq("id",data.id);
      if(updateError)throw updateError;
     }
    }
   }
   return noCache({opportunity:data});
  }
  if(action==="message"||action==="markMessagesRead"){
   const companyId=ctx.type==="partner"?ctx.companyId:uuid(input.companyId);
   const partnerUserId=ctx.type==="partner"?ctx.userId:uuid(input.partnerUserId);
   const thread=await privateThread(ctx,companyId,partnerUserId);
   if(action==="markMessagesRead"){
    const {error}=await db.from("contractor_private_messages").update({read_at:new Date().toISOString()})
     .match(thread).eq("sender_side",ctx.type==="partner"?"StudioScrubz":"Contractor").is("read_at",null);
    if(error)throw error;
    return noCache({ok:true});
   }
   const message=required(input.message,"message",10000);
   return noCache({messageId:await postPrivateMessage(ctx,thread,null,message)});
  }
  if(action==="requestInformation"||action==="markNegotiating"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   if(opp.linked_job_id||["Accepted","Declined","Cancelled","Paid","Disputed"].includes(opp.status))
    throw new ContractorAccessError("Opportunity cannot return to preacceptance workflow.",409);
   const reason=required(input.reason,"message to partner",2000);
   const thread=await privateThread(ctx,opp.company_id,await opportunityPartner(ctx,opp));
   const status=action==="requestInformation"?"Information Requested":"Negotiating";
   const {data:updated,error}=await db.from("contractor_opportunities").update({
    status,updated_at:new Date().toISOString(),
   }).eq("id",opp.id).eq("status",opp.status).eq("updated_at",opp.updated_at).select("id").maybeSingle();
   if(error)throw error;
   if(!updated)throw new ContractorAccessError("Opportunity changed. Reload and try again.",409);
   await postPrivateMessage(ctx,thread,opp.id,reason);
   await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,type:status});
   return noCache({ok:true,status});
  }
  if(action==="decideScopeChange"){
   requirePartner(ctx);
   if(ctx.role!=="Company Admin")throw new ContractorAccessError("Company Admin access is required to decide scope changes.",403);
   const opp=await partnerOpportunity(ctx,uuid(input.opportunityId));
   if(!opp.linked_job_id)throw new ContractorAccessError("This request has no confirmed job.",409);
   const decision=input.decision;
   if(input.confirmed!==true|| (decision!=="Approved"&&decision!=="Declined"))
    throw new ContractorAccessError("Confirm your decision.",400);
   const name=required(input.name,"your full name",200);
   const {data:change,error:lookupError}=await db.from("change_requests").select("public_token,status")
    .eq("id",uuid(input.changeId)).eq("job_id",opp.linked_job_id).maybeSingle();
   if(lookupError)throw lookupError;
   if(!change||change.status!=="Sent")throw new ContractorAccessError("This change is no longer awaiting a decision.",409);
   const session=await createSupabaseServerClient();
   const {error}=await session.rpc("decide_change_request_by_token",{
    p_token:change.public_token,p_client_name:name,p_consent:true,p_decision:decision,
   });
   if(error)throw new ContractorAccessError(error.message,409);
   scheduleAttentionPushAfterResponse();
   return noCache({ok:true});
  }
  if(action==="declineCounteroffer"){
   requirePartner(ctx);
   const opp=await partnerOpportunity(ctx,uuid(input.opportunityId));
   if(opp.status!=="Negotiating"||opp.linked_job_id||!opp.final_scope||opp.agreed_amount==null||input.updatedAt!==opp.updated_at)
    throw new ContractorAccessError("This counteroffer changed. Reload to review the current terms.",409);
   const {data,error}=await db.from("contractor_opportunities").update({status:"Declined",updated_at:new Date().toISOString()})
    .eq("id",opp.id).eq("company_id",ctx.companyId).eq("status","Negotiating").eq("updated_at",opp.updated_at).select("id").maybeSingle();
   if(error)throw error;
   if(!data)throw new ContractorAccessError("This counteroffer changed. Reload and try again.",409);
   await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,type:"Partner Declined Counteroffer"});
   await notify(ctx,"Counteroffer declined",`The contractor declined the counteroffer for ${opp.opportunity_number}.`,opp.company_id,opp.id,"internal");
   return noCache({ok:true});
  }
  if(action==="offer"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   const amount=money(input.amount),scope=required(input.scope,"counteroffer scope",10000);
   const {data:offerId,error}=await db.rpc("record_contractor_offer",{
    p_opportunity_id:opp.id,p_actor:ctx.userId,p_amount:amount,p_scope:scope,
    p_basis:required(input.pricingBasis??opp.pricing_basis,"pricing basis",80),p_message:optional(input.message,5000),
   });
   if(error)throw new ContractorAccessError(error.message,409);
   await notify(ctx,"Contractor counteroffer",`A counteroffer was submitted for opportunity ${opp.opportunity_number}.`,opp.company_id,opp.id,
    "contractor");
   return noCache({offerId});
  }
  if(action==="confirmOffer"||action==="confirmImportedDispatch"){
   const imported=action==="confirmImportedDispatch";
   if(!imported)requirePartner(ctx);
   const id=uuid(input.opportunityId);
   const opp=imported?await internalOpportunity(ctx,id):await partnerOpportunity(ctx,id);
   if(imported&&(opp.submitted_by!==null||!/^(brava|rose|brava-manual|contractor|contractor-manual):[a-f0-9]{64}$/.test(opp.external_reference??"")))
    throw new ContractorAccessError("Only imported text bookings support this confirmation.",409);
   if(opp.linked_job_id||!["New Opportunity","Information Requested","Negotiating","Awaiting Approval"].includes(opp.status))
    throw new ContractorAccessError("Opportunity is already closed.",409);
   const amount=Number(opp.agreed_amount??opp.proposed_amount),scope=opp.final_scope??opp.scope_of_work;
   if(input.confirmed!==true||input.amount!==amount||input.scope!==scope)
    throw new ContractorAccessError("Terms changed. Reload the opportunity and confirm the current scope and compensation.",409);
   if(opp.partner_confirmed_at&&opp.status==="Awaiting Approval")return noCache({ok:true});
   const {data:confirmed,error}=await db.from("contractor_opportunities").update({
    agreed_amount:amount,final_scope:scope,partner_confirmed_at:new Date().toISOString(),
    status:"Awaiting Approval",updated_at:new Date().toISOString(),
   }).eq("id",opp.id).eq("status",opp.status).eq("updated_at",opp.updated_at).select("id").maybeSingle();
   if(error)throw error;
   if(!confirmed)throw new ContractorAccessError("Opportunity changed. Reload and confirm the current terms.",409);
   await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,type:imported?"Staff Recorded Contractor Text Confirmation":"Partner Confirmed Scope and Price",detail:{amount}});
   await notify(ctx,"Contractor acceptance confirmation",`Written scope and compensation confirmation was recorded for ${opp.opportunity_number}.`,opp.company_id,opp.id,"internal");
   return noCache({ok:true});
  }
  if(action==="assess"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   const settingsResult=await db.from("profitability_settings").select("settings").eq("singleton",true).single();
   if(settingsResult.error||!settingsResult.data)throw new ContractorAccessError("Profitability settings are unavailable.",503);
   const settings=validateProfitabilitySettings(settingsResult.data.settings);
   const crew=Number(input.cleaners??opp.cleaner_count),hours=Number(input.hoursPerCleaner??(Number(opp.estimated_person_hours)/crew));
   if(!Number.isInteger(crew)||crew<1||crew>100||!Number.isFinite(hours)||hours<=0||hours>10000)
    throw new ContractorAccessError("Valid crew and hours are required.",400);
   const routeMode=input.travelMode==="Manual"?"Manual":"Unavailable";
   const miles=routeMode==="Manual"?money(input.roundTripMiles,"round-trip miles"):null;
   const minutes=routeMode==="Manual"?money(input.roundTripMinutes,"round-trip minutes"):null;
   const travel:TravelProjection={
    origin:settings.travelOrigin,destination:opp.property_address,
    verification:routeMode,provider:routeMode==="Manual"?"Manual":null,
    roundTripMiles:miles,roundTripMinutes:minutes,
    vehicleCount:Math.max(1,Math.min(20,Math.trunc(Number(input.vehicles)||settings.defaultVehiclesPerJob))),
    travelingEmployeeCount:crew,
    companyRequiredTravelIsCompensable:settings.companyRequiredTravelIsCompensable,
    warning:routeMode==="Unavailable"?"Travel has not been verified.":null,
    calculatedAt:routeMode==="Manual"?new Date().toISOString():null,
   };
   const projection=calculateProfitability({
    settings,travel,price:Number(opp.agreed_amount??opp.proposed_amount),
    cleanerCount:crew,hoursPerCleaner:hours,
    supplies:money(input.supplies??0),equipment:money(input.equipment??0),
    otherDirectExpenses:money(input.otherDirectExpenses??0),
    allocatedOverhead:money(input.overhead??0),paymentProcessingFees:money(input.processingFees??0),
    salesCommissions:money(input.commissions??0),
   });
   const minimum=projection.recommendedMinimumPrice,valid=projection.costComplete&&projection.travelCostsVerified&&minimum!==null;
   const {error}=await db.from("contractor_profitability").upsert({
    opportunity_id:opp.id,request_revision:opp.request_revision,assessed_by:ctx.userId,assessed_amount:projection.price,
    assessed_scope:opp.final_scope??opp.scope_of_work,projection,
    minimum_price:minimum,projected_margin:projection.grossMarginPercent,
    cost_complete:valid,override_approved_by:null,override_reason:null,override_at:null,
    updated_at:new Date().toISOString(),
   },{onConflict:"opportunity_id"});
   if(error)throw error;
   await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,type:"Profitability Reassessed",
    detail:{belowMinimum:minimum!==null&&projection.price<minimum,complete:valid}});
   return noCache({projection});
  }
  if(action==="offerProfitabilityPrice"){
   requireMaster(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   const session=await createSupabaseServerClient();
   const {data:offerId,error}=await session.rpc("offer_contractor_profitability_price" as never,{
    p_opportunity_id:opp.id,p_reason:required(input.reason,"approval reason",2000),
    p_expected_assessed_at:required(input.assessedAt,"assessment version",80),
   } as never);
   if(error)throw new ContractorAccessError(error.message,409);
   await notify(ctx,"Contractor counteroffer",`A counteroffer was submitted for opportunity ${opp.opportunity_number}.`,
    opp.company_id,opp.id,"contractor",`offer:${offerId}`);
   return noCache({offerId});
  }
  if(action==="scheduleRecurringVisits"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   await requirePaymentProtection(ctx,opp.company_id);
    const dates=input.dates;
   const frequency=contractorBookingFrequency(opp.request_options?.bookingFrequency);
   if(frequency==="One-Time"||!Array.isArray(dates)||dates.length<2||dates.length>366||
    dates.some(date=>typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)))
    throw new ContractorAccessError("Select valid recurring visit dates.",400);
   const session=await createSupabaseServerClient();
   const {data:jobId,error}=await session.rpc("schedule_contractor_opportunity_visits" as never,{
    p_opportunity_id:opp.id,p_expected_updated_at:opp.updated_at,p_dates:dates,p_frequency:frequency,
   } as never);
   if(error)throw new ContractorAccessError(error.message,409);
   await notify(ctx,"Recurring contractor visits scheduled",`Visits for ${opp.opportunity_number} have been scheduled.`,opp.company_id,opp.id,"contractor",`recurring:${jobId}`);
   return noCache({jobId});
  }
  if(action==="accept"||action==="decline"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   if(action==="accept"&&opp.linked_job_id)return noCache({jobId:opp.linked_job_id});
    if(action==="accept")await requirePaymentProtection(ctx,opp.company_id);
   if(!["New Opportunity","Information Requested","Negotiating","Awaiting Approval"].includes(opp.status))
    throw new ContractorAccessError("Opportunity has already been decided.",409);
   const reason=optional(input.reason,2000);
   if(action==="decline"){
    if(!reason)throw new ContractorAccessError("Decline reason required.",400);
    const {data:updated,error}=await db.from("contractor_opportunities").update({
     status:"Declined",decision_reason:reason,decided_by:ctx.userId,decided_at:new Date().toISOString(),
    }).eq("id",opp.id).eq("status",opp.status).eq("updated_at",opp.updated_at).select("id").maybeSingle();
    if(error)throw error;
    if(!updated)throw new ContractorAccessError("Opportunity changed. Reload and try again.",409);
    await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,type:"Opportunity Declined",detail:{reason}});
    await notify(ctx,"Opportunity declined",`StudioScrubz declined opportunity ${opp.opportunity_number}.`,opp.company_id,opp.id,"contractor");
    return noCache({ok:true});
   }
   if(opp.status!=="Awaiting Approval"||!opp.partner_confirmed_at||!opp.final_scope||opp.agreed_amount==null)
    throw new ContractorAccessError("Contractor must confirm final scope and compensation in writing.",409);
   // The database locks the opportunity and rechecks the approved terms before
   // creating the Job and recording acceptance in the same transaction.
   const session=await createSupabaseServerClient();
   const {data:jobId,error:je}=await session.rpc("convert_contractor_opportunity_to_job" as never,
    {p_opportunity_id:opp.id,p_decision_reason:reason,p_expected_updated_at:opp.updated_at} as never);
   if(je)throw new ContractorAccessError(je.message,409);
   await notify(ctx,"Subcontracted job accepted",`Opportunity ${opp.opportunity_number} was accepted.`,opp.company_id,opp.id,"contractor",`accepted:${jobId}`);
   return noCache({jobId});
  }
  if(action==="retryJobConversion"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   if(opp.status!=="Accepted"&&opp.status!=="Crew Assignment")throw new ContractorAccessError("Opportunity not ready for conversion.",409);
   const session=await createSupabaseServerClient();
   const {data,error}=await session.rpc("convert_contractor_opportunity_to_job" as never,{p_opportunity_id:opp.id} as never);
   if(error)throw error;
   return noCache({jobId:data});
  }
  if(action==="approveQuality"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   if(!opp.linked_job_id)throw new ContractorAccessError("This opportunity has no linked operational Job.",409);
   const {data:job,error:je}=await db.from("jobs").select("id,status,completed_at").eq("id",opp.linked_job_id).single();
   if(je||!job||job.status!=="Completed"||!job.completed_at)
    throw new ContractorAccessError("Complete the existing Job workflow before quality approval.",409);
   if(opp.quality_approved_at)return noCache({ok:true,alreadyApproved:true});
   const {data,error}=await db.from("contractor_opportunities").update({
    quality_approved_at:new Date().toISOString(),quality_approved_by:ctx.userId,
    status:"Completed",updated_at:new Date().toISOString(),
   }).eq("id",opp.id).is("quality_approved_at",null).select("id").maybeSingle();
   if(error)throw error;
   if(!data)return noCache({ok:true,alreadyApproved:true});
   await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,type:"Quality Review Approved",
    detail:{jobId:job.id}});
   await notify(ctx,qualityReviewCompletedSubject,`Job ${opp.opportunity_number} passed StudioScrubz quality review.`,
    opp.company_id,opp.id,"contractor");
   return noCache({ok:true});
  }
  if(action==="invoiceJob"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   if(!opp.linked_job_id||!opp.quality_approved_at)
    throw new ContractorAccessError("Quality-approved completed contractor Job is required for invoicing.",409);
   const {data:job,error:je}=await db.from("jobs").select("id,status").eq("id",opp.linked_job_id).single();
   if(je||job?.status!=="Completed")throw new ContractorAccessError("Job must be completed before invoicing.",409);
   // Reuse the existing authenticated, duplicate-aware invoicing RPC; do not
   // insert a separate invoice or bypass its financial authorization checks.
   const session=await createSupabaseServerClient();
   const {data:result,error}=await session.rpc("create_completed_job_invoice",{p_job_id:job.id});
   if(error)throw new ContractorAccessError("Existing invoice workflow rejected the request: "+error.message,409);
   await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,type:"Existing Job Invoice Reconciled",
    detail:{jobId:job.id,created:result?.created===true,invoiceId:result?.invoice_id}});
   return noCache({invoice:result});
  }
  if(action==="cancelOpportunity"&&ctx.type==="partner"){
   const opp=await partnerOpportunity(ctx,uuid(input.opportunityId));
   if(opp.submitted_by!==ctx.userId)throw new ContractorAccessError("Only the contractor who submitted this request can delete it.");
   if(opp.status==="Cancelled"&&!opp.linked_job_id)return noCache({ok:true});
   if(opp.linked_job_id||opp.internal_confirmed_at||!editableContractorRequestStatuses.includes(opp.status))
    throw new ContractorAccessError("This request is locked and cannot be deleted.",409);
   if(input.updatedAt!==opp.updated_at)
    throw new ContractorAccessError("This request changed. Reload it before deleting.",409);
   const now=new Date().toISOString();
   const {data,error}=await db.from("contractor_opportunities")
    .update({status:"Cancelled",cancelled_at:now,updated_at:now})
    .eq("id",opp.id).eq("company_id",ctx.companyId).eq("submitted_by",ctx.userId)
    .eq("updated_at",opp.updated_at).in("status",editableContractorRequestStatuses)
    .is("linked_job_id",null).is("internal_confirmed_at",null).select("id").maybeSingle();
   if(error)throw error;
   if(!data)throw new ContractorAccessError("This request changed or was approved. Reload it before deleting.",409);
   await audited(ctx,{companyId:ctx.companyId,opportunityId:opp.id,type:"Opportunity Withdrawn"});
   await notify(ctx,"Contractor request withdrawn",`Opportunity ${opp.opportunity_number} was withdrawn and no longer needs review.`,ctx.companyId,opp.id,"internal");
   return noCache({ok:true});
  }
  if(action==="cancelOpportunity"||action==="disputeOpportunity"||action==="requestReschedule"){
   const opp=ctx.type==="internal"?await internalOpportunity(ctx,uuid(input.opportunityId)):
    await partnerOpportunity(ctx,uuid(input.opportunityId));
   if(opp.status==="Cancelled"&&!opp.linked_job_id)
    throw new ContractorAccessError("This request is closed.",409);
   const reason=required(input.reason,"reason",2000);
   if(reason.length<8)throw new ContractorAccessError("Provide a meaningful reason.",400);
   if(action==="cancelOpportunity"&&opp.linked_job_id)
    throw new ContractorAccessError("Accepted Jobs must be cancelled through the protected StudioScrubz Job workflow.",409);
   if(action==="cancelOpportunity"&&["Declined","Paid","Cancelled"].includes(opp.status))
    throw new ContractorAccessError("This opportunity can no longer be cancelled.",409);
   const thread=await privateThread(ctx,opp.company_id,ctx.type==="partner"?ctx.userId:await opportunityPartner(ctx,opp));
   const nextStatus=action==="cancelOpportunity"?"Cancelled":action==="disputeOpportunity"?"Disputed":null;
   if(nextStatus){
    const {data:updated,error}=await db.from("contractor_opportunities").update({
     status:nextStatus,updated_at:new Date().toISOString(),
     ...(nextStatus==="Cancelled"?{cancelled_at:new Date().toISOString()}:{}),
    }).eq("id",opp.id).eq("status",opp.status).eq("updated_at",opp.updated_at).select("id").maybeSingle();
    if(error)throw error;
    if(!updated)throw new ContractorAccessError("Opportunity changed. Reload and try again.",409);
   }
   await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,
    type:action==="cancelOpportunity"?"Opportunity Cancelled":action==="disputeOpportunity"?"Job Disputed":"Reschedule Requested",
    detail:{requestedBy:ctx.type}});
   await postPrivateMessage(ctx,thread,opp.id,reason);
   return noCache({ok:true});
  }
  if(action==="sendPaymentReminder"){
   requireInternal(ctx);
   const opp=await internalOpportunity(ctx,uuid(input.opportunityId));
   if(!opp.linked_job_id)throw new ContractorAccessError("This opportunity is not linked to a Job.",409);
   const invoiceId=uuid(input.invoiceId);
   const {data:invoice,error:ie}=await db.from("invoices")
    .select("id,invoice_number,total,amount_paid,due_date,status")
    .eq("id",invoiceId).eq("job_id",opp.linked_job_id)
    .is("archived_at",null).neq("status","Cancelled").maybeSingle();
   if(ie||!invoice)throw new ContractorAccessError("Invoice is not linked to this contractor Job.",404);
   const outstanding=Math.max(0,Number(invoice.total)-Number(invoice.amount_paid));
   if(outstanding<=0)throw new ContractorAccessError("There is no outstanding invoice balance.",409);
   const {data:company,error:ce}=await db.from("contractor_companies")
    .select("contact_email,name").eq("id",opp.company_id).single();
   if(ce||!company?.contact_email)throw new ContractorAccessError("Contractor email is unavailable.",409);
   const invoicePdf=await contractorInvoiceAttachment(db,invoice.id);
   if(!invoicePdf)throw new ContractorAccessError("Contractor invoice PDF unavailable.",409);
   const message=`Payment follow-up for invoice ${invoice.invoice_number}. Outstanding balance: ${outstanding.toFixed(2)}. Due date: ${invoice.due_date??"not specified"}. Please contact StudioScrubz Operations with payment questions.`;
   let sender;
   try{sender=await resolvePersonalEmailSenderById(ctx.userId,db);}
   catch(error){if(error instanceof PersonalEmailSetupError)throw new ContractorAccessError(error.message,error.status);throw error;}
   let sent;
   try{
    sent=await sendResendEmail({recipientEmail:invoicePdf.recipient,invoiceDelivery:true,attachments:[invoicePdf.attachment],
      subject:`StudioScrubz payment follow-up | ${invoice.invoice_number}`,
      text:message,html:`<p>${message}</p>`,
      idempotencyKey:`contractor-invoice-reminder:${invoice.id}:${crypto.randomUUID()}`,
      ...sender});
   }catch(error){
    await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,
      type:"Contractor Payment Reminder Failed",detail:{invoiceId:invoice.id}});
    throw new ContractorAccessError("Email provider did not confirm reminder delivery.",503);
   }
   await audited(ctx,{companyId:opp.company_id,opportunityId:opp.id,
    type:"Contractor Payment Reminder Sent",
    detail:{invoiceId:invoice.id,providerMessageId:sent.id,outstanding}});
   return noCache({ok:true,providerMessageId:sent.id});
  }
  if(action==="setMemberAccess"){
   requireInternal(ctx);
   const memberId=uuid(input.memberId);
   if(typeof input.isActive!=="boolean")throw new ContractorAccessError("Active status must be specified.",400);
   const {data:member,error:me}=await db.from("contractor_members").select("id,company_id,user_id,member_role,is_active")
    .eq("id",memberId).maybeSingle();
   if(me||!member)throw new ContractorAccessError("Contractor member not found.",404);
   if(member.is_active===input.isActive)return noCache({ok:true,unchanged:true});
   if(input.isActive===false&&member.member_role==="Company Admin"){
    const {count,error:ce}=await db.from("contractor_members").select("id",{count:"exact",head:true})
      .eq("company_id",member.company_id).eq("member_role","Company Admin").eq("is_active",true);
    if(ce)throw ce;
    if((count??0)<=1)throw new ContractorAccessError("Assign another company administrator before deactivating the last one.",409);
   }
   const {error}=await db.from("contractor_members").update({is_active:input.isActive}).eq("id",member.id);
   if(error)throw error;
   await audited(ctx,{companyId:member.company_id,type:input.isActive?"Member Access Restored":"Member Access Deactivated",
     detail:{memberId:member.id}});
   return noCache({ok:true});
  }
  if(action==="logContactAttempt"||action==="createFollowup"){
   requireInternal(ctx);
   const companyId=uuid(input.companyId),oppId=input.opportunityId?uuid(input.opportunityId):null;
   const {data:company,error:ce}=await db.from("contractor_companies").select("id").eq("id",companyId).maybeSingle();
   if(ce||!company)throw new ContractorAccessError("Company not found.",404);
   if(oppId){
    const {data:op,error:oe}=await db.from("contractor_opportunities").select("id")
     .eq("id",oppId).eq("company_id",companyId).maybeSingle();
    if(oe||!op)throw new ContractorAccessError("Opportunity does not belong to this company.",404);
   }
   if(action==="logContactAttempt"){
    const method=required(input.method,"contact method",30);
    if(!["Phone","Email","SMS","Other"].includes(method))throw new ContractorAccessError("Invalid contact method.",400);
    const outcome=required(input.outcome,"contact outcome",200);
    const {data,error}=await db.from("contractor_contact_attempts").insert({
     company_id:companyId,opportunity_id:oppId,actor_id:ctx.userId,method,outcome,
     notes:optional(input.notes,3000),
    }).select("id").single();
    if(error)throw error;
    await audited(ctx,{companyId,opportunityId:oppId??undefined,type:"Contact Attempt Logged",
      detail:{attemptId:data.id,method}});
    return noCache({attemptId:data.id});
   }
   const note=required(input.note,"follow-up note",1000),due=required(input.dueAt,"follow-up date",40);
   if(!Number.isFinite(Date.parse(due)))throw new ContractorAccessError("Invalid follow-up date.",400);
   const managerId=input.managerId?uuid(input.managerId):ctx.userId;
   const {data:manager,error:managerError}=await db.from("user_profiles").select("id")
    .eq("id",managerId).in("role",["Manager","Master Admin"]).eq("is_active",true).maybeSingle();
   if(managerError||!manager)throw new ContractorAccessError("Select an active Operations Manager.",400);
   const {data,error}=await db.from("contractor_followups").insert({
    company_id:companyId,opportunity_id:oppId,created_by:ctx.userId,
    assigned_manager_id:managerId,note,due_at:new Date(due).toISOString(),
   }).select("id").single();
   if(error)throw error;
   await audited(ctx,{companyId,opportunityId:oppId??undefined,type:"Follow-up Scheduled",
    detail:{followupId:data.id,dueAt:due}});
   return noCache({followupId:data.id});
  }
  if(action==="resolveFollowup"){
   requireInternal(ctx);
   const id=uuid(input.followupId);
   const {data:followup,error:fe}=await db.from("contractor_followups")
    .select("id,company_id,opportunity_id,status").eq("id",id).maybeSingle();
   if(fe||!followup)throw new ContractorAccessError("Follow-up not found.",404);
   if(followup.status!=="Pending")return noCache({ok:true,unchanged:true});
   const {error}=await db.from("contractor_followups").update({
    status:"Completed",completed_at:new Date().toISOString(),
   }).eq("id",id).eq("status","Pending");
   if(error)throw error;
   await audited(ctx,{companyId:followup.company_id,opportunityId:followup.opportunity_id??undefined,
    type:"Follow-up Completed",detail:{followupId:id}});
   return noCache({ok:true});
  }
  throw new ContractorAccessError("Unknown contractor action.",400);
 } catch(error){return handleContractorError(error);}
}

async function contractorAppointmentDetails(
 db:ContractorContext["admin"],companyId:string,opportunityId:string,clientId:string|null,
){
 const {data:opp,error}=await db.from("contractor_opportunities")
  .select("opportunity_number,property_name,property_address,service_type,requested_date,requested_time,linked_job_id")
  .eq("id",opportunityId).eq("company_id",companyId).maybeSingle();
 if(error)throw error;
 if(!opp)return [];

 const {data:job,error:jobError}=opp.linked_job_id&&clientId
  ?await db.from("jobs")
   .select("job_number,property_name,service_name,scheduled_date,start_time,property:properties!jobs_property_id_fkey(client_id,address,address_line_2,city,state,zip)")
   .eq("id",opp.linked_job_id).eq("client_id",clientId).maybeSingle()
  :{data:null,error:null};
 if(jobError)throw jobError;

 const linkedProperty=Array.isArray(job?.property)?job.property[0]:job?.property;
 const property=linkedProperty&&linkedProperty.client_id===clientId?linkedProperty:null;
 const address=property?[property.address,property.address_line_2,property.city,
  [property.state,property.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "):null;
 const date=job?job.scheduled_date:opp.requested_date;
 const time=job?job.start_time:opp.requested_time;
 const dateValue=date?new Date(`${date}T12:00:00Z`):null;
 const timeValue=time?new Date(`2000-01-01T${time}Z`):null;
 const dateText=dateValue&&Number.isFinite(dateValue.getTime())
  ?new Intl.DateTimeFormat("en-US",{dateStyle:"full",timeZone:"UTC"}).format(dateValue):null;
 const timeText=timeValue&&Number.isFinite(timeValue.getTime())
  ?`${new Intl.DateTimeFormat("en-US",{hour:"numeric",minute:"2-digit",timeZone:"UTC"}).format(timeValue)} Pacific time`:null;
 const fields=[
  ["Opportunity",opp.opportunity_number],
  ["",job?.job_number],
  ["Customer / property",job?.property_name||opp.property_name],
  ["Service",job?.service_name||opp.service_type],
  [job?"Appointment date":"Requested date",dateText],
  [job?"Appointment time":"Requested time",timeText],
  ["Service address",address||opp.property_address],
 ];
 return fields.flatMap(([label,value])=>value?[label?`${label}: ${value}`:value]:[]);
}

const qualityReviewCompletedSubject = "Job quality review completed";

async function notify(ctx:ContractorContext,subject:string,message:string|((companyName:string)=>string),companyId:string,opportunityId:string|undefined,to:"internal"|"contractor",eventKey:string=crypto.randomUUID()){
 try{
  const db=ctx.admin;
  const {data:company}=await db.from("contractor_companies").select("name,contact_email,operations_email,assigned_manager_id,client_id").eq("id",companyId).single();
  if(!company)return;
  if (to === "contractor" && subject === qualityReviewCompletedSubject &&
      (isLjContractor(company.name, company.contact_email ?? null) ||
       isLjContractor(company.name, company.operations_email ?? null))) {
   return;
  }
  let recipient=(company.operations_email||company.contact_email) as string;
  if(to==="internal"){
   const {data:manager}=company.assigned_manager_id?await db.from("user_profiles").select("email").eq("id",company.assigned_manager_id).maybeSingle():{data:null};
   if(manager?.email)recipient=manager.email;
   else{
    const {data:master}=await db.from("user_profiles").select("email").eq("role","Master Admin").eq("is_active",true).limit(1).maybeSingle();
    if(!master?.email)return;
    recipient=master.email;
   }
  }
  const messageText=typeof message==="function"?message(company.name):message;
  const details=to==="contractor"&&opportunityId
   ?await contractorAppointmentDetails(db,companyId,opportunityId,company.client_id):[];
  const instruction=to==="contractor"
   ?"View the appointment in your StudioScrubz Contractor Portal: https://partners.studioscrubz.com"
   :"Sign in to your authorized StudioScrubz dashboard for details.";
  const body=[messageText,details.join("\n")].filter(Boolean).join("\n\n");
  const safeMessage=escapeEmailHtml(body).replaceAll("\n","<br/>");
  const response=await sendResendEmail({recipientEmail:recipient,subject:`StudioScrubz | ${subject}`,
   text:`${body}\n\n${instruction}`,html:`<p>${safeMessage}</p><p>${escapeEmailHtml(instruction)}</p>`,
   idempotencyKey:`contractor-event:${eventKey}`,replyTo:null,contractorOperationsDelivery:to==="contractor"});
  await audited(ctx,{companyId,opportunityId,type:"Email Notification Sent",
   detail:{recipient,providerId:response.id,subject}});
 }catch(error){
  console.error("Contractor notification delivery failed",error);
  try{await audited(ctx,{companyId,opportunityId,type:"Email Notification Failed",detail:{subject}});}catch{}
 }
}
