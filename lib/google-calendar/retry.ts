export const calendarStatuses = ["Scheduled","Crew Assigned","In Progress","Cancelled"];

export function pacificDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit",
  }).format(now);
}

type Job = {status:string; scheduled_date:string|null; start_time:string|null; archived_at:string|null};
type Sync = {sync_status:string; event_id:string|null; last_synced_at:string|null};
type Connection = {auto_create_events:boolean; sync_job_changes:boolean; cancel_event_on_job_cancel:boolean};

export function eligibleForRetry(job:Job, sync:Sync, connection:Connection, today:string) {
  if (job.archived_at || !job.scheduled_date || job.scheduled_date < today || !job.start_time ||
      !calendarStatuses.includes(job.status) || !["Pending","Failed"].includes(sync.sync_status)) return false;
  if (job.status === "Cancelled") return connection.cancel_event_on_job_cancel && Boolean(sync.event_id);
  return sync.last_synced_at ? connection.sync_job_changes : connection.auto_create_events;
}

export function calendarCronRequest(path:string, method:string, auth:string|null, secret:string|undefined) {
  return path === "/api/integrations/google-calendar/process" && method === "GET" &&
    Boolean(secret) && auth === "Bearer " + secret;
}
