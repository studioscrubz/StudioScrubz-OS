import "server-only";
import { loadApplicationAttention } from "@/lib/attention/applications";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { buildAttentionItems, type AttentionRuleInput } from "@/lib/services/attention";
import type { UserProfile } from "@/types/auth";
import type { JobWithRelations } from "@/types/job";
import type { EquipmentResponsibilityAttention } from "@/lib/services/equipmentAccountability";
import type { TimeOffNotification } from "@/lib/services/timeOff";
import type { RestockRequest } from "@/lib/services/inventory";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;
type ContractorPushRequest = NonNullable<AttentionRuleInput["contractorRequestReviews"]>[number] & {
  manager_id: string | null;
  company: { assigned_manager_id: string | null };
};
type Snapshot = Omit<AttentionRuleInput, "profile" | "states" | "jobRouteIds" | "agreementProposalIds" | "contractJobIds"> & {
  states: AttentionRuleInput["states"];
  contractorPushRequests: ContractorPushRequest[];
  agreementProposalIds: Array<string | null>;
  contractJobIds: Set<string>;
  crewIdsByEmployee: Map<string, Set<string>>;
  jobIdsByEmployee: Map<string, Set<string>>;
  eventAttendees: Array<{ employee_id: string; invited_at: string; event: { id: string; title: string; starts_at: string; location: string | null; status: string } | null }>;
};

export async function loadAttentionServerSnapshot(db: AdminClient, now = new Date()): Promise<Snapshot> {
  const inventoryClient = db as unknown as { from: (table: string) => { select: (fields: string) => PromiseLike<{ data: RestockRequest[] | null; error: { message: string } | null }> } };
  const inventoryRequestPromise = query(inventoryClient.from("technician_restock_requests").select("*"));
  const [estimates, jobs, walkthroughs, proposals, agreements, invoices, communications, timeEntries, states, settings, crewMembers, crews, occurrences, invoiceLines, fieldDiscoveries, changeRequestDecisions, porterNotifications, laborThresholdEvents, eventAttendees, equipmentResponsibilityTasks, timeOffNotifications, jobAssignmentEvents, contractorPushRequests, applicationAlerts, equipmentPreparationNotifications] = await Promise.all([
    query(db.from("estimates").select("*, client:clients!estimates_client_id_fkey(*), property:properties!estimates_property_id_fkey(*)")),
    query(db.from("jobs").select("*, proposal:proposals!jobs_proposal_id_fkey(*), client:clients!jobs_client_id_fkey(*), property:properties!jobs_property_id_fkey(*)")),
    query(db.from("walkthroughs").select("*, client:clients!walkthroughs_client_id_fkey(*), property:properties!walkthroughs_property_id_fkey(*), estimate:estimates!walkthroughs_estimate_id_fkey(*)")),
    query(db.from("proposals").select("*, client:clients!proposals_client_id_fkey(*), property:properties!proposals_property_id_fkey(*), estimate:estimates!proposals_estimate_id_fkey(*), walkthrough:walkthroughs!proposals_walkthrough_id_fkey(*)")),
    query(db.from("service_agreements").select("*, client:clients!service_agreements_client_id_fkey(*), property:properties!service_agreements_property_id_fkey(*), proposal:proposals!service_agreements_proposal_id_fkey(*), crew:crews!service_agreements_assigned_crew_id_fkey(*)").is("archived_at", null)),
    query(db.from("invoices").select("*, job_lines:invoice_job_lines(*), job:jobs!invoices_job_id_fkey(*), agreement:service_agreements!invoices_service_agreement_id_fkey(*), proposal:proposals!invoices_proposal_id_fkey(*), client:clients!invoices_client_id_fkey(*), property:properties!invoices_property_id_fkey(*)")),
    query(db.from("client_communications").select("*").is("archived_at", null)),
    query(db.from("time_entries").select("*, employee:employees!time_entries_employee_id_fkey(*), job:jobs!time_entries_job_id_fkey(*), crew:crews!time_entries_crew_id_fkey(*)").eq("status", "Open").not("job_id", "is", null).is("clock_out", null).is("archived_at", null)),
    query(db.from("attention_item_states").select("*")),
    query(db.from("business_settings").select("timezone").limit(1)),
    query(db.from("job_crew_technicians").select("*")),
    query(db.from("crews").select("id,crew_lead_id").is("archived_at", null)),
    query(db.from("service_occurrences").select("job_id,agreement:service_agreements!service_occurrences_agreement_id_fkey(billing_type)")),
    query(db.from("invoice_job_lines").select("job_id")),
    query(db.from("field_discoveries").select("id,job_id,status,created_at").eq("status", "Open")),
    query(db.from("change_requests").select("id,job_id,status,decided_at").in("status", ["Approved", "Declined"]).not("decided_at", "is", null)),
    query(db.from("porter_notification_events").select("*").lte("available_at", now.toISOString()).is("cancelled_at", null)),
    query(db.from("job_labor_threshold_events").select("*").order("crossed_at", { ascending: false })),
    query(db.from("internal_schedule_event_attendees").select("employee_id,invited_at,event:internal_schedule_events(id,title,starts_at,location,status)")),
    query(db.from("job_equipment_responsibility_tasks").select("id,job_id,crew_id,crew_lead_employee_id,responsible_employee_id,status,revision,assigned_at,created_at,updated_at,job:jobs!job_equipment_responsibility_tasks_job_id_fkey(job_number)")),
    query(db.from("employee_time_off_notifications").select("id,request_id,recipient_user_id,event_type,request_revision,created_at,request:employee_time_off_requests!employee_time_off_notifications_request_id_fkey(status,start_date,end_date,employee:employees!employee_time_off_requests_employee_id_fkey(first_name,last_name,preferred_name))").is("cancelled_at", null)),
    query(db.from("job_assignment_events").select("*").gte("created_at",new Date(now.getTime()-30*86400000).toISOString())),
    query(db.from("contractor_opportunities").select("id,opportunity_number,property_name,service_type,request_revision,status,updated_at,manager_id,company:contractor_companies!inner(assigned_manager_id,status)")
      .eq("company.status","Active").is("linked_job_id",null).is("internal_confirmed_at",null)
      .eq("request_revision",0).in("status",["New Opportunity","Awaiting Approval"]).order("updated_at",{ascending:false}).limit(100)),
    loadApplicationAttention(db),
    query(db.from("equipment_preparation_notifications").select("id,recipient_user_id,work_date,created_at")
      .gte("created_at", new Date(now.getTime() - 30 * 86400000).toISOString())),
  ]);
  const crewIdsByEmployee = new Map<string, Set<string>>();
  const jobIdsByEmployee=new Map<string,Set<string>>();
  for (const member of crewMembers as Array<{job_id:string; employee_id:string}>) addCrew(jobIdsByEmployee,member.employee_id,member.job_id);
  for (const crew of crews as Array<{ id: string; crew_lead_id: string | null }>) if (crew.crew_lead_id) addCrew(crewIdsByEmployee, crew.crew_lead_id, crew.id);
  const contractJobIds = new Set((occurrences as Array<{ job_id: string | null; agreement: { billing_type: string } | null }>).filter((row) => row.job_id && row.agreement?.billing_type !== "Per Visit").map((row) => row.job_id!));
  const financiallyResolvedJobIds = [...new Set([
    ...(invoices as Array<{ job_id: string | null; status: string }>).filter((row) => row.job_id && !["Cancelled", "Archived"].includes(row.status)).map((row) => row.job_id!),
    ...(invoiceLines as Array<{ job_id: string }>).map((row) => row.job_id), ...contractJobIds,
  ])];
  const inventoryRequests = await inventoryRequestPromise;
  const responsibilityTasks=(equipmentResponsibilityTasks as Array<Omit<EquipmentResponsibilityAttention,"task_id"|"job_number">&{id:string;job:{job_number:string}|null}>).map(row=>({task_id:row.id,job_id:row.job_id,job_number:row.job?.job_number??"Job",crew_id:row.crew_id,crew_lead_employee_id:row.crew_lead_employee_id,responsible_employee_id:row.responsible_employee_id,status:row.status,revision:row.revision,assigned_at:row.assigned_at,created_at:row.created_at,updated_at:row.updated_at}));
  const timeOffRows=(timeOffNotifications as Array<{id:string;request_id:string;recipient_user_id:string;event_type:TimeOffNotification["event_type"];request_revision:number;created_at:string;request:{status:string;start_date:string;end_date:string;employee:{first_name:string;last_name:string;preferred_name:string|null}|null}|null}>).flatMap(row=>row.request?[{id:row.id,request_id:row.request_id,recipient_user_id:row.recipient_user_id,event_type:row.event_type,request_revision:row.request_revision,created_at:row.created_at,status:row.request.status,start_date:row.request.start_date,end_date:row.request.end_date,employee_name:row.request.employee?.preferred_name||`${row.request.employee?.first_name??""} ${row.request.employee?.last_name??""}`.trim()||"Employee"}]:[]);
  return { inventoryRequests, applicationAlerts, equipmentPreparationNotifications, jobAssignmentEvents, jobIdsByEmployee, contractorPushRequests, equipmentResponsibilityTasks:responsibilityTasks,timeOffNotifications:timeOffRows,eventAttendees, porterNotifications: (porterNotifications as AttentionRuleInput["porterNotifications"])?.filter((event) => !event.expires_at || Date.parse(event.expires_at) > now.getTime()), laborThresholdEvents, fieldDiscoveries, changeRequestDecisions, estimates, jobs, walkthroughs, proposals, agreements, invoices, financiallyResolvedJobIds, communications, timeEntries, states, timezone: (settings[0] as { timezone?: string | null } | undefined)?.timezone ?? null, agreementProposalIds: (agreements as Array<{ proposal_id: string | null }>).map((row) => row.proposal_id), contractJobIds, crewIdsByEmployee, now } as unknown as Snapshot;
}

export function attentionItemsForProfile(profile: UserProfile, snapshot: Snapshot, activeOperationsManagerIds: ReadonlySet<string>) {
  if (!hasPermission(profile, "attention.view")) return [];
  const management = ["Master Admin", "Administrator", "Manager"].includes(profile.role);
  const crewIds = profile.employee_id ? snapshot.crewIdsByEmployee.get(profile.employee_id) ?? new Set<string>() : new Set<string>();
  const visibleJobs = hasPermission(profile, "jobs.view")
    ? snapshot.jobs.filter((job) => management || Boolean(profile.employee_id && job.assigned_employee_id === profile.employee_id) || Boolean(job.assigned_crew_id && crewIds.has(job.assigned_crew_id)) || Boolean(profile.employee_id && snapshot.jobIdsByEmployee.get(profile.employee_id)?.has(job.id))).map((job) => profile.role === "Master Admin" ? job : operationalJob(job)) : [];
  const visibleTimeEntries = hasPermission(profile, "timeClock.view") ? snapshot.timeEntries.filter((entry) => management || entry.employee_id === profile.employee_id || Boolean(entry.crew_id && crewIds.has(entry.crew_id))) : [];
  const input: AttentionRuleInput = {
    applicationAlerts: snapshot.applicationAlerts,
    equipmentPreparationNotifications: snapshot.equipmentPreparationNotifications,
    inventoryRequests: hasPermission(profile, "inventory.manage") ? snapshot.inventoryRequests : [],
    jobAssignmentEvents:(snapshot.jobAssignmentEvents??[]).filter(event=>event.recipient_user_id===profile.id),
    profile,
    contractorRequestReviews: snapshot.contractorPushRequests.filter(request => {
      const managerId = request.manager_id ?? request.company.assigned_manager_id;
      return profile.role === "Master Admin" || profile.role === "Administrator"
        || Boolean(managerId && profile.id === managerId && activeOperationsManagerIds.has(managerId));
    }).map(request => ({ ...request, status: "New Opportunity" })),
    equipmentResponsibilityTasks:(snapshot.equipmentResponsibilityTasks??[]).filter(task=>task.crew_lead_employee_id===profile.employee_id||task.responsible_employee_id===profile.employee_id),
    timeOffNotifications:(snapshot.timeOffNotifications??[]).filter(notification=>notification.recipient_user_id===profile.id),
    assignedOperationalJobIds: profile.role === "Manager"
      ? visibleJobs.filter(job => Boolean(profile.employee_id && (
          job.assigned_employee_id === profile.employee_id ||
          (job.assigned_crew_id && crewIds.has(job.assigned_crew_id))
        ))).map(job => job.id)
      : undefined,
    assignedEvents: profile.employee_id ? snapshot.eventAttendees.filter(row => row.employee_id === profile.employee_id && row.event?.status === "Scheduled").map(row => ({ id: row.event!.id, title: row.event!.title, startsAt: row.event!.starts_at, location: row.event!.location, invitedAt: row.invited_at })) : [],
    porterNotifications: (snapshot.porterNotifications ?? []).filter((event) => event.recipient_user_id === profile.id),
    laborThresholdEvents: snapshot.laborThresholdEvents,
    assignedWalkthroughs: hasPermission(profile, "walkthroughs.field") && profile.employee_id
      ? snapshot.walkthroughs.filter(row => row.status === "Scheduled" && !row.archived_at && row.assigned_employee_id === profile.employee_id && row.walkthrough_date && row.walkthrough_time)
        .map(row => ({ id: row.id, employeeId: profile.employee_id!, date: row.walkthrough_date!, time: row.walkthrough_time }))
      : [],
    estimates: hasPermission(profile, "estimates.view") ? snapshot.estimates : [],
    jobs: visibleJobs,
    fieldDiscoveries: management ? (snapshot.fieldDiscoveries ?? []).filter(row => visibleJobs.some(job => job.id === row.job_id)) : [],
    changeRequestDecisions: profile.employee_id && ["Manager", "Crew Lead", "Scrub Technician"].includes(profile.role)
      ? (snapshot.changeRequestDecisions ?? []).filter(row => visibleJobs.some(job =>
          job.id === row.job_id && (profile.role !== "Manager" ||
            job.assigned_employee_id === profile.employee_id ||
            Boolean(job.assigned_crew_id && crewIds.has(job.assigned_crew_id)))
        )) : [],
    walkthroughs: hasPermission(profile, "walkthroughs.view") ? snapshot.walkthroughs : [],
    proposals: hasPermission(profile, "proposals.view") ? snapshot.proposals : [],
    agreements: hasPermission(profile, "agreements.view") ? snapshot.agreements : [],
    invoices: hasPermission(profile, "invoices.view") ? snapshot.invoices : [],
    financiallyResolvedJobIds: hasPermission(profile, "jobs.view") && hasPermission(profile, "invoices.view") ? snapshot.financiallyResolvedJobIds : [],
    communications: hasPermission(profile, "communications.view") ? snapshot.communications : [],
    timeEntries: visibleTimeEntries,
    states: snapshot.states.filter((state) => state.user_id === profile.id), timezone: snapshot.timezone,
    jobRouteIds: visibleJobs.map((job) => job.proposal_id).filter((id): id is string => Boolean(id)),
    agreementProposalIds: hasPermission(profile, "agreements.view") ? snapshot.agreementProposalIds : [],
    contractJobIds: snapshot.contractJobIds, now: snapshot.now,
  };
  const items = buildAttentionItems(input, "Active").items;
  if (hasPermission(profile, "contractors.view")) return items;
  return items.map(item => item.category === "Contractor Requests" ? { ...item, action_url: "/attention" } : item);
}

async function query(builder: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) { const { data, error } = await builder; if (error) throw new Error(`Attention push source query failed: ${error.message}`); return data ?? []; }
function addCrew(map: Map<string, Set<string>>, employeeId: string, crewId: string) { const ids = map.get(employeeId) ?? new Set<string>(); ids.add(crewId); map.set(employeeId, ids); }
function operationalJob(job: JobWithRelations): JobWithRelations { return { ...job, price: null, deposit: null, balance: null, labor_hours: null, recommended_crew_size: null, photos: [], financials_available: false, proposal: null, client: null, property: null }; }
