import type { Client } from "@/types/client";
import type { EstimateDivision, Frequency } from "@/types/estimate";
import type { Property } from "@/types/property";
import type { Proposal, ProposalScopeItem } from "@/types/proposal";
import type { AgreementBillingType, AgreementFrequency } from "@/types/agreement";
import type { OperationalPhoto } from "@/types/photo";

export const JOB_STATUSES = [
  "Ready to Schedule",
  "Scheduled",
  "Crew Assigned",
  "In Progress",
  "Completed",
  "Cancelled",
  "Archived",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export type JobAssignedTeam = string[];
export type JobAssignmentKind = "unassigned" | "individual" | "crew";
export type JobWorkerTarget =
  | { kind: "unassigned" }
  | { kind: "individual"; employeeId: string }
  | { kind: "crew"; crewId: string };
export type EligibleJobTech = { employee_id: string; display_name: string; operational_role: "Scrub Technician" | "Crew Lead" };
export type JobChecklistItem = {
  id: string;
  label: string;
  completed: boolean;
};
export type JobPhoto = OperationalPhoto;

export type Job = {
  job_technicians?: EligibleJobTech[];
  assigned_crew_lead_id?: string | null;
  lead_representative_id?: string | null;
  id: string;
  job_number: string;
  proposal_id: string | null;
  service_occurrence_id: string | null;
  estimate_id: string | null;
  walkthrough_id: string | null;
  client_id: string | null;
  property_id: string | null;
  division: EstimateDivision;
  client_name: string | null;
  client_phone?: string | null;
  on_my_way_initiated_at?: string | null;
  client_first_name?: string | null;
  property_name: string | null;
  service_name: string | null;
  frequency: Frequency | AgreementFrequency;
  status: JobStatus;
  scheduled_date: string | null;
  start_time: string | null;
  estimated_duration: number | null;
  assigned_employee_id: string | null;
  assigned_employee_name: string | null;
  assigned_crew_id: string | null;
  assigned_crew_name: string | null;
  crew_lead_name: string | null;
  assigned_team: JobAssignedTeam;
  price: number;
  deposit: number;
  balance: number;
  labor_hours: number;
  recommended_crew_size: number;
  scope: ProposalScopeItem[];
  checklist: JobChecklistItem[];
  photos: JobPhoto[];
  access_instructions: string | null;
  internal_notes: string | null;
  completed_at: string | null;
  operational_started_at: string | null;
  operational_ended_at: string | null;
  pricing_snapshot: import("@/types/proposal").AcceptedPricingAllocation | null;
  contracted_addons?: Array<{ id: string; label: string; pricingType: "Flat Price" | "Per Unit"; quantity: number; unitName: string | null }> | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};
export type JobInsert = Omit<
  Job,
  | "id"
  | "job_number"
  | "created_at"
  | "updated_at"
  | "archived_at"
  | "service_occurrence_id"
  | "operational_started_at"
  | "operational_ended_at"
> & {
  job_number?: string;
  archived_at?: string | null;
  service_occurrence_id?: string | null;
  operational_started_at?: string | null;
  operational_ended_at?: string | null;
};
export type JobUpdate = Partial<
  Omit<Job, "id" | "job_number" | "proposal_id" | "pricing_snapshot" | "contracted_addons" | "created_at" | "updated_at">
>;
export type DirectJobInput = {
  client_id: string;
  property_id: string;
  service_id: string;
  addon_ids: string[];
  addon_quantities: Array<{ addonId: string; quantity: number }>;
  scheduled_date: string | null;
  start_time: string | null;
  estimated_duration: number | null;
  worker_target: JobWorkerTarget;
  labor_hours: number;
  access_instructions: string | null;
  internal_notes: string | null;
  price_override?: number | null;
  custom_scope_description?: string | null;
};
type JobRelations = {
  proposal: Proposal | null;
  client: Client | null;
  property: Property | null;
  service_address?: string;
  service_city?: string;
  service_occurrence?: { agreement: { billing_type: AgreementBillingType; agreement_number: string } } | null;
};
type RestrictedOperationalJob = Omit<Job, "price" | "deposit" | "balance" | "labor_hours" | "recommended_crew_size" | "photos"> & {
  price: null;
  deposit: null;
  balance: null;
  labor_hours: null;
  recommended_crew_size: null;
  photos: [];
  financials_available: false;
};
export type JobWithRelations = ((Job & { financials_available?: true }) | RestrictedOperationalJob) & JobRelations;
export type JobClockState = {
  clockedIn: boolean;
  clockedInAt: string | null;
  timeEntryId: string | null;
  activeWorkerCount: number;
};
export type JobLiveLaborBurn = {
  job_id: string;
  effective_labor_hours: number | null;
  live_performance_labor_hours: number;
  labor_burn_percent: number | null;
  current_threshold: 75 | 90 | 100 | 110 | null;
  job_status: JobStatus;
};
export type JobLaborThresholdEvent = {
  id: string;
  job_id: string;
  threshold_percent: 75 | 90 | 100 | 110;
  labor_burn_percent_at_crossing: number;
  performance_labor_hours_at_crossing: number;
  effective_labor_hours_at_crossing: number;
  crossed_at: string;
  created_at: string;
};
export type JobClockInResult = {
  jobId: string;
  jobStatus: "In Progress";
  clockedIn: true;
  clockedInAt: string;
  timeEntryId: string;
  jobStarted: boolean;
};
export type CrewConflict = Pick<
  JobWithRelations,
  | "id"
  | "job_number"
  | "client_name"
  | "property_name"
  | "scheduled_date"
  | "start_time"
  | "estimated_duration"
>;


export function formatJobServiceAddress(property: Pick<Property, "address" | "address_line_2" | "city" | "state" | "zip"> | null) {
  if (!property) return "";
  const stateZip = [property.state, property.zip].filter(Boolean).join(" ");
  return [property.address, property.address_line_2, property.city, stateZip].filter(Boolean).join(", ");
}
