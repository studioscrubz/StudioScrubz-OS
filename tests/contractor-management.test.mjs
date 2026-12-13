import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const read=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const migration=read("supabase/migrations/20261107160000_contractor_management_foundation.sql");
const activation=read("supabase/migrations/20261107161000_contractor_invitation_job_handoff.sql");
const api=read("app/api/contractors/route.ts"),invites=read("app/api/contractors/invitations/route.ts");
const files=read("app/api/contractors/files/route.ts"),guards=read("lib/contractors/server.ts");
const permissions=read("lib/auth/permissions.ts"),sidebar=read("components/layout/Sidebar.tsx");
test("new relations are RLS-enforced and directly unwritable, including financial approvals",()=>{
 for(const name of ["contractor_companies","contractor_members","contractor_invitations","contractor_opportunities","contractor_offers","contractor_messages","contractor_profitability","contractor_audit_events","contractor_documents","contractor_message_reads","contractor_contact_attempts","contractor_followups","contractor_notification_deliveries"]){
  assert.match(migration,new RegExp("alter table public\\."+name+" enable row level security"));
 }
 assert.match(migration,/revoke all on public\.contractor_companies/);
 assert.match(migration,/public\.contractor_profitability,public\.contractor_audit_events/);
 assert.doesNotMatch(migration,/grant (?:insert|update) on public\.contractor_profitability to authenticated/);
});
test("portal user identity is verified against membership and active company, never user metadata",()=>{
 assert.match(guards,/auth\.getUser\(\)/);
 assert.match(guards,/\.eq\("user_id",user\.id\)/);
 assert.match(guards,/company\.status!=="Active"/);
 assert.match(guards,/if\(staff\)throw/);
 assert.doesNotMatch(guards,/raw_user_meta_data|user_metadata/);
 assert.match(api,/\.eq\("company_id",companyId\)/);
 assert.match(api,/db\.from\("invoices"\)\.select\("id,job_id,invoice_number,status,total,amount_paid,due_date(?:,archived_at)?"\)/);
 assert.doesNotMatch(api,/\.select\(".*gross_pay.*"\).*eq\("company_id"/);
});
test("single-use invitations expire and require matching verified auth email",()=>{
 assert.match(migration,/interval '7 days'/);
 assert.match(invites,/randomBytes\(32\)\.toString\("hex"\)/);
 assert.match(invites,/createHash\("sha256"\)/);
 assert.match(activation,/email_confirmed_at is not null/);
 assert.match(activation,/v_inv\.expires_at<=now\(\)/);
 assert.match(activation,/lower\(v_inv\.invited_email\)<>v_email/);
 assert.match(activation,/for update;/i);
 assert.match(activation,/status='Redeemed'/);
});
test("confirmed terms control acceptance while sending the suggested price requires Master Admin",()=>{
 const advisory=read("supabase/migrations/20261109165517_advisory_contractor_profitability.sql");
 const conversion=advisory.split("-- Applying the calculated price")[0];
 const accept=api.slice(api.indexOf('if(action==="accept"||action==="decline")'),api.indexOf('if(action==="retryJobConversion")'));
 assert.match(api,/calculateProfitability\(/);
 assert.match(accept,/!opp\.partner_confirmed_at/);
 assert.doesNotMatch(accept,/contractor_profitability|override_approved_by/);
 assert.match(conversion,/v_op\.linked_job_id is not null then return v_op\.linked_job_id/);
 assert.match(conversion,/v_op\.partner_confirmed_at is null/);
 assert.match(conversion,/insert into public\.jobs/);
 assert.doesNotMatch(conversion,/contractor_profitability/);
 assert.match(api,/if\(action==="offerProfitabilityPrice"\)\{\s*requireMaster\(ctx\)/);
 assert.match(advisory,/is_active and role='Master Admin'/);
 assert.match(advisory,/p_expected_assessed_at is distinct from v_pr.updated_at/);
 assert.match(advisory,/record_contractor_offer\(v_op.id,v_actor,v_pr.minimum_price/);
});
test("existing employee roles do not inherit contractor access, and external portal is separate",()=>{
 assert.match(permissions,/"contractors.view", "contractors.manage"/);
 assert.match(permissions,/Manager: new Set\(\[[\s\S]*"contractors.view", "contractors.manage"/);
 assert.match(permissions,/\["\/contractors", "contractors.view"\]/);
 assert.match(sidebar,/label: "Contractors"[\s\S]*label: "Contractor Dashboard"/);
 assert.match(sidebar,/label: "Contractor Communications"[^\n]*\n\s*\{ label: "Invitations & Access", href: "\/contractors\/invitations"[^\n]*permission: "contractors.manage"/);
 assert.match(read("components/contractors/ContractorManagement.tsx"),/canManagePortalAccess&&[\s\S]*?<Panel title="Manage portal access">[\s\S]*?Invitations &amp; Access/);
 assert.match(read("app/(workspace)/contractors/invitations/page.tsx"),/redirect\("\/contractors\/companies#manage-portal-access"\)/);
});
test("attachments require exact file signatures, private storage and authorized downloads",()=>{
 assert.match(files,/const BUCKET="contractor-private"/);
 assert.match(files,/Object\.keys\(mimes\)\.find\(type=>magic\(bytes,type\)\)/);
 assert.match(files,/Object\.hasOwn\(mimes,uploaded\.type\)&&uploaded\.type!==mime/);
 assert.match(files,/contentType:mime/);
 assert.match(files,/download\(document\.storage_path\)/);
 assert.match(files,/document\.company_id!==ctx\.companyId/);
 assert.match(files,/\.eq\("company_id",companyId\)/);
});

test("company administrator tax files and quality-reviewed financial outputs stay company scoped",()=>{
 const upload=read("app/api/contractors/files/route.ts");
 const photos=read("app/api/contractors/completion-photos/route.ts");
 assert.match(upload,/ctx\.role!=="Company Admin"&&document\.category==="Tax"/);
 assert.match(upload,/category==="Tax"&&ctx\.role!=="Company Admin"/);
 assert.match(api,/ctx\.role==="Company Admin"\?documents\.data/);
 assert.match(api,/approvedJobIds\.length\?db\.from\("invoices"\)/);
 assert.match(api,/action==="approveQuality"/);
 assert.match(api,/action==="invoiceJob"/);
 assert.match(api,/create_completed_job_invoice/);
 assert.match(api,/action==="setMemberAccess"/);
 assert.match(api,/action==="sendPaymentReminder"/);
 assert.match(photos,/!op\.quality_approved_at/);
 assert.match(photos,/\.eq\("customer_visible",true\)/);
 assert.match(photos,/\.eq\("job_id",jobId\)\.in\("invoice_id"/);
 assert.match(photos,/\.download\(photo\.storage_path\)\.asStream\(\)/);
});
test("contractor opportunities are idempotent and use existing guarded crew assignment",()=>{
 const portal=read("components/contractors/ContractorPortal.tsx");
 const assignment=read("components/contractors/ContractorJobAssignment.tsx");
 assert.match(portal,/externalReference:submissionKey/);
 assert.match(api,/const externalRef=importing[\s\S]*?:uuid\(input\.externalReference\)/);
 assert.match(assignment,/assignJobWorker\(/);
 assert.match(assignment,/findCrewConflicts/);
 assert.match(assignment,/findIndividualTechConflicts/);
 assert.match(assignment,/getActiveCrews\(/);
});

test("contractor communications record unread receipts, contact attempts and due follow-ups",()=>{
 assert.match(api,/action==="markMessagesRead"/);
 assert.match(api,/action==="logContactAttempt"/);
 assert.match(api,/action==="createFollowup"/);
 assert.match(api,/action==="resolveFollowup"/);
 assert.match(api,/\.match\(thread\)\.eq\("sender_side"/);
 assert.match(api,/read_at:new Date\(\)\.toISOString\(\)/);
 assert.match(migration,/create table public\.contractor_contact_attempts/);
 assert.match(migration,/create table public\.contractor_followups/);
});

test("scheduled contractor reminders are secret-protected and idempotently receipt-tracked",()=>{
 const cron=read("app/api/contractors/reminders/route.ts");
 const config=read("vercel.json");
 assert.match(cron,/process\.env\.CRON_SECRET/);
 assert.match(cron,/request\.headers\.get\("authorization"\)/);
 assert.match(cron,/event_key:event\.key/);
 assert.match(cron,/insertError\.code==="23505"/);
 assert.match(cron,/status:"Sent",provider_message_id:sent\.id/);
 assert.match(cron,/\.lt\("due_date",today\)/);
 assert.match(cron,/outstanding<=0/);
 assert.match(cron,/operations-digest/);
 assert.match(migration,/create table public\.contractor_notification_deliveries/);
 assert.match(config,/\/api\/contractors\/reminders/);
});

test("partner hostname is isolated from the employee application and uses canonical authentication links",()=>{
 const proxy=read("proxy.ts");
 const login=read("components/contractors/ContractorLogin.tsx");
 const activationUi=read("components/contractors/ContractorActivate.tsx");
 assert.match(proxy,/isPartnerHost\(hostname\)/);
 assert.match(proxy,/pathname === "\/"\) return updateSession\(request, \{ partnerEntry: true \}\)/);
 assert.match(proxy,/destination\.pathname = \`\/contractor\$\{pathname\}\`/);
 assert.match(proxy,/"\/api\/contractors\/completion-photos"\]\.includes\(pathname\)/);
 assert.match(guards,/isPartnerHost\(\(await headers\(\)\)\.get\("host"\)\)/);
 assert.match(read("lib/supabase/proxy.ts"),/authenticated \? "\/contractor" : "\/contractor\/login"/);
 assert.match(proxy,/new NextResponse\("Not Found", \{ status: 404 \}\)/);
 assert.match(invites,/https:\/\/partners\.studioscrubz\.com/);
 assert.match(login,/https:\/\/partners\.studioscrubz\.com/);
 assert.match(activationUi,/https:\/\/partners\.studioscrubz\.com/);
 assert.match(activationUi,/\/contractor\/activate#token=/);
 assert.match(activationUi,/new URLSearchParams\(callback\.hash\.slice\(1\)\)/);
 assert.match(read("components/contractors/ContractorResetPassword.tsx"),/event === "PASSWORD_RECOVERY"/);
 assert.doesNotMatch(login,/https:\/\/app\.studioscrubz\.com\/login/);
});


test("activation reuses the confirmed browser session before offering password entry",()=>{
 const activate=read("components/contractors/ContractorActivate.tsx");
 assert.match(activate,/const session=getSupabaseClient\(\)\.auth\.getSession\(\)/);
 assert.match(activate,/await session;[\s\S]*?current\?\.user\.email_confirmed_at[\s\S]*?promise:redeem\(invitationToken\)/);
 assert.match(activate,/router\.replace\(contractorPage\("\/"\)\)/);
 assert.match(activate,/signInWithPassword/);
});


test("partner profile updates and private messages use the server identity",()=>{
 const portal=read("components/contractors/ContractorPortal.tsx");
 const management=read("components/contractors/ContractorManagement.tsx");
 const privacy=read("supabase/migrations/20261107192154_contractor_private_messages.sql");
 const profile=api.slice(api.indexOf('if(action==="updateCompany")'),api.indexOf('if(action==="submitOpportunity")'));
 assert.match(profile,/ctx\.type==="internal"\?uuid\(input\.companyId\):ctx\.companyId/);
 assert.match(profile,/if\(ctx\.type==="internal"\)\{[\s\S]*?if\(input\.payment_terms/);
 assert.doesNotMatch(profile,/Company administrator access required/);
 assert.match(api,/ctx\.type==="partner"\?ctx\.userId:uuid\(input\.partnerUserId\)/);
 assert.match(api,/\.eq\("partner_user_id",ctx\.userId\)\.eq\("manager_user_id",manager\.id\)/);
 assert.match(api,/manager\.id!==ctx\.userId/);
 assert.match(api,/\.eq\("manager_user_id",ctx\.userId\)\.in\("company_id",managedCompanies\)/);
 assert.doesNotMatch(api,/\.from\("contractor_messages"\)/);
 assert.doesNotMatch(portal+management,/Company-wide (?:messages|conversation)/i);
 assert.match(privacy,/revoke all on public\.contractor_private_messages from public,anon,authenticated/);
});

test("contractor job options validate catalog selections and preserve scope through job handoff",()=>{
 const portal=read("components/contractors/ContractorPortal.tsx");
 assert.match(portal,/Service type<select/);
 assert.match(portal,/Property condition<select/);
 assert.match(portal,/<JobCheckboxes label="Scope of work"/);
 assert.match(portal,/<JobCheckboxes label="Add-ons"/);
 assert.match(api,/publicCatalog\(await loadAuthoritativeCatalog\(\)\)/);
 assert.match(api,/validatedSelections\(input\.addons\?\?\[\],service\.addons,"add-on"\)/);
 assert.match(api,/Requested add-ons: \$\{addons\.join/);
 assert.match(api,/scope_of_work:required\(scope,"scope of work"/);
 assert.match(activation,/v_op\.final_scope/);
});

test("contractor requests require a residential name and use a guarded revision update",()=>{
 const portal=read("components/contractors/ContractorPortal.tsx");
 const review=read("supabase/migrations/20261107200058_contractor_request_review.sql");
 const attention=read("lib/services/attention.ts");
 assert.match(api,/required\(input\.propertyName,"residential customer or property name"/);
 assert.match(api,/\.eq\("submitted_by",ctx\.userId\)[\s\S]*?\.eq\("updated_at",editing\.updated_at\)[\s\S]*?\.is\("linked_job_id",null\)/);
 assert.match(portal,/x\.property_name\?\?x\.property_address[\s\S]*?x\.opportunity_number/);
 assert.match(review,/new\.request_property_id:=private\.save_contractor_request_property\(new\)/);
 assert.match(review,/v_pr\.request_revision<>v_op\.request_revision/);
 assert.match(attention,/get_my_contractor_request_reviews/);
});

test("contractors can withdraw only their own unlocked requests and preserve the OS record",()=>{
 const portal=read("components/contractors/ContractorPortal.tsx");
 const withdrawal=api.split('if(action==="cancelOpportunity"&&ctx.type==="partner"){')[1]
  .split('if(action==="cancelOpportunity"||')[0];
 assert.match(withdrawal,/partnerOpportunity\(ctx,uuid\(input\.opportunityId\)\)/);
 assert.match(withdrawal,/opp\.submitted_by!==ctx\.userId/);
 assert.match(withdrawal,/input\.updatedAt!==opp\.updated_at/);
 assert.match(withdrawal,/\.update\(\{status:"Cancelled",cancelled_at:now,updated_at:now\}\)/);
 assert.match(withdrawal,/\.eq\("company_id",ctx\.companyId\)\.eq\("submitted_by",ctx\.userId\)[\s\S]*?\.eq\("updated_at",opp\.updated_at\)\.in\("status",editableContractorRequestStatuses\)[\s\S]*?\.is\("linked_job_id",null\)\.is\("internal_confirmed_at",null\)/);
 assert.match(api,/\.or\("status\.neq\.Cancelled,linked_job_id\.not\.is\.null"\)/);
 assert.match(portal,/\{canEdit&&[\s\S]*?window\.confirm[\s\S]*?Delete request<\/button>/);
});

test("upcoming contractor jobs use OS bookings and are scoped to the authenticated company's client",()=>{
 const portal=read("components/contractors/ContractorPortal.tsx");
 const management=read("components/contractors/ContractorManagement.tsx");
 assert.match(api,/\.in\("client_id",clientIds\)[\s\S]*?\.is\("archived_at",null\)\.in\("status",contractorScheduledJobStatuses\)\.gte\("scheduled_date",today\)/);
 assert.match(api,/assigned_manager_id:managerId,client_id:clientId[\s\S]*?upcomingContractorJobs\(db,clientId\?\[clientId\]:\[\]\)/);
 assert.match(api,/linkedProperty\?\.client_id===row\.client_id/);
 assert.match(management,/"Upcoming contractor jobs",data\?\.upcomingJobs\?\.length/);
 assert.match(portal,/<PortalPanel title="Upcoming jobs">[\s\S]*?data\.upcomingJobs\?\.length/);
});

test("portal invoice history is scoped by the linked Accounts client and preserves contractor quality gates",()=>{
 const portal=read("components/contractors/ContractorPortal.tsx");
 assert.match(api,/\.eq\("client_id",clientId\)\.is\("archived_at",null\)\.not\("status","in","\(Draft,Cancelled,Archived\)"\)/);
 const invoiceHistory=api.slice(api.indexOf("async function contractorInvoiceHistory"),api.indexOf("async function completedContractorJobs"));
 assert.match(invoiceHistory,/job_lines:invoice_job_lines\(job_id\)/);
 assert.match(invoiceHistory,/review\.company_id!==companyId[\s\S]*?linkedJobs\.some\(id=>id&&otherCompanyJobs\.has\(id\)\)\)continue/);
 assert.match(invoiceHistory,/invoice\.status!=="Paid"&&linkedJobs\.some\(id=>id&&jobsAwaitingQualityReview\.has\(id\)\)\)continue/);
 assert.match(api,/contractorInvoiceHistory\(db,companyId,clientId\)/);
 assert.match(portal,/<PortalPanel title="Invoice history">[\s\S]*?invoiceHistory\.length/);
});

test("staff text invitations return a prepared link before email delivery",()=>{
 const management=read("components/contractors/ContractorManagement.tsx");
 assert.match(invites,/ctx\.type==="partner"&&\(ctx\.role!=="Company Admin"\|\|action!=="invite"\)/);
 assert.match(invites,/if\(textOnly\)return noCache\(\{[^\n]*activationUrl\}\);[\s\S]*?sent=await sendResendEmail/);
 assert.match(management,/invite\("text",\{companyId,email:inviteEmail\},smsPhone\)/);
 assert.doesNotMatch(management,/Email &amp; text invitation/);
});

test("completed portal jobs use the active linked client and exclude foreign assignments",()=>{
 const query=api.slice(api.indexOf("async function completedContractorJobs"),api.indexOf("async function completedContractorJobCounts"));
 assert.match(query,/\.eq\("client_id",clientId\).*\.eq\("client.status","Active"\)/);
 assert.match(query,/\.eq\("status","Completed"\)\.is\("archived_at",null\)/);
 assert.match(query,/\.neq\("company_id",companyId\)[\s\S]*?blockedJobs\.has\(job\.id\)/);
 assert.match(api,/completedContractorJobs\(db,companyId,clientId\),/);
 const portal=read("components/contractors/ContractorPortal.tsx");
 assert.match(portal,/<PortalPanel title="Completed jobs">[\s\S]*?job\.client_name[\s\S]*?job\.job_number/);
});

test("portal confirms the submitted terms in one step and opens the saved request",()=>{
 const portal=read("components/contractors/ContractorPortal.tsx");
 const route=read("app/api/contractors/route.ts");
 assert.match(portal,/confirmedSubmission:true/);
 assert.match(portal,/resetJobForm\(\);\s*openRequest\(id\)/);
 assert.match(portal,/onClick=\{\(\)=>openRequest\(x\.id\)\}/);
 assert.match(portal,/chosen&&<PortalPanel title=\{chosen.opportunity_number\}/);
 assert.match(route,/confirmedSubmission=!importing&&input.confirmedSubmission===true/);
 assert.match(route,/status:"Awaiting Approval",final_scope:values.scope_of_work,agreed_amount:proposed,partner_confirmed_at/);
});

test("portal scope decisions resolve only sent changes belonging to the selected partner job",()=>{
 const route=read("app/api/contractors/route.ts");
 const handler=route.slice(route.indexOf('if(action==="decideScopeChange")'),route.indexOf('if(action==="declineCounteroffer")'));
 assert.match(handler,/requirePartner\(ctx\)/);
 assert.match(handler,/partnerOpportunity\(ctx,uuid\(input.opportunityId\)\)/);
 assert.match(handler,/eq\("job_id",opp.linked_job_id\)/);
 assert.match(handler,/change.status!=="Sent"/);
 assert.match(handler,/session.rpc\("decide_change_request_by_token"/);
});

test("OS review stays closed until a request is selected or opened from a review link",()=>{
 const management=read("components/contractors/ContractorManagement.tsx");
 assert.doesNotMatch(management,/visible\[0\]\?\.id/);
 assert.match(management,/setOpportunityId\(current=>openLinkedReview&&requested\?requested.id:visible.some/);
 assert.match(management,/onClick=\{\(\)=>select\(o.id\)\}>Review/);
 assert.match(management,/onClick=\{\(\)=>setOpportunityId\(""\)\}>Close review/);
});

test("contractor Manage opens from the directory independently of the invitation company",()=>{
 const management=read("components/contractors/ContractorManagement.tsx");
 assert.match(management,/managedCompanyId,setManagedCompanyId\]=useState\(""\)/);
 assert.match(management,/view==="companies"\?managedCompanyId:companyId/);
 assert.match(management,/setManagedCompanyId\(entry.companyId\)/);
 assert.match(management,/setManagedCompanyId\(""\)\}>Close manage panel/);
});
