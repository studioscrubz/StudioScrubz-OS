"use client";
import {ContractorInsurance} from "./ContractorInsurance";
import {PaymentProtection} from "@/components/contractors/PaymentProtection";
import {ContractorRecurringSchedule} from "./ContractorRecurringSchedule";
import {contractorBookingFrequency} from "@/lib/contractors/bookingFrequency";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {getProperties} from "@/lib/services/properties";
import type {PropertyWithClient} from "@/types/property";
import {bookingClientKind,bravaPayout} from "@/lib/contractors/bravaPayout";
import {bravaScopeHeading} from "@/lib/contractors/bravaScope";
import {LjWorkOrderFields} from "@/components/jobs/LjWorkOrderFields";
import type {LjWorkOrder} from "@/lib/jobs/ljWorkOrder";
import {bravaDispatchTemplate,cleanFreaksDispatchTemplate,parseRoseBooking} from "@/lib/contractors/roseBooking";
import { LJ_STOREFRONT_SERVICE, LJ_STOREFRONT_SCOPE, ljStorefrontScope } from "@/lib/contractors/ljStorefront";
import {contractorServiceScope,starbucksScope,isStarbucksLocation,type ContractorScopeCatalog} from "@/lib/contractors/scopeCatalog";
import { notifyAttentionRefresh } from "@/lib/attentionEvents";
import {useOperationalRealtime} from "@/components/realtime/OperationalRealtimeProvider";
import type {ContractorScheduledJob} from "@/lib/contractors/scheduledJobs";
import {useRouter} from "next/navigation";
import dynamic from "next/dynamic";
import {useAuth} from "@/components/auth/AuthProvider";
import {normalizeSmsPhoneNumber,buildDeviceSmsUrl,openDeviceSmsApp} from "@/lib/deviceSms";
import {hasPermission} from "@/lib/auth/permissions";
import {ContractorJobAssignment} from "@/components/contractors/ContractorJobAssignment";
type Company={contractor_division:"Residential"|"Commercial";id:string;minimum_crew_size?:number;contractor_code:string;name:string;contact_email:string;billing_email?:string|null;agreements_email?:string|null;operations_email?:string|null;contact_name:string;phone:string|null;status:string;payment_terms:string|null;internal_notes:string|null;territories:string[];service_types:string[];scope_catalog?:ContractorScopeCatalog|null;proposed_rates:Record<string,unknown>;negotiated_rates:Record<string,unknown>;assigned_manager_id:string|null};
type DirectoryEntry={clientId:string;companyId:string;name:string;contactName:string;email:string|null;phone:string|null;portalStatus:string};
type Opportunity={id:string;created_at:string;request_property_id?:string|null;request_options?:{address?:{street:string;line2:string;city:string;state:string;zip:string};bookingFrequency?:string};bedrooms?:number|null;bathrooms?:number|null;submitted_by?:string|null;external_reference?:string|null;opportunity_number:string;company_id:string;manager_id?:string|null;service_type:string;property_address:string;property_name:string|null;property_condition:string|null;scope_of_work:string;special_instructions?:string|null;requested_date:string;proposed_amount:number;agreed_amount:number|null;final_scope:string|null;status:string;partner_confirmed_at:string|null;linked_job_id:string|null;quality_approved_at?:string|null};
type Offer={id:string;opportunity_id:string;offered_by_side:string;amount:number;scope_text:string;created_at:string};
type Message={id:string;company_id:string;partner_user_id:string;read_at:string|null;opportunity_id:string|null;sender_side:string;body:string;created_at:string};
type Assessment={opportunity_id:string;updated_at:string;minimum_price:number|null;projected_margin:number|null;cost_complete:boolean;override_approved_by:string|null;override_reason:string|null;projection:Record<string,unknown>};
type Invite={id:string;company_id:string;invited_email:string;status:string;delivery_status:string;expires_at:string;member_role:string};
type ContractorMember={id:string;company_id:string;user_id:string;email:string;member_role:string;is_active:boolean;joined_at:string};
type Job={id:string;status:string;completed_at?:string|null;scheduled_date:string|null;start_time:string|null;estimated_duration:number|null;assigned_crew_id:string|null};
type Invoice={id:string;job_id:string;invoice_number:string;status:string;total:number;amount_paid:number;due_date:string|null};
type Document={id:string;company_id:string;opportunity_id:string|null;file_name:string;category:string};
type ContactAttempt={id:string;company_id:string;opportunity_id:string|null;method:string;outcome:string;notes:string|null;attempted_at:string};
type Followup={id:string;company_id:string;opportunity_id:string|null;assigned_manager_id:string;note:string;due_at:string;status:string;created_at:string};
const pacificMonth=(date:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit"}).format(date);
const noScheduledJobs: ContractorScheduledJob[]=[];
const openProjectionStatuses = new Set([
 "New Opportunity", "Information Requested", "Negotiating", "Awaiting Approval",
 "Accepted", "Crew Assignment", "Scheduled", "In Progress",
]);

type Data={role:string;viewerId:string;managers:Array<{id:string;display_name:string|null;email:string|null;role:string}>;companies:Company[];directory:DirectoryEntry[];completedJobCounts?:Record<string,number>;upcomingJobs?:ContractorScheduledJob[];invoiceTotals?:Record<string,{total:number;balanceDue:number}>;opportunities:Opportunity[];offers:Offer[];messages:Message[];assessments:Assessment[];invitations:Invite[];members:ContractorMember[];jobs:Job[];invoices:Invoice[];documents:Document[];attempts:ContactAttempt[];followups:Followup[]};
export type ContractorView="dashboard"|"companies"|"opportunities"|"jobs"|"messages";
const currency=(n:number|null|undefined)=>n==null?"Unavailable":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(n));
const input="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-sm text-neutral-900";
const button="rounded-lg bg-[#143d1a] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50";
const secondary="rounded-lg border border-[#143d1a]/30 bg-white px-3 py-2 text-sm font-semibold text-[#143d1a]";
const ContractorCalendar=dynamic(()=>import("@/components/jobs/SchedulePage").then(module=>module.SchedulePage),{loading:()=> <p role="status">Loading contractor calendar…</p>});
const titles:Record<ContractorView,string>={dashboard:"Contractor Dashboard",companies:"Contractor Directory",opportunities:"Job Opportunities",jobs:"Scheduled Jobs",messages:"Contractor Communications"};
function matchesOpportunityView(opportunity:Opportunity,view:ContractorView){
 const accepted=Boolean(opportunity.linked_job_id)||["Accepted","Crew Assignment"].includes(opportunity.status);
 return view==="jobs"?accepted:view==="opportunities"?!accepted && opportunity.status!=="Cancelled":true;
}
export function ContractorManagement({view}: {view:ContractorView}){
 const router=useRouter();
 const [currentMonth,setCurrentMonth]=useState(()=>pacificMonth(new Date()));
 useEffect(()=>{if(view!=="dashboard")return;const sync=()=>setCurrentMonth(pacificMonth(new Date()));sync();const timer=window.setInterval(sync,30000);window.addEventListener("focus",sync);return()=>{window.clearInterval(timer);window.removeEventListener("focus",sync);};},[view]);
 const {profile}=useAuth();
 const canManagePortalAccess=hasPermission(profile,"contractors.manage");
 const portalAccessRef=useCallback((section:HTMLDivElement|null)=>{
  if(section&&window.location.hash==="#manage-portal-access")section.scrollIntoView();
 },[]);
 const [data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [submissionClientId,setSubmissionClientId]=useState("");
 const [submissionPropertyType,setSubmissionPropertyType]=useState("Residential");
 const [roseText,setRoseText]=useState("");
 const [manualBrava,setManualBrava]=useState(false);
 const [uploadLjWorkOrder,setUploadLjWorkOrder]=useState(false);
 const [reviewedWorkOrder,setReviewedWorkOrder]=useState<LjWorkOrder|null>(null);
 const [savedProperties,setSavedProperties]=useState<PropertyWithClient[]>([]);
 const [savedBuilding,setSavedBuilding]=useState("");
 const [selectedScopePropertyId,setSelectedScopePropertyId]=useState("");
 const [locationScopes,setLocationScopes]=useState<Array<{name:string;scope:string}>>([]);
 const [scopeLoading,setScopeLoading]=useState(false);
 const [rosePreview,setRosePreview]=useState<ReturnType<typeof parseRoseBooking>|null>(null);
 const [notice,setNotice]=useState(""),[error,setError]=useState("");
 const submissionDialog=useRef<HTMLDialogElement>(null);
 const openedReviewLink=useRef<string|null>(null);
 const [companyId,setCompanyId]=useState(""),[opportunityId,setOpportunityId]=useState("");
 const [managedCompanyId,setManagedCompanyId]=useState("");
 const [companyName,setCompanyName]=useState(""),[companyEmail,setCompanyEmail]=useState(""),[companyContact,setCompanyContact]=useState("");
 const [newCompanyDivision,setNewCompanyDivision]=useState<"Residential"|"Commercial">("Residential");
 const [companyEdit,setCompanyEdit]=useState<Record<string,string>>({});
 const [preparedText,setPreparedText]=useState<{companyId:string;email:string;phone:string;body:string;url:string}|null>(null);
 const [inviteEmailInput,setInviteEmail]=useState<string|null>(null),[invitePhone,setInvitePhone]=useState<string|null>(null);
 useEffect(()=>{
  setCompanyEdit({});
  if(managedCompanyId)document.getElementById("contractor-manage-details")?.scrollIntoView({block:"start"});
 },[managedCompanyId]);
 useEffect(()=>{setInviteEmail(null);setInvitePhone(null);setPreparedText(null);},[companyId]);
 const [offeredAmount,setOfferedAmount]=useState(""),[offerScope,setOfferScope]=useState(""),[message,setMessage]=useState("");
 const [messagePartnerId,setMessagePartnerId]=useState("");
 const [reviewReason,setReviewReason]=useState(""),[cleaners,setCleaners]=useState(2),[hours,setHours]=useState(4);
 const [roundTripMiles,setRoundTripMiles]=useState(""),[roundTripMinutes,setRoundTripMinutes]=useState("");
 const [supplies,setSupplies]=useState("0"),[equipment,setEquipment]=useState("0"),[overhead,setOverhead]=useState("0");
 const [contactMethod,setContactMethod]=useState("Phone"),[contactOutcome,setContactOutcome]=useState(""),[contactNotes,setContactNotes]=useState("");
 const [followupNote,setFollowupNote]=useState(""),[followupDue,setFollowupDue]=useState("");
 const refreshSequence=useRef(0);
 const refresh=useCallback(async()=>{
  const sequence=++refreshSequence.current;
  const response=await fetch(view==="dashboard"?"/api/contractors?view=dashboard-core":view==="jobs"?"/api/contractors?view=scheduled-jobs":"/api/contractors",{cache:"no-store"});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error??"Contractor data unavailable");
  if(sequence!==refreshSequence.current)return;
  setData(result);
  if(view==="dashboard"){
   // Summary aggregates arrive after the actionable dashboard content.
   void fetch("/api/contractors?view=dashboard-summary",{cache:"no-store"})
    .then(async response=>{
      const summary=await response.json();
      if(!response.ok)throw new Error(summary.error??"Contractor dashboard totals unavailable");
      if(sequence===refreshSequence.current)
       setData(current=>current?{...current,...summary}:current);
    }).catch(error=>{if(sequence===refreshSequence.current)
      console.error("Contractor dashboard summary load failed",error);});
  }
  const requestedId=view==="opportunities"||view==="jobs"?new URLSearchParams(window.location.search).get("opportunityId"):null;
  const visible=(result.opportunities as Opportunity[]).filter(opportunity=>matchesOpportunityView(opportunity,view));
  const requested=visible.find(opportunity=>opportunity.id===requestedId);
  setCompanyId(current=>current||requested?.company_id||result.companies?.[0]?.id||"");
  const reviewLink=requested?`${view}:${requested.id}`:null;
  const openLinkedReview=Boolean(reviewLink&&reviewLink!==openedReviewLink.current);
  openedReviewLink.current=reviewLink;
  setOpportunityId(current=>openLinkedReview&&requested?requested.id:visible.some(opportunity=>opportunity.id===current)?current:"");
 },[view]);
 useOperationalRealtime(view==="dashboard"||view==="jobs"?["jobs","invoices","invoice_job_lines"]:[],refresh);
 useEffect(()=>{let alive=true;void refresh().catch(e=>{if(alive)setError(String(e.message));}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false};},[refresh]);
 const run=async(action:string,payload:Record<string,unknown>={})=>{
  setBusy(true);setError("");setNotice("");
  try{
   const response=await fetch("/api/contractors",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({action,...payload})});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error??"Request failed");
   if(["accept","scheduleRecurringVisits","decline","cancelOpportunity","requestInformation","markNegotiating","offer","offerProfitabilityPrice"].includes(action))notifyAttentionRefresh();
   if((action==="accept"||action==="scheduleRecurringVisits")&&result.jobId&&typeof payload.opportunityId==="string"){
    setOpportunityId("");
    router.push("/contractors/jobs");
    return result;
   }
   if(action==="createCompany"){
    if(result.welcomeEmailSent)setNotice("Company created and welcome email sent. You can send the portal invitation separately.");
    else setError("Company created, but the welcome email could not be sent.");
   }else if(action==="approveQuality")setNotice("Completed work approved.");
   else if(action==="invoiceJob")setNotice(result.invoice?.skipped?"This job is billed through its service agreement.":"Job invoice saved.");
   else setNotice((["importRoseBooking","importBravaBooking","importContractorBooking","createContractorOpportunity"].includes(action))?"Booking added to Job Opportunities.":`${action} completed.`);
   await refresh();
   return result;
  }catch(e){setError(e instanceof Error?e.message:"Request failed");return null;}
  finally{setBusy(false);}
 };
 const invite=async(action:string,payload:Record<string,unknown>,smsPhone?:string)=>{
  setBusy(true);setError("");setNotice("");setPreparedText(null);
  try{
   const response=await fetch("/api/contractors/invitations",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({action,...payload})});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error??"Invitation failed");
   if(smsPhone){
    if(typeof result.activationUrl!=="string")throw new Error("The text invitation link was unavailable.");
    const body=`StudioScrubz invited you to the Contractor Portal. Activate your account within seven days: ${result.activationUrl}`;
    setPreparedText({companyId:String(payload.companyId),email:String(payload.email),phone:smsPhone,
     body,url:buildDeviceSmsUrl(smsPhone,body)});
    setNotice("Your invitation is ready. If Messages does not open, tap Open Messages beside Email invitation.");
    try { openDeviceSmsApp(smsPhone,body); }
    catch { setNotice("Tap Open Messages beside Email invitation to review and send your text."); }
   }else setNotice(result.status==="Sent"?"Email provider confirmed invitation delivery.":"Invitation updated.");
   await refresh();
  }catch(e){setError(e instanceof Error?e.message:"Invitation failed");}finally{setBusy(false);}
 };
 const companies=data?.companies??[],allOpportunities=data?.opportunities??[];
 const submissionClients=companies.filter(company=>["Active","Pending"].includes(company.status));
 const submissionClient=submissionClients.find(company=>company.id===submissionClientId);
 const isLJ=submissionClient?.name.trim().toLowerCase()==="lj facility services llc";
 function applyLjWorkOrder(order:LjWorkOrder|null){
  setReviewedWorkOrder(order);
  if(!order)return;
  const rawAddress=order.address??"";
  const streetStart=rawAddress.search(/(?:^|,\s*)(?=\d+\s)/);
  const address=streetStart<0?"":rawAddress.slice(streetStart).replace(/^,\s*/,"");
  const site=order.site===rawAddress
   ?rawAddress.slice(0,streetStart<0?rawAddress.length:streetStart).trim()
   :order.site;
  const property=address?undefined:savedProperties.find(row=>row.property_name?.trim().toLowerCase()===site.toLowerCase());
  const service=order.service??"";
  const serviceType=/high[ -]?dust/i.test(service)?"High-Dusting":/retail janitorial/i.test(service)?"Retail Cleaning":service;
  const preview=parseRoseBooking(`Customer: ${site}\nAddress: ${address}`);
  const crewSize=submissionClient?.minimum_crew_size??1;
  setRosePreview({...preview,
   ...(property?{address:property.address,addressLine2:property.address_line_2??"",city:property.city??"",state:property.state??"",zip:property.zip??"",access:property.access_instructions??""}:{}),
   serviceType,
   scope:ljStorefrontScope(submissionClient?.name,serviceType)??starbucksScope(submissionClient?.name,site,serviceType)??order.scope??"",
   requestedDate:order.date??"",
   requestedTime:order.startTime??"",
   estimatedHours:order.duration===undefined?"":String(order.duration*crewSize),
   amount:order.rate?.toFixed(2)??"",
  });
  setError("");
 }
 const isCleanFreaks=submissionClient?.id==="26bbccfe-91e3-405f-85b8-1ad1f513ae4f";
 const isBrava=submissionClient&&bookingClientKind(submissionClient.name)==="brava";
  const roseCatalog=submissionClient?.scope_catalog;
  const manualServices=Array.from(new Set([...(isStarbucksLocation(submissionClient?.name,rosePreview?.propertyName)?["High-Dusting"]:[]),...(uploadLjWorkOrder&&rosePreview?.serviceType?[rosePreview.serviceType]:[]),...locationScopes.map(entry=>entry.name),...(ljStorefrontScope(submissionClient?.name,LJ_STOREFRONT_SERVICE)?[LJ_STOREFRONT_SERVICE]:[]),...(roseCatalog?.services?.length?roseCatalog.services:isBrava?["Standard Cleaning","Brazilian Deep Clean"]:submissionClient?.service_types?.length?submissionClient.service_types:submissionClient?.contractor_division==="Commercial"?["Commercial Cleaning"]:["Standard Cleaning","Deep Cleaning","Move-In / Move-Out Cleaning"])]));
  const scopeForManualService=(service:string)=>ljStorefrontScope(submissionClient?.name,service)??starbucksScope(submissionClient?.name,rosePreview?.propertyName,service)??locationScopes.find(entry=>entry.name.toLowerCase()===service.toLowerCase())?.scope??"";
 const savedClientId=data?.directory.find(entry=>entry.companyId===submissionClientId)?.clientId;
 useEffect(()=>{
  let active=true;
  setSavedProperties([]);
  setSavedBuilding("");
  if(manualBrava&&savedClientId){
   void getProperties(savedClientId).then(rows=>{if(active)setSavedProperties(rows);})
    .catch(cause=>{if(active)setError(cause instanceof Error?cause.message:"Saved properties could not be loaded.");});
  }
  return()=>{active=false;};
 },[manualBrava,savedClientId]);
 useEffect(()=>{
  let active=true;
  setLocationScopes([]);
  if(!manualBrava||!submissionClientId||!selectedScopePropertyId){setScopeLoading(false);return;}
  setScopeLoading(true);
  const params=new URLSearchParams({companyId:submissionClientId,propertyId:selectedScopePropertyId});
  void fetch(`/api/contractors/location-scopes?${params}`,{cache:"no-store"})
   .then(async response=>{const result=await response.json();if(!response.ok)throw new Error(result.error||"Location scopes unavailable.");return result as {services:Array<{name:string;scope:string}>};})
   .then(result=>{if(!active)return;setLocationScopes(result.services);setRosePreview(current=>current?{...current,scope:result.services.find(item=>item.name.toLowerCase()===current.serviceType.toLowerCase())?.scope??current.scope}:current);})
   .catch(cause=>{if(active)setError(cause instanceof Error?cause.message:"Location scopes unavailable.");})
   .finally(()=>{if(active)setScopeLoading(false);});
  return()=>{active=false;};
 },[manualBrava,submissionClientId,selectedScopePropertyId]);
 const buildingKey=(property:PropertyWithClient)=>JSON.stringify(
  [property.address,property.city,property.state,property.zip].map(value=>(value??"").trim().toLowerCase()),
 );
 const buildings=Array.from(new Map(savedProperties.map(property=>[buildingKey(property),property])).entries());
 const savedUnits=savedProperties.filter(property=>buildingKey(property)===savedBuilding);
 const payoutBreakdown=isBrava&&rosePreview
  ?bravaPayout(rosePreview.serviceType,rosePreview.bedrooms,rosePreview.bathrooms,rosePreview.addOns,rosePreview.requestedDate):null;
 const listedPayout=payoutBreakdown?.total??null;
 const clientByCompany=new Map(data?.directory.map(entry=>[entry.companyId,entry.clientId]));
 const dashboardCompanies=companies.filter(company=>clientByCompany.has(company.id));
 const selectedCompany=companies.find(x=>x.id===(view==="companies"?managedCompanyId:companyId));
 const invitationCompany=companies.find(company=>company.id===companyId);
 const inviteEmail=inviteEmailInput??invitationCompany?.contact_email??"";
 const invitationPhone=invitePhone??invitationCompany?.phone??"";
 const smsPhone=normalizeSmsPhoneNumber(invitationPhone);
 const currentPreparedText=preparedText?.companyId===companyId&&preparedText.email===inviteEmail&&preparedText.phone===smsPhone?preparedText:null;
 const visibleOpportunities=useMemo(()=>allOpportunities.filter(opportunity=>matchesOpportunityView(opportunity,view)),[allOpportunities,view]);
 const scheduledJobs=data?.upcomingJobs??noScheduledJobs;
 const calendarJobIds=useMemo(()=>{
  const ids=new Set<string>();
  if(view==="jobs"){
   for(const job of scheduledJobs)ids.add(job.id);
   for(const opportunity of visibleOpportunities){
    if(opportunity.linked_job_id)ids.add(opportunity.linked_job_id);
   }
  }
  return ids;
 },[visibleOpportunities,view,scheduledJobs]);
 const visibleOpportunityIds=new Set(visibleOpportunities.map(opportunity=>opportunity.id));
 const primaryJobIds=new Set(visibleOpportunities.map(opportunity=>opportunity.linked_job_id));
 const directScheduledJobs=scheduledJobs.filter(job=>!primaryJobIds.has(job.id)&&
  (!job.sourceOpportunityId||!visibleOpportunityIds.has(job.sourceOpportunityId)));
 const calendarClientIds=useMemo(()=>new Set(data?.directory.map(entry=>entry.clientId)),[data?.directory]);
 const selected=visibleOpportunities.find(x=>x.id===opportunityId);
 const selectedId=selected?.id;
 const recurringVisits=selectedId?scheduledJobs.filter(job=>job.sourceOpportunityId===selectedId):[];
 useEffect(()=>{
  if(selectedId)document.getElementById("opportunity-detail")?.scrollIntoView({block:"start"});
 },[selectedId]);
 const assessment=data?.assessments.find(x=>x.opportunity_id===selected?.id);
 const job=data?.jobs.find(x=>x.id===selected?.linked_job_id);
 const selectedInvoices=data?.invoices.filter(x=>x.job_id===selected?.linked_job_id)??[];
 const jobsById=new Map(data?.jobs.map(job=>[job.id,job]));
 const billedJobs=new Set(data?.invoices.map(invoice=>invoice.job_id));
 const pendingQuality=allOpportunities.filter(opportunity=>{
  const job=jobsById.get(opportunity.linked_job_id??"");
  return opportunity.status==="Pending Quality Review"&&Boolean(job?.completed_at);
 });
 const needsInvoice=allOpportunities.filter(opportunity=>
  opportunity.status==="Completed"&&opportunity.quality_approved_at&&opportunity.linked_job_id&&!billedJobs.has(opportunity.linked_job_id)
 );
 const pendingRequests=allOpportunities.filter(opportunity=>
  !opportunity.linked_job_id&&["New Opportunity","Awaiting Approval"].includes(opportunity.status)
 );
 const actionGroups=[
  ...(view==="dashboard"?[{title:"Job requests to review",rows:pendingRequests,path:"opportunities",action:"Review Request"}]:[]),
  {title:"Ready for Quality Review",rows:pendingQuality,path:"jobs",action:"Review Completed Work"},
  {title:"Ready for Invoicing",rows:needsInvoice,path:"jobs",action:"Review Invoicing"},
 ];
 const actionQueue=<Panel title={view==="dashboard"?"Needs Your Action":"Completed Work & Invoicing"}>
  {!actionGroups.some(group=>group.rows.length>0)&&<p className="text-sm text-[var(--muted)]">No actions waiting.</p>}
  {actionGroups.filter(group=>group.rows.length>0).map(group=><section key={group.title} className="@container border-b border-[var(--border)] pb-2 last:border-0">
   <h3 className="px-2 pt-2 text-sm font-bold text-[var(--brand-green)]">{group.title} ({group.rows.length})</h3>
   <ul className="divide-y divide-[var(--border)]">{group.rows.map(opportunity=>(
    <li key={opportunity.id} className="grid min-w-0 gap-3 px-2 py-3 @min-[42rem]:grid-cols-[minmax(0,1fr)_auto] @min-[42rem]:items-center">
     <div className="min-w-0 space-y-1 text-sm">
      <p className="break-words font-bold">{opportunity.property_name??opportunity.property_address}</p>
      <p className="break-words text-xs text-[var(--muted)]">{companies.find(company=>company.id===opportunity.company_id)?.name??"Contractor"} · {opportunity.service_type} · {opportunity.opportunity_number}</p>
     </div>
     <div className="grid min-w-0 gap-2 @min-[30rem]:flex @min-[30rem]:flex-wrap @min-[30rem]:items-center">
      {view==="jobs"&&group.title==="Ready for Quality Review"&&opportunity.linked_job_id?<>
       <Link className={`${secondary} flex min-h-11 items-center justify-center text-center`} href={`/jobs?jobId=${opportunity.linked_job_id}`}>Open Job</Link>
       <button type="button" className={`${button} min-h-11 whitespace-normal text-center`} disabled={busy} onClick={()=>void run("approveQuality",{opportunityId:opportunity.id})}>Approve Completed Work</button>
      </>:view==="jobs"?
       <button type="button" className={`${secondary} flex min-h-11 items-center justify-center text-center`} onClick={()=>setOpportunityId(opportunity.id)}>{group.action}</button>:
       <Link className={`${secondary} flex min-h-11 items-center justify-center text-center`} href={`/contractors/${group.path}?opportunityId=${opportunity.id}`}>{group.action}</Link>}
     </div>
    </li>
   ))}</ul>
  </section>)}
 </Panel>;
 const count=(values:string[])=>allOpportunities.filter(x=>values.includes(x.status)).length;
 const cards=[
  ["New opportunities",count(["New Opportunity","Information Requested"])],
  ["Negotiating / awaiting reply",count(["Negotiating","Awaiting Approval"])],
  ["Awaiting crew",count(["Accepted","Crew Assignment"])],
  ["Upcoming contractor jobs",data?.upcomingJobs?.length??0],
  ["Pending quality review",pendingQuality.length],
  ["Ready for invoicing",needsInvoice.length],
  ["Outstanding receivables",currency(Object.values(data?.invoiceTotals??{}).reduce((sum,invoice)=>sum+invoice.balanceDue,0))],
  ["Pending follow-ups",data?.followups.filter(x=>x.status==="Pending").length??0],
  ["Overdue follow-ups",data?.followups.filter(x=>x.status==="Pending"&&Date.parse(x.due_at)<Date.now()).length??0],
 ];
 const canMessagePartner=selectedCompany?.status==="Active"&&selectedCompany.assigned_manager_id===data?.viewerId;
 const messagePartners=canMessagePartner?(data?.members.filter(m=>m.company_id===companyId&&m.is_active)??[]):[];
 const messagePartner=messagePartners.find(m=>m.user_id===messagePartnerId);
 const privateMessages=messagePartner?(data?.messages.filter(m=>m.company_id===companyId&&m.partner_user_id===messagePartner.user_id)??[]):[];
 const selectableCompanies=companies.filter(c=>view==="messages"?c.status==="Active":["Active","Pending"].includes(c.status));
 const companySelect=<label className="block text-sm font-semibold">Contractor company
 <select className={input} value={companyId} onChange={e=>{setCompanyId(e.target.value);setOpportunityId("");setMessagePartnerId("");setMessage("");}}>
 <option value="">All companies</option>{selectableCompanies.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>;
 if(loading)return <p className="p-8">Loading Contractor Management…</p>;
 return <main className="space-y-6 p-4 md:p-7">
  <header><p className="text-xs font-extrabold uppercase tracking-wider text-[#a08020]">Operations / Contractor Management</p>
  <h1 className="mt-1 text-3xl font-extrabold text-[#143d1a]">{titles[view]}</h1>
  <p className="mt-2 text-sm text-neutral-600">{view==="jobs"?"View scheduled contractor work on the OS calendar and manage accepted jobs that still need scheduling.":view==="opportunities"?"Review incoming contractor requests, negotiate terms, and approve work for scheduling.":"Contractor relationships and job delivery, integrated with StudioScrubz operations."}</p></header>
  {error&&<p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-800">{error}</p>}
  {notice&&<p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-[#143d1a]">{notice}</p>}
  <div className="flex flex-wrap gap-2">{(Object.keys(titles) as ContractorView[]).map((v)=><Link key={v}
   href={v==="dashboard"?"/contractors":`/contractors/${v}`}
   className={view===v?button:secondary}>{titles[v]}</Link>)}</div>
  {view==="dashboard"&&<>{actionQueue}<div className="grid grid-cols-2 gap-1 rounded-xl border bg-[var(--surface)] p-1 sm:grid-cols-4">{cards.map(([label,value])=><div key={String(label)} className="min-w-0 px-2 py-1 text-center"><p className="text-lg font-extrabold text-[var(--brand-green)] break-words">{value}</p><p className="text-[11px] leading-tight text-[var(--muted)]">{label}</p></div>)}</div>
  <h2 className="text-lg font-extrabold">Upcoming and overdue contractor follow-ups</h2>
   <div className="rounded-xl border bg-white p-4">{data?.followups.filter(f=>f.status==="Pending").slice(0,15).map(f=><div key={f.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm">
    <span><b>{companies.find(c=>c.id===f.company_id)?.name}</b> · {f.note}
     <small className="block text-neutral-600">Due: {new Date(f.due_at).toLocaleString()}</small></span>
    <button className={secondary} type="button" disabled={busy} onClick={()=>void run("resolveFollowup",{followupId:f.id})}>Mark complete</button>
   </div>)}</div>
   <h2 className="text-lg font-extrabold">Contractor performance & receivables</h2>
   <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[670px] text-left text-sm">
   <thead className="bg-[#143d1a] text-white"><tr>{["Contractor","Opportunities","Accepted Jobs","Completed Jobs","Invoiced Revenue","Outstanding","Projected Profit on Open Jobs"].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead>
   <tbody>{dashboardCompanies.map(c=>{
    const opps=allOpportunities.filter(o=>o.company_id===c.id);
    const clientId=clientByCompany.get(c.id)??"";
    const totals=data?.invoiceTotals?.[clientId];
    const completed=data?.completedJobCounts?.[clientId]??0;
    const projectedGrossProfit=opps.reduce((total,op)=>{
     if(!openProjectionStatuses.has(op.status))return total;
     const profit=data?.assessments.find(a=>a.opportunity_id===op.id)?.projection.grossProfit;
     return total+(typeof profit==="number"&&Number.isFinite(profit)?profit:0);
    },0);
    return <tr key={c.id} className="border-t"><td className="p-3 font-bold">{c.name}</td><td className="p-3">{opps.length}</td>
     <td className="p-3">{opps.filter(o=>Boolean(o.linked_job_id)).length}</td><td className="p-3">{completed}</td>
     <td className="p-3">{currency(totals?.total??0)}</td>
     <td className="p-3">{currency(totals?.balanceDue??0)}</td>
     <td className="p-3">{currency(projectedGrossProfit)} <span className="text-xs text-neutral-500">(estimate)</span></td></tr>;
   })}</tbody></table>
   {!dashboardCompanies.length&&<p className="p-4 text-sm text-neutral-500">No active contractors to report.</p>}</div>
   <h2 className="text-lg font-extrabold">Recent opportunities</h2><OpportunityTable rows={allOpportunities.filter(opportunity=>{const created=new Date(opportunity.created_at);return opportunity.status!=="Cancelled"&&Number.isFinite(created.getTime())&&pacificMonth(created)===currentMonth;}).slice(0,20)} companies={companies}/></>}
  {view==="companies"&&<section className="grid gap-5 lg:grid-cols-2">
   <Panel title="Active contracting partners"><div className="space-y-4">
    {(["Residential","Commercial"] as const).map(division=><section key={division}><h3 className="mb-2 font-extrabold text-[#143d1a]">{division} Contracting Partners</h3><div className="space-y-2">
    {data?.directory.filter(entry=>companies.find(company=>company.id===entry.companyId)?.contractor_division===division).map(entry=><div key={entry.clientId} className="rounded-lg border bg-white p-3">
     <button type="button" className="block w-full text-left hover:text-[#143d1a]" onClick={()=>{setManagedCompanyId(entry.companyId);setCompanyId(entry.companyId);}}>
      <b>{entry.name}</b><small className="block text-neutral-500">{[entry.contactName,entry.email,entry.phone].filter(Boolean).join(" · ")}</small>
      <small className="block text-neutral-500">Portal access: {entry.portalStatus}</small>
      <span className="mt-1 block text-sm font-bold text-[#143d1a]">Manage</span>
     </button>
     {profile?.role==="Master Admin"&&entry.portalStatus==="Active"&&<Link
      href={`/contractors/preview?companyId=${encodeURIComponent(entry.companyId)}`}
      className="mt-2 inline-flex rounded-lg border border-[#143d1a]/30 px-3 py-2 text-sm font-bold text-[#143d1a]"
     >View as Contractor · Read Only</Link>}
    </div>)}
    {!data?.directory.some(entry=>companies.find(company=>company.id===entry.companyId)?.contractor_division===division)&&<p className="text-sm text-neutral-500">No active {division.toLowerCase()} contractors.</p>}
   </div></section>)}
   </div></Panel>
   <Panel title="Create contracting partner"><form className="space-y-3" onSubmit={async e=>{e.preventDefault();const r=await run("createCompany",{name:companyName,email:companyEmail,contactName:companyContact,contractorDivision:newCompanyDivision});if(r){setCompanyName("");setCompanyEmail("");setCompanyContact("");setCompanyId(r.companyId);}}}>
    <Field label="Company name" value={companyName} set={setCompanyName} required/>
    <Field label="Primary email" value={companyEmail} set={setCompanyEmail} type="email" required/>
    <Field label="Primary contact" value={companyContact} set={setCompanyContact}/>
    <label className="block text-sm font-bold">Contractor division<select className={input} value={newCompanyDivision} onChange={e=>setNewCompanyDivision(e.target.value as "Residential"|"Commercial")}><option value="Residential">Residential</option><option value="Commercial">Commercial</option></select></label>
    <button disabled={busy} className={button}>Create Company</button><p className="text-xs text-neutral-600">Saves the company under Accounts → Clients. Portal access is managed separately.</p></form></Panel>
   {canManagePortalAccess&&<div id="manage-portal-access" ref={portalAccessRef} className="scroll-mt-20">
    <Panel title="Manage portal access">
     <div className="space-y-4">
      <h3 className="font-extrabold">Invitations &amp; Access</h3>
      <Panel title="Send secure seven-day invitation"><div className="grid gap-3 sm:grid-cols-2">{companySelect}
       <Field label="Invited email" value={inviteEmail} set={setInviteEmail} type="email"/>
       <Field label="Mobile number (for text)" value={invitationPhone} set={setInvitePhone} type="tel"/>
      </div>
       <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy||!companyId||!inviteEmail.trim()} onClick={()=>void invite("invite",{companyId,email:inviteEmail})}>Email invitation</button>
        {currentPreparedText
         ? <a href={currentPreparedText.url} className={`inline-flex items-center ${secondary}`}>Open Messages</a>
         : <button type="button" className={secondary} disabled={busy||!companyId||!inviteEmail.trim()||!smsPhone} onClick={()=>{if(smsPhone)void invite("text",{companyId,email:inviteEmail},smsPhone);}}>Text invitation</button>}
       </div>
       {currentPreparedText&&<div className="mt-3 space-y-3 rounded-lg border border-[#143d1a]/30 bg-neutral-50 p-3">
        <p className="text-sm">Your invitation is ready. Open Messages to review and send it.</p>
        <label className="block text-sm font-semibold">Invitation message
         <textarea readOnly className={input} rows={4} value={currentPreparedText.body} onFocus={event=>event.currentTarget.select()}/>
        </label>
        <button type="button" className={secondary} onClick={()=>void (navigator.clipboard?.writeText(currentPreparedText.body)??Promise.reject(new Error("Clipboard unavailable")))
         .then(()=>setNotice("Invitation message copied. Paste it into your messaging app."))
         .catch(()=>setNotice("Select the invitation message above and copy it into your messaging app."))}>Copy invitation message</button>
       </div>}
       <p className="mt-2 text-xs text-neutral-600">Each invitation link is single-use and expires after seven days. A new invitation replaces any pending link for that email. To send by text, use your device’s messaging app.</p>
      </Panel>
      <CompactAccessList title="Authorized contractor users" count={data?.members.length??0}>{data?.members.map(member=><div key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
       <div><b>{member.email}</b><p>{companies.find(c=>c.id===member.company_id)?.name} · {member.member_role} · {member.is_active?"Active":"Deactivated"}</p></div>
       <button type="button" className={secondary} disabled={busy} onClick={()=>void run("setMemberAccess",{memberId:member.id,isActive:!member.is_active})}>
         {member.is_active?"Deactivate portal access":"Restore portal access"}</button>
      </div>)}</CompactAccessList>
      <CompactAccessList title="Invitation status" count={data?.invitations.length??0}>{data?.invitations.map(i=><div key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
       <div><b>{i.invited_email}</b><p>{companies.find(c=>c.id===i.company_id)?.name} · {i.member_role} · {i.status} / {i.delivery_status}</p><small>Expires: {new Date(i.expires_at).toLocaleDateString()}</small></div>
       {i.status==="Pending"&&<div className="flex flex-wrap gap-2"><button className={secondary} disabled={busy} onClick={()=>void invite("revoke",{invitationId:i.id})}>Revoke</button><button className={secondary} disabled={busy} onClick={()=>void invite("resend",{invitationId:i.id})}>Resend new token</button></div>}
      </div>)}</CompactAccessList>
     </div>
    </Panel>
   </div>}
   {selectedCompany&&<Panel title={`Manage ${selectedCompany.name}`}><div id="contractor-manage-details" className="scroll-mt-16 space-y-3 text-sm">
    <button type="button" className={secondary} onClick={()=>setManagedCompanyId("")}>Close manage panel</button>
    <p>Contact: {selectedCompany.contact_name||"Not supplied"}</p><p>Email: {selectedCompany.contact_email}</p><p>Terms: {selectedCompany.payment_terms||"Not specified"}</p>
    <PaymentProtection key={selectedCompany.id} companyId={selectedCompany.id} companyName={selectedCompany.name} master={profile?.role==="Master Admin"}/><ContractorInsurance key={"insurance-"+selectedCompany.id} companyId={selectedCompany.id} companyName={selectedCompany.name} master={profile?.role==="Master Admin"} recipient={selectedCompany.operations_email||selectedCompany.contact_email}/><p><b>Company documents:</b></p>
    {data?.documents.filter(d=>d.company_id===selectedCompany.id&&!d.opportunity_id).map(d=><a key={d.id} className="mr-3 text-sm text-[#143d1a] underline" href={`/api/contractors/files?id=${d.id}`}>{d.file_name} ({d.category})</a>)}

    <p>Status: <b>{selectedCompany.status}</b></p>
    {ljStorefrontScope(selectedCompany.name,LJ_STOREFRONT_SERVICE)&&<details className="rounded-lg border p-3">
      <summary className="cursor-pointer font-bold text-[#143d1a]">{LJ_STOREFRONT_SERVICE}</summary>
      <p className="mt-2 text-xs">Lululemon #10178 · $75 per verified visit · Net 45 · Separate PDF invoice from janitorial billing. January 2027 work order LJ-EXT-10178-202701-01.</p>
      <div className="mt-2 whitespace-pre-wrap text-xs">{LJ_STOREFRONT_SCOPE}</div>
    </details>}
    {selectedCompany.scope_catalog&&<details className="rounded-lg border p-3">
      <summary className="cursor-pointer font-bold text-[#143d1a]">{selectedCompany.name} — saved cleaning scope</summary>
      <p className="mt-2 text-xs text-neutral-600">Source: {selectedCompany.scope_catalog.source} · {selectedCompany.scope_catalog.version}. Included tasks and exclusions automatically populate new job opportunities.</p>
      {selectedCompany.scope_catalog.services.map(service=><details key={service} className="mt-2 rounded-lg border p-2">
        <summary className="cursor-pointer text-sm font-semibold">{service}</summary>
        <pre className="mt-2 whitespace-pre-wrap text-xs">{contractorServiceScope(selectedCompany.scope_catalog,service)}</pre>
      </details>)}
    </details>}
    <details className="rounded-lg border p-3"><summary className="cursor-pointer font-bold">Edit contractor terms, territory and rates</summary>
     <form className="mt-3 space-y-3" onSubmit={async e=>{
      e.preventDefault();
      try{
       const rates=JSON.parse(companyEdit.proposed_rates??JSON.stringify(selectedCompany.proposed_rates??{}));
       const negotiated=JSON.parse(companyEdit.negotiated_rates??JSON.stringify(selectedCompany.negotiated_rates??{}));
       await run("updateCompany",{companyId:selectedCompany.id,
        ...(profile?.role==="Master Admin"?{contractor_division:companyEdit.contractor_division??selectedCompany.contractor_division}:{}),
        contact_name:companyEdit.contact_name??selectedCompany.contact_name,
        ...(profile?.role==="Master Admin"?Object.fromEntries(["billing_email","agreements_email","operations_email"].filter(k=>companyEdit[k]!==undefined).map(k=>[k,companyEdit[k]])):{}),
        phone:companyEdit.phone??selectedCompany.phone,
        ...(profile?.role==="Master Admin"?{payment_terms:companyEdit.payment_terms??selectedCompany.payment_terms}:{}),
        territories:(companyEdit.territories??selectedCompany.territories.join(",")).split(",").map(x=>x.trim()).filter(Boolean),
        service_types:(companyEdit.service_types??selectedCompany.service_types.join(",")).split(",").map(x=>x.trim()).filter(Boolean),
        proposed_rates:rates,negotiated_rates:negotiated,
        assigned_manager_id:companyEdit.assigned_manager_id??selectedCompany.assigned_manager_id,
       });
      }catch(e){setError(e instanceof Error?e.message:"Check rate-card JSON format");}
     }}>
      {profile?.role==="Master Admin"&&<label className="block text-xs font-bold">Contractor division<select className={input} value={companyEdit.contractor_division??selectedCompany.contractor_division} onChange={e=>setCompanyEdit(v=>({...v,contractor_division:e.target.value}))}><option value="Residential">Residential</option><option value="Commercial">Commercial</option></select></label>}
      {(["contact_name","phone","territories","service_types"] as const).map(key=><label key={key} className="block text-xs font-bold">
       {({contact_name:"Primary contact",phone:"Phone",payment_terms:"Payment terms",territories:"Service territories (comma-separated)",service_types:"Cleaning work types (comma-separated)"} as Record<string,string>)[key]}
       <input className={input} value={companyEdit[key]??(Array.isArray(selectedCompany[key])?selectedCompany[key].join(","):selectedCompany[key]??"")} onChange={e=>setCompanyEdit(v=>({...v,[key]:e.target.value}))}/></label>)}
      <fieldset className="space-y-2 rounded border p-3"><legend className="font-bold">Communication Settings</legend><p className="text-xs">Blank addresses use the primary contact. Only Master Admin can change routing.</p><p>Primary: {selectedCompany.contact_email}</p>{(["billing_email","agreements_email","operations_email"] as const).map((k,i)=><label key={k} className="block text-xs font-bold">{["Accounting & billing","Agreements & legal documents","Operations & scheduling"][i]}<input type="email" className={input} disabled={profile?.role!=="Master Admin"} placeholder={selectedCompany.contact_email} value={companyEdit[k]??selectedCompany[k]??""} onChange={e=>setCompanyEdit(v=>({...v,[k]:e.target.value}))}/></label>)}</fieldset>
      <label className="block text-xs font-bold">Payment terms<select className={input} disabled={profile?.role!=="Master Admin"} value={companyEdit.payment_terms??selectedCompany.payment_terms??"Net 7"} onChange={e=>setCompanyEdit(v=>({...v,payment_terms:e.target.value}))}>{["Net 7","Net 15","Net 30","Net 45"].map(t=><option key={t}>{t}</option>)}</select></label>
      <label className="block text-xs font-bold">Assigned Operations Manager<select className={input}
       value={companyEdit.assigned_manager_id??selectedCompany.assigned_manager_id??""}
       onChange={e=>setCompanyEdit(v=>({...v,assigned_manager_id:e.target.value}))}>
       <option value="">Unassigned</option>{data?.managers.map(m=><option key={m.id} value={m.id}>{m.display_name||m.email} ({m.role})</option>)}</select></label>
      {(["proposed_rates","negotiated_rates"] as const).map(key=><label key={key} className="block text-xs font-bold">
       {key==="proposed_rates"?"Proposed rates (JSON)":"Negotiated rates (JSON)"}
       <textarea rows={3} className={input} value={companyEdit[key]??JSON.stringify(selectedCompany[key]??{},null,2)}
        onChange={e=>setCompanyEdit(v=>({...v,[key]:e.target.value}))}/></label>)}
      <button className={button} disabled={busy}>Save company details</button>
     </form>
    </details>
    {data?.role==="Master Admin"&&<div className="flex flex-wrap gap-2">{["Active","Pending","Suspended","Archived"].map(status=><button key={status} type="button" disabled={busy||status===selectedCompany.status}
     onClick={()=>void run("updateCompany",{companyId:selectedCompany.id,status})} className={secondary}>{status}</button>)}</div>}
    {data?.role==="Manager"&&selectedCompany.status==="Pending"&&<button className={secondary} disabled={busy} onClick={()=>void run("updateCompany",{companyId:selectedCompany.id,status:"Active"})}>Activate verified company</button>}
    <p className="text-xs text-neutral-500">Operations Managers may activate pending contractors. Suspension, archiving, and access revocation require Master Admin authorization.</p></div></Panel>}
  </section>}
  {(view==="opportunities"||view==="jobs")&&<>
   {view==="jobs"&&actionQueue}
   {view==="jobs"&&<ContractorCalendar scheduledJobIds={calendarJobIds} scheduledClientIds={calendarClientIds} initialDate={scheduledJobs[0]?.scheduled_date}/>}
   {view==="opportunities"&&canManagePortalAccess&&<>
    <button type="button" className={button} onClick={()=>{
     setError("");
     if(isLJ&&!rosePreview){setUploadLjWorkOrder(true);setManualBrava(true);}
     submissionDialog.current?.showModal();
    }}>Submit Job Details</button>
    <dialog ref={submissionDialog} aria-labelledby="opportunity-submission-title"
     className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto rounded-2xl bg-white text-neutral-800 shadow-2xl backdrop:bg-[#07190a]/65">
     <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-4 sm:px-6">
      <h2 id="opportunity-submission-title" className="text-xl font-extrabold text-[#143d1a]">Create Job Opportunity</h2>
      <button type="button" className={secondary} aria-label="Close Create Job Opportunity" onClick={()=>submissionDialog.current?.close()}>×</button>
     </header>
     <div className="space-y-5 p-4 sm:p-6">
     {error&&<p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-800">{error}</p>}
     <Panel title="Contractor and Booking Text">
     <div className="space-y-3">
    <label className="block text-sm font-semibold">Client
     <select className={input} value={submissionClientId} disabled={busy} onChange={event=>{
      const company=submissionClients.find(row=>row.id===event.target.value);
      const upload=company?.name.trim().toLowerCase()==="lj facility services llc";
      setSubmissionClientId(event.target.value);
      setSubmissionPropertyType(company?.contractor_division??"Residential");
      setUploadLjWorkOrder(upload);
      setReviewedWorkOrder(null);
      setSavedBuilding("");
      setSelectedScopePropertyId("");setLocationScopes([]);
      setManualBrava(upload);
      setRoseText("");
      setRosePreview(null);
     }}>
      <option value="">Select client</option>
      {submissionClients.map(company=><option key={company.id} value={company.id} disabled={company.status!=="Active"}>{company.name}{company.status!=="Active"?" (activate in Contractors)":""}</option>)}
     </select>
    </label>
    {submissionClient&&!isBrava&&!isLJ&&<label className="block text-sm font-semibold">Property type<select className={input} value={submissionPropertyType} onChange={event=>setSubmissionPropertyType(event.target.value)}><option>Residential</option><option>Commercial</option></select></label>}
    {submissionClient&&<div className="flex flex-wrap gap-2">
     {isLJ&&<button type="button" className={secondary} aria-pressed={uploadLjWorkOrder} onClick={()=>{
      setUploadLjWorkOrder(true);setReviewedWorkOrder(null);setManualBrava(true);setRosePreview(null);
      setSavedBuilding("");setSelectedScopePropertyId("");setLocationScopes([]);
     }}>Upload Work Order</button>}
     <button type="button" className={secondary} aria-pressed={!manualBrava} onClick={()=>{setUploadLjWorkOrder(false);setReviewedWorkOrder(null);setManualBrava(false);setRosePreview(null);setSelectedScopePropertyId("");setLocationScopes([]);}}>Paste dispatch</button>
     <button type="button" className={secondary} aria-pressed={manualBrava&&!uploadLjWorkOrder} onClick={()=>{setUploadLjWorkOrder(false);setReviewedWorkOrder(null);setManualBrava(true);setSelectedScopePropertyId("");setLocationScopes([]);setRosePreview({...parseRoseBooking("Customer:","brava"),serviceType:"",scope:""});}}>Enter manually</button>
    </div>}
    {isLJ&&uploadLjWorkOrder&&<LjWorkOrderFields onReview={applyLjWorkOrder} reviewed={Boolean(reviewedWorkOrder)}/>}
    {submissionClient&&!isBrava&&manualBrava&&(!uploadLjWorkOrder||reviewedWorkOrder)&&<label className="block text-sm font-semibold">Saved property / service address
     <select className={input} value={savedBuilding} onChange={event=>{
      const property=savedProperties.find(row=>row.id===event.target.value);
      setSavedBuilding(event.target.value);
      setSelectedScopePropertyId(property?.id??"");setLocationScopes([]);
      if(property)setSubmissionPropertyType(property.property_type);
      setRosePreview(current=>({...current??parseRoseBooking("Customer:"),
       propertyName:property?.property_name??"",serviceType:uploadLjWorkOrder?current?.serviceType??"":"",
       scope:uploadLjWorkOrder?current?.scope??"":"",address:property?.address??"",
       addressLine2:property?.address_line_2??"",city:property?.city??"",state:property?.state??"",
       zip:property?.zip??"",bedrooms:String(property?.bedrooms??""),bathrooms:String(property?.bathrooms??""),
       access:property?.access_instructions??""}));
     }}>
      <option value="">Enter a new address</option>
      {savedProperties.map(property=><option key={property.id} value={property.id}>{[property.property_name,property.address,property.address_line_2,property.city,property.state,property.zip].filter(Boolean).join(" · ")}</option>)}
     </select>
     <span className="mt-1 block text-xs font-normal text-neutral-500">Choose a saved location or enter a new address in the fields below.</span>
    </label>}
    {isBrava&&manualBrava&&<div className="grid gap-3 sm:grid-cols-2">
     <label className="block text-sm font-semibold">Saved building
      <select className={input} value={savedBuilding} onChange={event=>{
       setSavedBuilding(event.target.value);
       setSelectedScopePropertyId("");setLocationScopes([]);
       const property=savedProperties.find(row=>buildingKey(row)===event.target.value);
       setRosePreview({...parseRoseBooking("Customer:","brava"),serviceType:"",scope:"",address:property?.address??"",
        city:property?.city??"",state:property?.state??"",zip:property?.zip??""});
      }}>
       <option value="">Enter a new building or address</option>
       {buildings.map(([key,property])=><option key={key} value={key}>{[property.address,property.city,property.state,property.zip].filter(Boolean).join(", ")}</option>)}
      </select>
     </label>
     {savedBuilding&&<label className="block text-sm font-semibold">Unit / customer
      <select className={input} value={savedUnits.find(property=>property.address_line_2===rosePreview?.addressLine2&&property.property_name===rosePreview?.propertyName)?.id??""} onChange={event=>{
       const property=savedUnits.find(row=>row.id===event.target.value);
       setSelectedScopePropertyId(property?.id??"");setLocationScopes([]);
       const building=savedUnits[0];
       if(!building)return;
       setRosePreview({...parseRoseBooking("Customer:","brava"),serviceType:"",scope:"",propertyName:property?.property_name??"",
        address:building.address,addressLine2:property?.address_line_2??"",city:building.city??"",
        state:building.state??"",zip:building.zip??"",bedrooms:String(property?.bedrooms??""),
        bathrooms:String(property?.bathrooms??""),access:property?.access_instructions??""});
      }}>
       <option value="">Add a new unit at this building</option>
       {savedUnits.map(property=><option key={property.id} value={property.id}>{property.address_line_2||"Main property"} · {property.property_name||"Customer"}</option>)}
      </select>
     </label>}
    </div>}
    {submissionClient&&!manualBrava&&<>
    {isBrava&&!roseText.trim()&&<button type="button" className={secondary} onClick={()=>{setRoseText(bravaDispatchTemplate);setRosePreview(null);}}>Use BRAVA template</button>}
    <label className="block text-sm font-semibold">{submissionClient.name} booking text
     <textarea className={input} placeholder={isCleanFreaks?cleanFreaksDispatchTemplate:undefined} rows={isBrava||isCleanFreaks?10:4} value={roseText} onChange={event=>{setRoseText(event.target.value);setRosePreview(null);}}/>
    </label>
    <button type="button" className={secondary} disabled={busy||!roseText.trim()} onClick={()=>{
     try{
        const parsed=parseRoseBooking(roseText,isBrava?"brava":isCleanFreaks?"clean-freaks":"rose");
        setRosePreview({...parsed,scope:isCleanFreaks&&roseCatalog?contractorServiceScope(roseCatalog,parsed.serviceType)??parsed.scope:isCleanFreaks?parsed.scope:starbucksScope(submissionClient.name,parsed.propertyName,parsed.serviceType)??(!isBrava&&roseCatalog?contractorServiceScope(roseCatalog,parsed.serviceType)??parsed.scope:parsed.scope)});
        setError("");
      }
     catch(cause){setError(cause instanceof Error?cause.message:"The booking could not be read.");}
    }}>Preview booking</button>
    </>}
    </div>
    </Panel>
    {submissionClient&&rosePreview&&(!uploadLjWorkOrder||reviewedWorkOrder)&&<form className="space-y-5" onSubmit={async event=>{
     event.preventDefault();
     const result=await run(manualBrava?(isBrava?"createBravaOpportunity":"createContractorOpportunity"):isBrava?"importBravaBooking":bookingClientKind(submissionClient.name)==="rose"?"importRoseBooking":"importContractorBooking",{...rosePreview,companyId:submissionClient.id,propertyType:isBrava?"Residential":submissionPropertyType,workOrderNumber:reviewedWorkOrder?.number,
      cleaners:reviewedWorkOrder?submissionClient.minimum_crew_size:undefined,
      instructions:[rosePreview.pets.trim()&&`Pets: ${rosePreview.pets.trim()}`,reviewedWorkOrder?.notes].filter(Boolean).join("\n\n")||null});
     if(result){setRoseText("");setRosePreview(null);setReviewedWorkOrder(null);setUploadLjWorkOrder(false);setSavedBuilding("");setSelectedScopePropertyId("");setLocationScopes([]);submissionDialog.current?.close();setOpportunityId(result.opportunity.id);}
    }}>
     {([
      ["Client and Service Location", [
       ["propertyName","Customer","text",true],["address","Street address","text",true],
       ["addressLine2","Unit","text",false],["city","City","text",true],["state","State (two letters)","text",true],
       ["zip","ZIP code","text",true],["bedrooms","Bedrooms",isBrava?"text":"number",false],
       ["bathrooms","Bathrooms","number",false],["pets","Pets","text",false],
      ]],
      ["Service and Add-Ons", [["serviceType","Service","text",true]]],
      ["Requested Schedule", [
       ["requestedDate","Service date","date",true],
       ...(!manualBrava ? [["frequency","Booking frequency","text",false] as const] : []),["requestedTime","Start time","time",true],
       ["estimatedHours","Estimated person-hours","number",true],
      ]],
      ["Proposed Compensation", [["amount",isBrava?(listedPayout===null?"Confirmed BRAVA payout":"Total BRAVA payout"):"Proposed pay","number",true]]],
     ] as const).map(([title,fields])=><Panel key={title} title={title}>
      {title==="Proposed Compensation"&&payoutBreakdown&&<dl className="mb-3 space-y-1 text-sm">
       {payoutBreakdown.lines.map(line=><div key={line.label} className="flex justify-between gap-3">
        <dt>{line.label}</dt>
        <dd>{line.cents===0?"Included":`$${(line.cents/100).toFixed(2)}`}</dd>
       </div>)}
      </dl>}
      <div className="grid gap-3 sm:grid-cols-2">
       {title==="Service and Add-Ons"&&manualBrava&&<label className="block text-sm font-semibold">Service
        <select className={input} required value={rosePreview.serviceType} onChange={event=>{const serviceType=event.target.value;setRosePreview({...rosePreview,serviceType,scope:scopeForManualService(serviceType)});}}>
         <option value="">Select a service</option>
         {manualServices.map(service=><option key={service} value={service}>{service}</option>)}
        </select>
        {scopeLoading&&<span className="mt-1 block text-xs font-normal">Loading this location’s existing job scopes…</span>}
        {!scopeLoading&&<span className="mt-1 block text-xs font-normal text-amber-700">Scopes vary by location. Choose a saved property to reuse its current job scope; otherwise complete the scope below.</span>}
       </label>}
       {title==="Requested Schedule"&&manualBrava&&<label className="block text-sm font-semibold">Booking frequency
        <select className={input} value={["Weekly","Biweekly","Monthly","Multiple Days Per Week","Twice Monthly","Every 4 Weeks"].includes(rosePreview.frequency)?rosePreview.frequency:"One-Time"} onChange={event=>setRosePreview({...rosePreview,frequency:event.target.value})}>
         {["One-Time","Weekly","Biweekly","Monthly","Multiple Days Per Week","Twice Monthly","Every 4 Weeks"].map(frequency=><option key={frequency}>{frequency}</option>)}
        </select>
       </label>}
       {title==="Service and Add-Ons"&&ljStorefrontScope(submissionClient.name,LJ_STOREFRONT_SERVICE)&&<datalist id="lj-contractor-service-menu">
        {manualServices.map(service=><option key={service} value={service}/>)}
       </datalist>}
       {fields.filter(([key])=>!manualBrava||(key!=="frequency"&&key!=="serviceType")).map(([key,label,type,required])=><label className="block text-sm font-semibold" key={key}>{label}
        <input className={input} type={type} required={required} step={type==="number"?"0.01":undefined} list={key==="serviceType"&&ljStorefrontScope(submissionClient.name,LJ_STOREFRONT_SERVICE)?"lj-contractor-service-menu":undefined}
         readOnly={key==="amount"&&listedPayout!==null}
         value={key==="amount"&&isBrava?(listedPayout?.toFixed(2)??rosePreview.amount):rosePreview[key]}
         onChange={event=>{
          const value=event.target.value;
          if(isBrava&&key==="serviceType"){
           const previous=bravaScopeHeading(rosePreview.serviceType);
           const scope=rosePreview.scope;
           const next=bravaScopeHeading(value);
           const notes=previous&&(scope===previous||scope.startsWith(previous+"\n"))
            ?scope.slice(previous.length).trimStart():scope;
           setRosePreview({...rosePreview,serviceType:value,scope:[next,notes].filter(Boolean).join("\n")});
          }else if(!isBrava&&key==="serviceType"&&roseCatalog){
           setRosePreview({...rosePreview,serviceType:value,scope:contractorServiceScope(roseCatalog,value)??(isCleanFreaks?rosePreview.scope:value)});
          }else if(key==="propertyName"||key==="serviceType"){
           const next={...rosePreview,[key]:value};
           const previous=ljStorefrontScope(submissionClient.name,rosePreview.serviceType)??starbucksScope(submissionClient.name,rosePreview.propertyName,rosePreview.serviceType);
           const suggested=ljStorefrontScope(submissionClient.name,next.serviceType)??starbucksScope(submissionClient.name,next.propertyName,next.serviceType);
           setRosePreview({...next,scope:suggested&&(!previous||!rosePreview.scope||rosePreview.scope===previous)?suggested:!suggested&&previous&&rosePreview.scope===previous?"":rosePreview.scope});
          }else setRosePreview({...rosePreview,[key]:value});
         }}/>
       </label>)}
      </div>
      {title==="Service and Add-Ons"&&<>
       {manualBrava&&selectedScopePropertyId&&scopeForManualService(rosePreview.serviceType)&&<p className="mt-3 text-sm font-semibold text-[#143d1a]">Scope loaded from an existing job at this location. Review before submitting.</p>}
       <label className="mt-3 block text-sm font-semibold">Scope and add-ons
        <textarea required className={input} rows={manualBrava?12:3} value={manualBrava||isCleanFreaks?rosePreview.scope:!isBrava&&roseCatalog?contractorServiceScope(roseCatalog,rosePreview.serviceType)??rosePreview.scope:rosePreview.scope} readOnly={!manualBrava&&!isCleanFreaks&&Boolean(roseCatalog&&!isBrava)} onChange={event=>setRosePreview({...rosePreview,scope:event.target.value})}/>
       </label>
       {isBrava&&<label className="mt-3 block text-sm font-semibold">Instructions / access
        <textarea className={input} rows={2} value={rosePreview.access} onChange={event=>setRosePreview({...rosePreview,access:event.target.value})}/>
       </label>}
      </>}
      {title==="Proposed Compensation"&&isBrava&&listedPayout===null&&<p className="mt-3 text-sm">Automatic pricing is unavailable for this booking. Verify the payout with BRAVA before entering it.</p>}
     </Panel>)}
     {!manualBrava&&<p className="text-sm">Creating this opportunity records the contractor’s text as written confirmation of the scope and payout above.</p>}
     <button className={button} disabled={busy}>{ `Create ${submissionClient.name} opportunity` }</button>
    </form>}
    </div>
    </dialog>
   </>}
   {view==="jobs"&&directScheduledJobs.length>0&&<Panel title="Scheduled jobs without an opportunity">
    <ul className="divide-y">
     {directScheduledJobs.map(job=><li key={job.id} className="py-3">
      <Link className="font-bold text-[#143d1a] underline" href={`/jobs?jobId=${job.id}`}>{job.job_number}</Link>
      <p className="text-sm">{[job.property_name,job.service_name].filter(Boolean).join(" · ")}</p>
      <p className="text-sm">{job.scheduled_date}{job.start_time&&` · ${job.start_time.slice(0,5)} Pacific`}</p>
     </li>)}
    </ul>
   </Panel>}
   <OpportunityTable rows={visibleOpportunities} companies={companies} select={setOpportunityId}/>
   {selected&&<div id="opportunity-detail" className="scroll-mt-4"><Panel title={`Review ${selected.opportunity_number}`}>
    <button type="button" className={`${secondary} mb-4`} onClick={()=>setOpportunityId("")}>Close review</button>
    {recurringVisits.length>0&&<section className="mb-5 rounded-lg border p-4">
     <h3 className="font-bold">Scheduled visits ({recurringVisits.length})</h3>
     <ul className="mt-2 divide-y">
      {recurringVisits.map(visit=><li key={visit.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
       <Link className="font-bold text-[#143d1a] underline" href={`/jobs?jobId=${visit.id}`}>{visit.job_number}</Link>
       <span>{visit.scheduled_date}{visit.start_time&&` · ${visit.start_time.slice(0,5)} Pacific`}</span>
      </li>)}
     </ul>
    </section>}
    <div className="grid gap-4 lg:grid-cols-2"><div className="space-y-2 text-sm">
     <p><b>Company:</b> {companies.find(x=>x.id===selected.company_id)?.name}</p>
     {selected.property_name&&<p><b>Name:</b> {selected.property_name}</p>}
     <p><b>Service:</b> {selected.service_type}</p><p><b>Property:</b> {selected.property_address}</p>
     <p><b>Requested:</b> {selected.requested_date}</p><p><b>Status:</b> {selected.status}</p>
     <p><b>Original offer:</b> {currency(selected.proposed_amount)}</p>
     <p><b>Agreed compensation:</b> {currency(selected.agreed_amount)}</p>
     {(companies.find(company=>company.id===selected.company_id)?.minimum_crew_size??1)>1&&<p className="font-bold">Minimum crew: {companies.find(company=>company.id===selected.company_id)?.minimum_crew_size} people total (including crew lead).</p>}
     <p><b>Contractor written confirmation:</b> {selected.partner_confirmed_at?"Received":"Required"}</p>
     {view==="opportunities"&&!selected.linked_job_id&&!selected.partner_confirmed_at&&
      selected.submitted_by===null&&/^(brava|rose|brava-manual|contractor|contractor-manual):[a-f0-9]{64}$/.test(selected.external_reference??"")&&
      ["New Opportunity","Information Requested","Negotiating","Awaiting Approval"].includes(selected.status)&&
      <button type="button" className={secondary} disabled={busy} onClick={()=>{
       if(window.confirm("Does the contractor’s text confirm the current scope and compensation shown here?"))
        void run("confirmImportedDispatch",{opportunityId:selected.id,confirmed:true,
         amount:Number(selected.agreed_amount??selected.proposed_amount),scope:selected.final_scope??selected.scope_of_work});
      }}>Record contractor text confirmation</button>}

     {companies.find(company=>company.id===selected.company_id)?.name.trim().toLowerCase()==="lj facility services llc"&&selected.special_instructions&&<p className="whitespace-pre-line"><b>Job notes</b><br/>{selected.special_instructions}</p>}
     {selected.property_condition&&<p><b>Property condition:</b> {selected.property_condition}</p>}
     <p className="whitespace-pre-line"><b>Scope:</b> {selected.final_scope??selected.scope_of_work}</p>
     {job&&<p><b>Linked operational job:</b> {job.status} · {job.scheduled_date||"Schedule pending"} <Link className="text-[#143d1a] underline" href="/jobs">Open Jobs</Link></p>}
     {job&&!["Completed","Cancelled","Archived"].includes(job.status)&&
      <ContractorJobAssignment minimumCrewSize={companies.find(company=>company.id===selected.company_id)?.minimum_crew_size??1} key={job.id} jobId={job.id} date={job.scheduled_date}
        startTime={job.start_time} duration={job.estimated_duration} onAssigned={refresh}/>}
     {job?.status==="Completed"&&<div className="flex flex-wrap gap-2">
       {!selected.quality_approved_at&&<button type="button" className={secondary} disabled={busy} onClick={()=>void run("approveQuality",{opportunityId:selected.id})}>Approve completed work</button>}
       {selected.quality_approved_at&&!selectedInvoices.length&&<button type="button" className={secondary} disabled={busy} onClick={()=>void run("invoiceJob",{opportunityId:selected.id})}>Create / reconcile existing Job invoice</button>}
     </div>}
     {selectedInvoices.map(x=><div key={x.id} className="flex flex-wrap items-center gap-3">
       <p><b>Invoice:</b> {x.invoice_number}, {x.status}, {currency(x.total)} total / {currency(x.amount_paid)} paid</p>
       {Number(x.total)>Number(x.amount_paid)&&<button type="button" disabled={busy} className={secondary}
        onClick={()=>void run("sendPaymentReminder",{opportunityId:selected.id,invoiceId:x.id})}>Send payment reminder</button>}
      </div>)}
     <h3 className="font-extrabold">Negotiation history</h3>
     {data?.offers.filter(x=>x.opportunity_id===selected.id).map(x=><p key={x.id} className="rounded border p-2">{x.offered_by_side}: {currency(x.amount)} · {x.scope_text}</p>)}
    </div><div className="space-y-4">
     <h3 className="font-extrabold text-[#143d1a]">Pricing & negotiation</h3>
     <Field label="Counteroffer amount" value={offeredAmount} set={setOfferedAmount} type="number"/>
     <label className="block text-sm font-semibold">Proposed final scope<textarea className={input} value={offerScope} onChange={e=>setOfferScope(e.target.value)} rows={3}/></label>
     <button className={secondary} type="button" disabled={busy||!offeredAmount||!offerScope} onClick={()=>void run("offer",{opportunityId:selected.id,amount:Number(offeredAmount),scope:offerScope})}>Send counteroffer</button>
     <h3 className="font-extrabold text-[#143d1a]">Internal profitability · advisory</h3>
     <p className="text-sm text-neutral-600">Use this estimate to inform negotiations. You can accept the contractor’s confirmed price without a profitability assessment.</p>
     <div className="grid grid-cols-2 gap-2"><NumberField label="Cleaners" value={cleaners} set={setCleaners}/><NumberField label="Hours per cleaner" value={hours} set={setHours}/>
     <Field label="Verified round-trip miles" value={roundTripMiles} set={setRoundTripMiles} type="number"/>
     <Field label="Verified travel minutes" value={roundTripMinutes} set={setRoundTripMinutes} type="number"/>
     <Field label="Supplies $" value={supplies} set={setSupplies} type="number"/>
     <Field label="Equipment $" value={equipment} set={setEquipment} type="number"/>
     <Field label="Overhead $" value={overhead} set={setOverhead} type="number"/></div>
     <button type="button" className={secondary} disabled={busy} onClick={()=>void run("assess",{opportunityId:selected.id,
      cleaners,hoursPerCleaner:hours,travelMode:roundTripMiles!==""&&roundTripMinutes!==""?"Manual":"Unavailable",
      roundTripMiles:Number(roundTripMiles),roundTripMinutes:Number(roundTripMinutes),supplies:Number(supplies),equipment:Number(equipment),overhead:Number(overhead)})}>Calculate internal profitability</button>
     {assessment&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
      <p>Suggested price: <b>{currency(assessment.minimum_price)}</b></p>
      {assessment.minimum_price!==null&&Number(selected.agreed_amount??selected.proposed_amount)<Number(assessment.minimum_price)&&
       <p role="alert" className="mt-2 font-extrabold text-red-700">Contractor compensation is below the suggested price.</p>}
      {!assessment.cost_complete&&<p role="alert" className="mt-2 font-bold text-red-700">Verify travel and other costs to calculate a suggested price.</p>}
      <p>Projected gross margin: <b>{assessment.projected_margin==null?"Unavailable":`${assessment.projected_margin}%`}</b></p>
      <p>Cost coverage: <b>{assessment.cost_complete?"Complete":"Incomplete"}</b></p>
      </div>}
     <Field label="Decision / suggested price approval reason" value={reviewReason} set={setReviewReason}/>
     {!selected.linked_job_id&&!["Accepted","Declined","Cancelled","Disputed"].includes(selected.status)&&
      <div className="flex flex-wrap gap-2">
       <button type="button" className={secondary} disabled={busy||!reviewReason.trim()} onClick={()=>void run("requestInformation",{opportunityId:selected.id,reason:reviewReason})}>Request more information</button>
       <button type="button" className={secondary} disabled={busy||!reviewReason.trim()} onClick={()=>void run("markNegotiating",{opportunityId:selected.id,reason:reviewReason})}>Mark negotiating</button>
      </div>}
     {view==="opportunities"&&data?.role==="Master Admin"&&assessment?.cost_complete&&assessment.minimum_price!==null&&
      <button className={secondary} disabled={busy||reviewReason.trim().length<12} type="button"
       onClick={()=>void run("offerProfitabilityPrice",{opportunityId:selected.id,reason:reviewReason,assessedAt:assessment.updated_at})}>
       Master Admin: approve & send suggested price
      </button>}
     {view==="opportunities"&&selected.status==="Awaiting Approval"&&selected.partner_confirmed_at&&
      contractorBookingFrequency(selected.request_options?.bookingFrequency)!=="One-Time"&&
      <ContractorRecurringSchedule key={selected.id} start={selected.requested_date} frequency={contractorBookingFrequency(selected.request_options?.bookingFrequency)}
       busy={busy} onSchedule={dates=>void run("scheduleRecurringVisits",{opportunityId:selected.id,dates})}/>}
     <div className="flex flex-wrap gap-2">
      {view==="opportunities"&&<>{contractorBookingFrequency(selected.request_options?.bookingFrequency)==="One-Time"&&<button className={button} disabled={busy||selected.status!=="Awaiting Approval"||!selected.partner_confirmed_at} onClick={()=>void run("accept",{opportunityId:selected.id,reason:reviewReason})}>Accept & create operational Job</button>}
      <button className={secondary} disabled={busy||!reviewReason} onClick={()=>void run("decline",{opportunityId:selected.id,reason:reviewReason})}>Decline</button></>}
      {view==="jobs"&&["Accepted","Crew Assignment"].includes(selected.status)&&!selected.linked_job_id&&<button className={secondary} disabled={busy} onClick={()=>void run("retryJobConversion",{opportunityId:selected.id})}>Retry Job handoff</button>}
      {!selected.linked_job_id&&<button className={secondary} disabled={busy||reviewReason.trim().length<8} onClick={()=>void run("cancelOpportunity",{opportunityId:selected.id,reason:reviewReason})}>Cancel opportunity</button>}
      <button className={secondary} disabled={busy||reviewReason.trim().length<8} onClick={()=>void run("requestReschedule",{opportunityId:selected.id,reason:reviewReason})}>Log reschedule request</button>
      <button className={secondary} disabled={busy||reviewReason.trim().length<8} onClick={()=>void run("disputeOpportunity",{opportunityId:selected.id,reason:reviewReason})}>Record dispute</button></div>
    </div></div>
    <ScopeAttachmentUpload key={selected.id} opportunityId={selected.id} companyId={selected.company_id} refresh={refresh}/>
    {data?.documents.filter(x=>x.opportunity_id===selected.id).map(x=><a key={x.id} className="mr-2 mt-2 text-sm text-[#143d1a] underline" href={`/api/contractors/files?id=${x.id}`}>{x.file_name}</a>)}
   </Panel></div>}
  </>}
  {view==="messages"&&<section className="grid gap-4 lg:grid-cols-[1fr_2fr]"><Panel title="Contractor">{companySelect}
   {canMessagePartner&&<label className="mt-3 block text-sm font-semibold">Contractor profile
    <select className={input} value={messagePartner?.user_id??""} onChange={e=>{setMessagePartnerId(e.target.value);setMessage("");}}>
     <option value="">Select a contractor</option>{messagePartners.map(member=><option key={member.user_id} value={member.user_id}>{member.email}</option>)}
    </select></label>}</Panel>
   <Panel title="Private contractor conversation">
    {!canMessagePartner&&<p className="text-sm text-neutral-600">Private messages are available only to the Operations Manager assigned to an active contractor company.</p>}
    {canMessagePartner&&!messagePartner&&<p className="text-sm text-neutral-600">Select an active contractor profile to start a private conversation.</p>}
    {messagePartner&&<>
     <p className="mb-2 text-sm text-neutral-600">Unread from contractor: <b>{privateMessages.filter(x=>x.sender_side==="Contractor"&&!x.read_at).length}</b></p>
     <button type="button" className={secondary} disabled={busy} onClick={()=>void run("markMessagesRead",{companyId,partnerUserId:messagePartner.user_id})}>Mark messages read</button>
     <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">{privateMessages.map(x=><div key={x.id} className="rounded-lg bg-neutral-50 p-3 text-sm"><b>{x.sender_side==="Contractor"?messagePartner.email:"You"}</b><p className="text-xs text-neutral-500">{new Date(x.created_at).toLocaleString()}</p><p>{x.body}</p></div>)}</div>
     <label className="mt-3 block text-sm font-semibold">Message<textarea className={input} value={message} onChange={e=>setMessage(e.target.value)} rows={3}/></label>
     <button className={button} disabled={busy||!message.trim()} onClick={async()=>{const r=await run("message",{companyId,partnerUserId:messagePartner.user_id,message});if(r)setMessage("");}}>Send private message</button>
    </>}
    <div className="mt-6 space-y-3 border-t pt-4"><h3 className="font-extrabold">Contact attempts & follow-ups</h3>
     <label className="block text-xs font-semibold">Contact method<select className={input} value={contactMethod} onChange={e=>setContactMethod(e.target.value)}>
      {["Phone","Email","SMS","Other"].map(m=><option key={m}>{m}</option>)}</select></label>
     <Field label="Outcome" value={contactOutcome} set={setContactOutcome}/>
     <Field label="Notes" value={contactNotes} set={setContactNotes}/>
     <button type="button" className={secondary} disabled={busy||!companyId||contactOutcome.trim().length<2}
      onClick={async()=>{const r=await run("logContactAttempt",{companyId,opportunityId:opportunityId||null,method:contactMethod,outcome:contactOutcome,notes:contactNotes});if(r){setContactOutcome("");setContactNotes("");}}}>Log contact attempt</button>
     {data?.attempts.filter(a=>a.company_id===companyId&&(a.opportunity_id??null)===(opportunityId||null)).slice(0,10).map(a=><p key={a.id} className="rounded border p-2 text-xs">
      {a.method}: {a.outcome} · {new Date(a.attempted_at).toLocaleString()}<span className="block">{a.notes}</span></p>)}
     <Field label="Follow-up note" value={followupNote} set={setFollowupNote}/>
     <Field label="Follow-up date and time" value={followupDue} set={setFollowupDue} type="datetime-local"/>
     <button type="button" className={secondary} disabled={busy||!companyId||followupNote.trim().length<3||!followupDue}
      onClick={async()=>{const r=await run("createFollowup",{companyId,opportunityId:opportunityId||null,note:followupNote,dueAt:new Date(followupDue).toISOString()});if(r){setFollowupNote("");setFollowupDue("");}}}>Schedule follow-up</button>
    </div></Panel></section>}

 </main>;

}
function CompactAccessList({title,count,children}:{title:string;count:number;children:React.ReactNode}){
 return <details className="rounded-lg border px-3">
  <summary className="cursor-pointer py-2 text-sm font-bold text-[#143d1a]">
   {title} <span className="ml-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700">{count}</span>
  </summary>
  <div className="divide-y border-t">{count?children:<p className="py-2 text-xs text-neutral-600">No records yet.</p>}</div>
 </details>;
}
function Panel({title,children}:{title:string;children:React.ReactNode}){return <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5"><h2 className="mb-2 text-sm font-bold text-[var(--brand-green)]">{title}</h2>{children}</section>}
function Field({label,value,set,type="text",required=false}:{label:string;value:string;set:(v:string)=>void;type?:string;required?:boolean}){return <label className="block text-sm font-semibold">{label}<input required={required} type={type} min={type==="number"?0:undefined} step={type==="number"?"any":undefined} value={value} onChange={e=>set(e.target.value)} className={input}/></label>}
function NumberField({label,value,set}:{label:string;value:number;set:(v:number)=>void}){return <label className="text-sm font-semibold">{label}<input type="number" min="0.1" step="0.1" value={value} onChange={e=>set(Number(e.target.value))} className={input}/></label>}
function OpportunityTable({rows,companies,select}:{rows:Opportunity[];companies:Company[];select?:(id:string)=>void}){
 return <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-[#143d1a] text-white"><tr>{["Opportunity","Contractor","Service","Requested","Status","Compensation"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead>
 <tbody>{rows.map(o=><tr key={o.id} className="border-t hover:bg-neutral-50"><td className="p-3"><b>{o.opportunity_number}</b>{select
   ?<button type="button" className="ml-2 font-bold text-[#143d1a] underline" aria-label={`Review ${o.opportunity_number}`} onClick={()=>select(o.id)}>Review</button>
   :<Link className="ml-2 font-bold text-[#143d1a] underline" href={`/contractors/${matchesOpportunityView(o,"opportunities")?"opportunities":"jobs"}?opportunityId=${encodeURIComponent(o.id)}`}>Review</Link>}{o.property_name&&<span className="block">{o.property_name}</span>}</td><td className="p-3">{companies.find(x=>x.id===o.company_id)?.name}</td><td className="p-3">{o.service_type}</td><td className="p-3">{o.requested_date}</td><td className="p-3">{o.status}</td><td className="p-3">{currency(o.agreed_amount??o.proposed_amount)}</td></tr>)}</tbody></table>
 {!rows.length&&<p className="p-5 text-sm text-neutral-500">No opportunities match these filters.</p>}</div>
}

function ScopeAttachmentUpload({ companyId, opportunityId, refresh }: {
 companyId: string;
 opportunityId: string;
 refresh: () => Promise<void>;
}) {
 const picker = useRef<HTMLInputElement>(null);
 const [uploading, setUploading] = useState(false);
 const [error, setError] = useState("");
 const [notice, setNotice] = useState("");

 async function upload(file: File) {
  setUploading(true);
  setError("");
  setNotice("");
  try {
   const maxBytes = 4 * 1024 * 1024;
   const attachment = file.size > maxBytes && file.type.startsWith("image/")
    ? await import("@/lib/services/photoStorage").then(module => module.prepareOperationalPhoto(file)).catch(() => file)
    : file;
   if (!attachment.size || attachment.size > maxBytes) {
    throw new Error("Choose a PDF or photo up to 4 MB.");
   }

   const form = new FormData();
   form.set("file", attachment);
   form.set("companyId", companyId);
   form.set("opportunityId", opportunityId);
   form.set("category", attachment.type.startsWith("image/") ? "Photo" : "Scope");
   const response = await fetch("/api/contractors/files", { method: "POST", body: form });
   const result = await response.json().catch(() => null);
   if (!response.ok || !result?.documentId) {
    throw new Error(result?.error || "The attachment could not be uploaded. Try again.");
   }
   setNotice(`${file.name} uploaded.`);
   await refresh().catch(() => setNotice(`${file.name} uploaded. Reopen the opportunity to see the attachment.`));
  } catch (cause) {
   setError(cause instanceof Error ? cause.message : "The attachment could not be uploaded. Try again.");
  } finally {
   setUploading(false);
  }
 }

 return <section className="mt-5 space-y-2">
  <h3 className="font-bold">Scope documents and photos</h3>
  <input ref={picker} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
   onChange={event => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) void upload(file);
   }}/>
  <button type="button" className={secondary} disabled={uploading} onClick={() => picker.current?.click()}>
   {uploading ? "Uploading…" : "Upload attachment"}
  </button>
  <p className="text-xs text-neutral-600">PDF, PNG, JPEG or WebP, up to 4 MB per attachment.</p>
  {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
  {notice && <p role="status" className="text-sm text-[#143d1a]">{notice}</p>}
 </section>;
}
