import { notifyJobProgressChanged } from "@/lib/attentionEvents";
import { formatJobServiceAddress } from "@/types/job";
import {appointmentConflict} from "@/lib/scheduling/travelBuffer";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  CrewConflict,
  Job,
  JobStatus,
  JobUpdate,
  JobWithRelations,
  DirectJobInput,
  JobClockInResult,
  JobClockState,
  JobLiveLaborBurn,
  JobWorkerTarget,
  EligibleJobTech,
} from "@/types/job";
import type { CrewWithRelations } from "@/types/crew";
import { getCurrentProfile } from "@/lib/services/auth";
import { canPermanentlyDelete, hasPermission, isMasterAdmin } from "@/lib/auth/permissions";
import { getTimeEntriesForJob } from "@/lib/services/timeEntries";
import type { Invoice } from "@/types/invoice";
import { notifyAttentionRefresh } from "@/lib/attentionEvents";
import { requestPendingJobCalendarSync } from "@/lib/google-calendar/client";
import { requestImmediateAttentionPush } from "@/lib/push/client";

type SalesScheduleRpcClient = {
  rpc: (
    name: "get_sales_schedule_jobs",
    args?: { p_start?: string | null; p_end?: string | null },
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
};

type RestoreCancelledJobRpcClient = {
  rpc: (
    name: "restore_non_archived_cancelled_job",
    args: { p_job_id: string },
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
};

export type JobCompletionResult = {
  job: JobWithRelations;
  invoice: Pick<Invoice, "id" | "invoice_number"> | null;
  invoiceCreated: boolean;
  invoiceSkipped: boolean;
  invoiceError: string | null;
};

export function isJobCompletionResult(value: unknown): value is JobCompletionResult {
  return Boolean(value && typeof value === "object" && "invoiceSkipped" in value);
}

const select =
  "*, proposal:proposals!jobs_proposal_id_fkey(*), client:clients!jobs_client_id_fkey(*), property:properties!jobs_property_id_fkey(*)";
// The ordinary operational list intentionally excludes financially handed-off Jobs.
// Custodians must still be able to open their specific pending sign-out or handoff.
async function getMyEquipmentActionJobs(): Promise<JobWithRelations[]> {
  const client = getSupabaseClient() as unknown as {
    rpc: (name: "get_my_equipment_action_jobs") => Promise<{
      data: Parameters<typeof operationalJob>[0][] | null;
      error: { message: string } | null;
    }>;
  };
  const { data, error } = await client.rpc("get_my_equipment_action_jobs");
  if (error) throw new Error(safeDatabaseMessage(error, "Equipment action Jobs could not be loaded."));
  return (data ?? []).map(operationalJob);
}

export async function getJobs(): Promise<JobWithRelations[]> {
  const [isMaster, actionJobs] = await Promise.all([master(), getMyEquipmentActionJobs()]);
  let visible: JobWithRelations[];
  if (!isMaster) {
    const { data, error } = await getSupabaseClient().rpc("get_operational_jobs", {});
    if (error) throw error;
    visible = data.map(operationalJob);
  } else {
    const { data: ids, error: idsError } = await getSupabaseClient().rpc("get_operational_job_ids", {});
    if (idsError) throw idsError;
    if (!ids.length) visible = [];
    else {
      const result = await getSupabaseClient().from("jobs").select(select).in("id", ids).order("created_at", { ascending: false });
      if (result.error) throw result.error;
      visible = result.data as JobWithRelations[];
    }
  }
  const visibleIds = new Set(visible.map(job => job.id));
  return attachJobRosters(await attachJobServiceAddresses([...visible, ...actionJobs.filter(job => !visibleIds.has(job.id))]));
}
export async function getCalendarJobs(): Promise<JobWithRelations[]> {
  const [current, historyResult] = await Promise.all([
    getScheduleJobs(),
    (getSupabaseClient() as unknown as { rpc: (name: "get_calendar_completed_history") => Promise<{ data: Parameters<typeof operationalJob>[0][] | null; error: { message?: string } | null }> }).rpc("get_calendar_completed_history"),
  ]);
  if (historyResult.error) throw new Error(safeDatabaseMessage(historyResult.error, "Calendar history could not be loaded."));
  const byId = new Map(current.map((job) => [job.id, job]));
  const historicalJobs: JobWithRelations[] = [];
  for (const row of historyResult.data ?? []) {
    const job = operationalJob(row as Parameters<typeof operationalJob>[0]);
    if (!byId.has(job.id)) historicalJobs.push(job);
  }
  return [...current, ...await attachJobServiceAddresses(historicalJobs)];
}
export async function getScheduleJobs(): Promise<JobWithRelations[]> {
  const profile = await getCurrentProfile();
  if (profile?.role !== "Sales") return getJobs();
  if (!hasPermission(profile, "schedule.view")) throw new Error("Schedule access is denied.");
  const { data, error } = await (getSupabaseClient() as unknown as SalesScheduleRpcClient).rpc("get_sales_schedule_jobs", {});
  if (error) throw new Error(safeDatabaseMessage(error, "Schedule jobs could not be loaded."));
  return (data as (Parameters<typeof operationalJob>[0] & { property?: JobWithRelations["property"] })[]).map((row) => ({
    ...operationalJob(row),
    property: row.property ?? null,
  }));
}
export async function getJobsForMileageAssociation(): Promise<JobWithRelations[]> {
  if (!(await master())) throw new Error("Mileage Job association access is denied.");
  const { data, error } = await getSupabaseClient()
    .from("jobs")
    .select(select)
    .is("archived_at", null)
    .neq("status", "Archived")
    .neq("status", "Cancelled")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as JobWithRelations[];
}
export async function getTimeEntryCorrectionJobs(): Promise<JobWithRelations[]> {
  const profile = await getCurrentProfile();
  if (!hasPermission(profile, "employees.manage")) throw new Error("Time correction access is denied.");
  const { data, error } = await getSupabaseClient()
    .from("jobs_operational_safe")
    .select("*")
    .is("archived_at", null)
    .neq("status", "Archived")
    .order("created_at", { ascending: false });
  if (error) throw new Error(safeDatabaseMessage(error, "Jobs for time corrections could not be loaded."));
  return data.map(operationalJob);
}
export async function getJobsForDateRange(
  start: string,
  end: string,
): Promise<JobWithRelations[]> {
  if (!(await master())) {
    const { data, error } = await getSupabaseClient().rpc("get_operational_jobs", { p_start: start, p_end: end });
    if (error) throw error;
    return data.map(operationalJob).filter((job) => !job.archived_at && job.status !== "Archived").sort((a,b)=>(a.scheduled_date??"").localeCompare(b.scheduled_date??"")||(a.start_time??"").localeCompare(b.start_time??""));
  }
  const { data: ids, error: idsError } = await getSupabaseClient().rpc("get_operational_job_ids", { p_start: start, p_end: end });
  if (idsError) throw idsError;
  if (!ids.length) return [];
  const { data, error } = await getSupabaseClient()
    .from("jobs")
    .select(select)
    .in("id", ids)
    .order("scheduled_date")
    .order("start_time");
  if (error) throw error;
  return data as JobWithRelations[];
}
export async function getJobById(id: string): Promise<JobWithRelations> {
  if (!(await master())) {
    const jobs = await getJobs(); const job = jobs.find((row) => row.id === id);
    if (!job) throw new Error("Job not found or access denied."); return attachOccurrenceBilling(job);
  }
  const { data, error } = await getSupabaseClient()
    .from("jobs")
    .select(select)
    .eq("id", id)
    .single();
  if (error) throw error;
  return attachOccurrenceBilling((await attachJobRosters([data as JobWithRelations]))[0]);
}
async function attachOccurrenceBilling(job:JobWithRelations){if(!job.service_occurrence_id)return job;const{data,error}=await getSupabaseClient().from("service_occurrences").select("agreement:service_agreements!service_occurrences_agreement_id_fkey(billing_type,agreement_number)").eq("id",job.service_occurrence_id).maybeSingle();if(error)throw error;return{...job,service_occurrence:data as JobWithRelations["service_occurrence"]}}
export async function getJobForProposal(
  proposalId: string,
): Promise<JobWithRelations | null> {
  if (!(await master())) return (await getJobs()).find((job)=>job.proposal_id===proposalId)??null;
  const { data, error } = await getSupabaseClient()
    .from("jobs")
    .select(select)
    .eq("proposal_id", proposalId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as JobWithRelations | null;
}
export async function getJobProposalIds(): Promise<string[]> {
  const profile = await getCurrentProfile();
  if (profile?.role === "Sales") {
    const { data, error } = await getSupabaseClient().rpc("get_sales_job_proposal_ids");
    if (error) throw error;
    return (data ?? []).map((row: { proposal_id: string }) => row.proposal_id);
  }
  if (!isMasterAdmin(profile)) {
    const { data, error } = await getSupabaseClient().rpc("get_operational_jobs", {});
    if (error) throw error;
    return [...new Set(data.map((job) => job.proposal_id).filter((id): id is string => Boolean(id)))];
  }
  const { data, error } = await getSupabaseClient()
    .from("jobs")
    .select("proposal_id")
    .is("archived_at", null);
  if (error) throw error;
  return [
    ...new Set(
      (data ?? [])
        .map((row) => row.proposal_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
}
export async function createJobFromProposal(
  proposalId: string,
): Promise<JobWithRelations> {
  const { data, error } = await getSupabaseClient().rpc("create_job_from_accepted_proposal", {
    p_proposal_id: proposalId,
  });
  if (error) throw new Error(safeDatabaseMessage(error, "Job could not be created."));
  if (!data) throw new Error("The Job creation result was empty.");
  const visible = await getJobForProposal(proposalId).catch(() => null);
  const job = visible ?? fullJob(data);
  await requestPendingJobCalendarSync(job.id);
  await requestJobAttentionPush(job);
  return job;
}
export async function createDirectJob(input: DirectJobInput): Promise<JobWithRelations> {
  if (!Number.isFinite(input.labor_hours) || input.labor_hours <= 0) throw new Error("Planned total person-hours are required for a Direct Job.");
  const customScope = input.custom_scope_description?.trim() || null;
  const args = {
    p_client_id: input.client_id,
    p_property_id: input.property_id,
    p_service_id: input.service_id,
    p_addon_ids: input.addon_ids,
    p_addon_quantities: input.addon_quantities,
    p_scheduled_date: input.scheduled_date,
    p_start_time: input.start_time,
    p_estimated_duration: input.estimated_duration,
    p_assignment_kind: input.worker_target.kind,
    p_assigned_employee_id: input.worker_target.kind === "individual" ? input.worker_target.employeeId : null,
    p_assigned_crew_id: input.worker_target.kind === "crew" ? input.worker_target.crewId : null,
    p_labor_hours: input.labor_hours,
    p_access_instructions: input.access_instructions,
    p_internal_notes: input.internal_notes,
    p_master_price_override: input.price_override ?? null,
  };
  const { data, error } = customScope
    ? await getSupabaseClient().rpc("create_direct_operational_job_with_custom_scope", {
        ...args,
        p_custom_scope_description: customScope,
      })
    : await getSupabaseClient().rpc("create_direct_operational_job_v2", args);
  if (error) throw new Error(safeDatabaseMessage(error, "Job could not be created."));
  if (!data) throw new Error("The Job creation result was empty.");
  const job = await getJobById(data.id).catch(() => fullJob(data));
  await requestPendingJobCalendarSync(job.id);
  await requestJobAttentionPush(job);
  return job;
}
export async function updateJob(id: string, input: JobUpdate): Promise<JobWithRelations> {
  const forbidden = ["price","deposit","balance","labor_hours","recommended_crew_size","proposal_id","client_id","property_id","assigned_employee_id","assigned_employee_name","assigned_crew_id","assigned_crew_name","crew_lead_name","assigned_team"] as const;
  if (forbidden.some((field) => field in input)) throw new Error("Use the controlled Job assignment workflow for worker changes.");
  const { data, error } = await getSupabaseClient().rpc("update_operational_job", {
    p_job_id:id,p_scheduled_date:input.scheduled_date,p_start_time:input.start_time,
    p_estimated_duration:input.estimated_duration,p_assigned_crew_id:undefined,
    p_internal_notes:input.internal_notes,p_status:input.status,
  });
  if (error) throw error;
  const job=operationalJob(data);
  await requestPendingJobCalendarSync(job.id);
  if (jobAttentionFieldsChanged(input)) await requestJobAttentionPush(job);
  return job;
}
export async function updateJobStatus(id: string, status: JobStatus) {
  if (status === "Scheduled") {
    const job = await getJobById(id);
    if (!job.scheduled_date)
      throw new Error(
        "Set a scheduled date before moving this job to Scheduled.",
      );
  }
  if (status === "Completed") {
    const job = await updateJob(id, { status, completed_at: new Date().toISOString() });
    const result = await createCompletedJobInvoice(job);
    await requestImmediateAttentionPush();
    return result;
  }
  return updateJob(id, { status, completed_at: null });
}

async function createCompletedJobInvoice(job: JobWithRelations): Promise<JobCompletionResult> {
  try {
    // Dynamic loading avoids a runtime jobs <-> invoices module cycle while keeping
    // completion and its invoice handoff in the shared workflow service.
    const { createCompletedJobInvoice: createAuthorizedInvoice } = await import("@/lib/services/invoices");
    const result = await createAuthorizedInvoice(job.id);
    if (result.skipped) {
      return { job, invoice: null, invoiceCreated: false, invoiceSkipped: true, invoiceError: null };
    }
    if (!result.invoice_id || !result.invoice_number) throw new Error("The completed Job invoice was not returned.");
    return {
      job,
      invoice: { id: result.invoice_id, invoice_number: result.invoice_number },
      invoiceCreated: result.created,
      invoiceSkipped: false,
      invoiceError: null,
    };
  } catch (cause) {
    console.error("Completed Job invoice creation failed", cause);
    const detail = errorMessage(cause);
    return {
      job,
      invoice: null,
      invoiceCreated: false,
      invoiceSkipped: false,
      invoiceError: `Job was completed, but its Invoice could not be created${detail ? `: ${detail}` : "."}`,
    };
  }
}
export async function getEligibleJobTechs(): Promise<EligibleJobTech[]> {
  const { data, error } = await getSupabaseClient().rpc("get_eligible_job_tech_options");
  if (error) throw new Error(safeDatabaseMessage(error, "Eligible Job Techs could not be loaded."));
  return data;
}
export async function assignJobWorker(id: string, target: JobWorkerTarget, timeOffOverrideReason: string | null = null): Promise<JobWithRelations> {
  const { data, error } = await getSupabaseClient().rpc("assign_job_worker_with_time_off_protection", {
    p_job_id: id,
    p_assignment_kind: target.kind,
    p_employee_id: target.kind === "individual" ? target.employeeId : null,
    p_crew_id: target.kind === "crew" ? target.crewId : null,
    p_override_reason: timeOffOverrideReason,
  });
  if (error) throw new Error(safeDatabaseMessage(error, "Job assignment could not be saved."));
  const job = await getJobById(id).catch(() => fullJob(data as Job));
  await requestPendingJobCalendarSync(id);
  await requestJobAttentionPush(job);
  return job;
}
export const assignJobCrew = (id: string, crew: CrewWithRelations) => assignJobWorker(id, { kind: "crew", crewId: crew.id });
export async function findCrewConflicts(
  jobId: string,
  crewId: string,
  date: string,
  startTime: string,
  duration: number,
): Promise<CrewConflict[]> {
  if (!crewId || !date || !startTime) return [];
  const current=await getJobById(jobId);
  const start=minutes(startTime),end=start+Math.max(duration,0)*60;
  if (!(await master())) {
    return (await getJobs())
      .filter((job) => job.id !== jobId && job.assigned_crew_id === crewId && job.scheduled_date === date && !job.archived_at && !["Cancelled", "Archived"].includes(job.status))
      .filter((job) => {
        if (!job.start_time) return false;
        const otherStart = minutes(job.start_time), otherEnd = otherStart + Math.max(job.estimated_duration ?? 0, 0) * 60;
        return appointmentConflict({start,end,building:current.property},{start:otherStart,end:otherEnd,building:job.property});
      })
      .map(({ id, job_number, client_name, property_name, scheduled_date, start_time, estimated_duration }) => ({ id, job_number, client_name, property_name, scheduled_date, start_time, estimated_duration }));
  }
  const { data, error } = await getSupabaseClient()
    .from("jobs")
    .select(select)
    .eq("assigned_crew_id", crewId)
    .eq("scheduled_date", date)
    .neq("id", jobId)
    .is("archived_at", null)
    .not("status", "in", "(Cancelled,Archived)");
  if (error) throw error;
  return (data as JobWithRelations[])
    .filter((job) => {
      if (!job.start_time) return false;
      const otherStart = minutes(job.start_time);
      const otherEnd =
        otherStart + Math.max(job.estimated_duration ?? 0, 0) * 60;
      return appointmentConflict({start,end,building:current.property},{start:otherStart,end:otherEnd,building:job.property});
    })
    .map(
      ({
        id,
        job_number,
        client_name,
        property_name,
        scheduled_date,
        start_time,
        estimated_duration,
      }) => ({
        id,
        job_number,
        client_name,
        property_name,
        scheduled_date,
        start_time,
        estimated_duration,
      }),
    );
}
export const getCrewConflicts = (
  jobId: string,
  crewId: string,
  date: string,
  time: string | null,
) => findCrewConflicts(jobId, crewId, date, time ?? "", 0.01);
export async function findIndividualTechConflicts(jobId:string,employeeId:string,date:string,startTime:string,duration:number):Promise<CrewConflict[]> {
  if (!employeeId || !date || !startTime) return [];
  const [jobs,current] = await Promise.all([getJobsForDateRange(date,date),getJobById(jobId)]);
  const start=minutes(startTime),end=start+Math.max(duration,0)*60;
  return jobs.filter(job=>job.id!==jobId&&job.assigned_employee_id===employeeId&&!job.archived_at&&!['Cancelled','Archived'].includes(job.status)&&Boolean(job.start_time))
    .filter(job=>{const otherStart=minutes(job.start_time!);const otherEnd=otherStart+Math.max(job.estimated_duration??0,0)*60;return appointmentConflict({start,end,building:current.property},{start:otherStart,end:otherEnd,building:job.property})})
    .map(({id,job_number,client_name,property_name,scheduled_date,start_time,estimated_duration})=>({id,job_number,client_name,property_name,scheduled_date,start_time,estimated_duration}));
}
export async function scheduleJob(
  id: string,
  date: string,
  time: string,
  duration: number | null,
  current: JobStatus,
  timeOffOverrideReason: string | null = null,
) {
  if (!date) throw new Error("Scheduled date is required.");
  const { data, error } = await getSupabaseClient().rpc("update_job_schedule_with_time_off_protection", {
    p_job_id: id,
    p_scheduled_date: date,
    p_start_time: time || null,
    p_estimated_duration: duration,
    p_override_reason: timeOffOverrideReason,
  });
  if (error) throw new Error(safeDatabaseMessage(error, "Job schedule could not be saved."));
  const job = await getJobById(id).catch(() => operationalJob(data as Parameters<typeof operationalJob>[0]));
  await requestPendingJobCalendarSync(id);
  await requestJobAttentionPush(job);
  return { ...job, status: current === "Ready to Schedule" ? "Scheduled" : current };
}
export async function getSoloJobEquipmentLead(jobId: string): Promise<string | null> {
  const { data, error } = await getSupabaseClient().rpc("get_solo_job_equipment_lead", { p_job_id: jobId });
  if (error) throw new Error(safeDatabaseMessage(error, "The equipment Crew Lead could not be loaded."));
  return data;
}
export async function rescheduleJob(
  id: string,
  date: string,
  time: string,
  duration: number | null,
  target: JobWorkerTarget,
  current: JobStatus,
  timeOffOverrideReason: string | null = null,
  equipmentLeadId: string | null = null,
) {
  if (!date || !time)
    throw new Error("Scheduled date and start time are required.");
  const next: JobStatus = target.kind !== "unassigned"
    ? "Crew Assigned"
    : current === "Ready to Schedule"
      ? "Scheduled"
      : current === "Crew Assigned"
        ? "Scheduled"
        : current;
  const { data, error } = await getSupabaseClient().rpc("schedule_job_with_equipment_lead", {
    p_job_id: id,
    p_scheduled_date: date,
    p_start_time: time,
    p_estimated_duration: duration ?? 0,
    p_assignment_kind: target.kind,
    p_employee_id: target.kind === "individual" ? target.employeeId : null,
    p_crew_id: target.kind === "crew" ? target.crewId : null,
    p_override_reason: timeOffOverrideReason,
    p_equipment_lead_id: equipmentLeadId,
  });
  if (error) throw new Error(safeDatabaseMessage(error, "Job schedule could not be saved."));
  const job = await getJobById(id).catch(() => operationalJob(data as Parameters<typeof operationalJob>[0]));
  await requestPendingJobCalendarSync(id);
  await requestJobAttentionPush(job);
  return { ...job, status: next };
}
export async function getCurrentJobClockState(jobId: string): Promise<JobClockState> {
  const profile = await getCurrentProfile();
  const open = (await getTimeEntriesForJob(jobId)).filter((entry) => entry.status === "Open" && !entry.clock_out && !entry.archived_at);
  const current = profile?.employee_id
    ? open.find((entry) => entry.employee_id === profile.employee_id) ?? null
    : null;
  return { clockedIn: Boolean(current), clockedInAt: current?.clock_in ?? null, timeEntryId: current?.id ?? null, activeWorkerCount: open.length };
}
export async function joinJob(id: string): Promise<JobClockInResult> {
  const { data, error } = await getSupabaseClient().rpc("start_or_clock_in_to_job", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "Unable to join the Job."));
  notifyJobProgressChanged();
  void requestImmediateAttentionPush();
  return data as JobClockInResult;
}
export async function getJobLiveLaborBurn(jobId: string): Promise<JobLiveLaborBurn> {
  const evaluation = await getSupabaseClient().rpc(
    "evaluate_job_labor_thresholds",
    { p_job_id: jobId },
  );
  if (evaluation.error) throw new Error(safeDatabaseMessage(evaluation.error, "Labor thresholds could not be evaluated."));
  const { data, error } = await getSupabaseClient().rpc(
    "get_job_live_labor_burn",
    { p_job_id: jobId },
  );
  if (error) throw new Error(safeDatabaseMessage(error, "Live labor burn could not be loaded."));
  const row = data?.[0];
  if (!row) throw new Error("Live labor burn is unavailable for this Job.");
  if ((evaluation.data ?? []).length) await requestImmediateAttentionPush();
  return {
    ...row,
    effective_labor_hours: numberOrNull(row.effective_labor_hours),
    live_performance_labor_hours: Number(row.live_performance_labor_hours),
    labor_burn_percent: numberOrNull(row.labor_burn_percent),
  };
}
export async function initiateJobOnMyWay(id: string) {
  const { data, error } = await getSupabaseClient().rpc("initiate_job_on_my_way", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "On My Way could not be initiated."));
  notifyJobProgressChanged();
  return data;
}
export const startOrClockInToJob = joinJob;
export async function startOperationalJob(id: string): Promise<JobWithRelations> {
  const { data, error } = await getSupabaseClient().rpc("start_operational_job", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "Job could not be started."));
  notifyJobProgressChanged();
  void requestImmediateAttentionPush();
  return operationalJob(data);
}

export type JobCrewPresenceStatus = "Present" | "Late" | "Absent" | "Excused";

export type JobCrewPresenceInput = {
  employeeId: string;
  status: JobCrewPresenceStatus;
  expectedArrivalAt?: string | null;
  reasonCode?: string | null;
  reasonDetail?: string | null;
};

export async function startOperationalJobWithPresence(
  id: string,
  presence: JobCrewPresenceInput[],
): Promise<JobWithRelations> {
  type CrewPresenceRpcClient = {
    rpc: (
      name: "start_operational_job_with_presence",
      args: {
        p_job_id: string;
        p_presence: JobCrewPresenceInput[];
      },
    ) => Promise<{
      data: Parameters<typeof operationalJob>[0] | null;
      error: { message?: string } | null;
    }>;
  };

  const { data, error } = await (
    getSupabaseClient() as unknown as CrewPresenceRpcClient
  ).rpc("start_operational_job_with_presence", {
    p_job_id: id,
    p_presence: presence,
  });

  if (error) {
    throw new Error(
      safeDatabaseMessage(error, "Job could not be started."),
    );
  }

  if (!data) {
    throw new Error("The Job start result was empty.");
  }

  notifyJobProgressChanged();
  void requestImmediateAttentionPush();
  return operationalJob(data);
}
export async function completeInProgressJob(id: string): Promise<JobCompletionResult> {
  const { data, error } = await getSupabaseClient().rpc("complete_in_progress_job", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "Job completion failed."));
  notifyJobProgressChanged();
  const result = await createCompletedJobInvoice(operationalJob(data));
  void requestImmediateAttentionPush();
  return result;
}
export type CompletedJobMasterTimeInput = {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
};
export async function correctCompletedJobMasterTime(id: string, input: CompletedJobMasterTimeInput): Promise<JobWithRelations> {
  const { data, error } = await getSupabaseClient().rpc("correct_completed_job_master_time", {
    p_job_id: id,
    p_start_date: input.startDate,
    p_start_time: input.startTime,
    p_end_date: input.endDate || null,
    p_end_time: input.endTime || null,
  });
  if (error) throw new Error(safeDatabaseMessage(error, "Job time could not be saved."));
  return operationalJob(data);
}
export const startJob = joinJob;
export const updateJobInternalNotes = (id: string, notes: string) =>
  updateJob(id, { internal_notes: notes || null });
export const completeJob = completeInProgressJob;
export async function cancelJob(id: string, note: string) {
  const { data, error } = await getSupabaseClient().rpc("cancel_operational_job", { p_job_id: id, p_note: note || null });
  if (error) throw new Error(safeDatabaseMessage(error, "Job cancellation failed."));
  return operationalJob(data);
}
export async function archiveJob(id: string): Promise<JobWithRelations> {
  const { data, error } = await getSupabaseClient().rpc("archive_operational_job", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "Job could not be archived."));
  return operationalJob(data);
}
export async function getArchivedJobs(): Promise<JobWithRelations[]> {
  const { data, error } = await getSupabaseClient().rpc("get_archived_operational_jobs");
  if (error) throw new Error(safeDatabaseMessage(error, "Archived Jobs could not be loaded."));
  return data.map(operationalJob);
}
export async function permanentlyDeleteCancelledJob(id: string): Promise<void> {
  const profile = await getCurrentProfile();
  if (!canPermanentlyDelete(profile)) throw new Error("Master Admin authorization is required for permanent deletion.");
  const { error } = await getSupabaseClient().rpc("master_admin_permanently_delete_cancelled_job", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "The Cancelled Job could not be permanently deleted."));
  notifyAttentionRefresh();
}
export async function restoreArchivedJob(id: string): Promise<JobWithRelations> {
  const { data, error } = await getSupabaseClient().rpc("restore_archived_operational_job", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "Job could not be restored."));
  return operationalJob(data);
}

async function master(){ return isMasterAdmin(await getCurrentProfile()); }
async function requestJobAttentionPush(job: JobWithRelations) {
  if ((job.status === "Ready to Schedule" && !job.scheduled_date)
    || (Boolean(job.assigned_crew_id || job.assigned_employee_id) && !job.archived_at && !["Completed", "Cancelled", "Archived"].includes(job.status))
    || (["Scheduled", "Ready to Schedule"].includes(job.status) && Boolean(job.scheduled_date) && !job.assigned_crew_id && !job.assigned_employee_id)) {
    await requestImmediateAttentionPush();
  }
}
function jobAttentionFieldsChanged(input: JobUpdate) {
  return "status" in input || "scheduled_date" in input || "assigned_crew_id" in input || "assigned_employee_id" in input;
}
export async function getReopenableArchivedCancelledJobIds(): Promise<string[]> {
  const { data, error } = await getSupabaseClient().rpc("get_reopenable_archived_cancelled_job_ids");
  if (error) throw new Error(safeDatabaseMessage(error, "Reopenable Cancelled Jobs could not be loaded."));
  return data;
}
export async function restoreAndReopenCancelledJob(id: string): Promise<JobWithRelations> {
  const { data, error } = await getSupabaseClient().rpc("restore_and_reopen_cancelled_job", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "The Cancelled Job could not be restored and reopened."));
  notifyAttentionRefresh();
  return operationalJob(data);
}
export async function restoreNonArchivedCancelledJob(id: string): Promise<JobWithRelations> {
  const { data, error } = await (getSupabaseClient() as unknown as RestoreCancelledJobRpcClient)
    .rpc("restore_non_archived_cancelled_job", { p_job_id: id });
  if (error) throw new Error(safeDatabaseMessage(error, "The Cancelled Job could not be restored."));
  notifyAttentionRefresh();
  return operationalJob(data as Parameters<typeof operationalJob>[0]);
}
export function jobWorkerTarget(job:Pick<Job,"assigned_employee_id"|"assigned_crew_id">):JobWorkerTarget{return job.assigned_employee_id?{kind:"individual",employeeId:job.assigned_employee_id}:job.assigned_crew_id?{kind:"crew",crewId:job.assigned_crew_id}:{kind:"unassigned"}}
export function jobAssignmentLabel(job:Pick<Job,"assigned_employee_name"|"assigned_crew_name">){return job.assigned_employee_name||job.assigned_crew_name||"Unassigned"}
export function displayJobStatus(status:JobStatus){return status==="Crew Assigned"?"Assigned":status}
function operationalJob(row:Omit<Job,"price"|"deposit"|"balance"|"labor_hours"|"recommended_crew_size"|"photos">):JobWithRelations{return{...row,price:null,deposit:null,balance:null,labor_hours:null,recommended_crew_size:null,photos:[],financials_available:false,proposal:null,client:null,property:null}}
function fullJob(row:Job):JobWithRelations{return{...row,financials_available:true,proposal:null,client:null,property:null}}
function errorMessage(cause:unknown){if(cause instanceof Error)return cause.message;if(cause&&typeof cause==="object"&&"message" in cause&&typeof cause.message==="string")return cause.message;return""}
function numberOrNull(value:number|string|null|undefined){if(value===null||value===undefined||value==="")return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null}
function safeDatabaseMessage(cause:unknown,fallback:string){const detail=errorMessage(cause).trim();return detail&&!/jwt|token|secret|authorization header|service[_ -]?role/i.test(detail)?detail:fallback}
function minutes(value: string) {
  const [h, m] = value.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

async function attachJobRosters(jobs:JobWithRelations[]):Promise<JobWithRelations[]>{
 if(!jobs.length)return jobs;
 const {data,error}=await getSupabaseClient().rpc("get_visible_job_roster",{p_job_ids:jobs.map(j=>j.id)});
 if(error)throw error;
 return jobs.map(job=>({...job,job_technicians:(data??[]).filter(row=>row.job_id===job.id).map(row=>({employee_id:row.employee_id,display_name:row.display_name,operational_role:row.operational_role as EligibleJobTech['operational_role']}))}));
}

async function attachJobServiceAddresses(jobs: JobWithRelations[]): Promise<JobWithRelations[]> {
  const propertyIds = [...new Set(jobs.filter(job => job.property_id && !job.property).map(job => job.property_id!))];
  if (!propertyIds.length) return jobs;

  const { data, error } = await getSupabaseClient().from("properties")
    .select("id,address,address_line_2,city,state,zip").in("id", propertyIds);
  if (error) {
    console.warn("Job service addresses could not be loaded.", error.code);
    return jobs;
  }
  const properties = new Map(data.map(property => [property.id, property]));
  return jobs.map(job => {
    const property = job.property_id ? properties.get(job.property_id) : undefined;
    return property ? {
      ...job,
      service_address: formatJobServiceAddress(property),
      service_city: property.city ?? undefined,
    } : job;
  });
}
