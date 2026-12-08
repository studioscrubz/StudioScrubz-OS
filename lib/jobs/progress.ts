import type { JobWithRelations } from "@/types/job";

type Progress = Pick<JobWithRelations, "status" | "on_my_way_initiated_at">;

export function jobTravelLabel(job: Progress) {
  return job.on_my_way_initiated_at && (job.status === "Scheduled" || job.status === "Crew Assigned")
    ? "On My Way"
    : null;
}

export function refreshOpenJob(current: JobWithRelations | null, jobs: JobWithRelations[]) {
  if (!current) return null;
  const refreshed = jobs.find(job => job.id === current.id);
  if (!refreshed) return current;
  return {
    ...current,
    status: refreshed.status,
    operational_started_at: refreshed.operational_started_at,
    operational_ended_at: refreshed.operational_ended_at,
    completed_at: refreshed.completed_at,
    job_technicians: refreshed.job_technicians,
    assigned_crew_lead_id: refreshed.assigned_crew_lead_id,
    on_my_way_initiated_at: refreshed.on_my_way_initiated_at,
  };
}
