import "server-only";
import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { eligibleForRetry, pacificDate } from "./retry";
import { decryptToken } from "./crypto";
import { buildEvent, deterministicEventId, replacementEventId, uniqueAttendees, type CalendarJob } from "./event";
import { runPendingJobCalendarSync, type PendingCalendarResult } from "./pending";

async function accessToken(refresh:string){const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:required("GOOGLE_CALENDAR_CLIENT_ID"),client_secret:required("GOOGLE_CALENDAR_CLIENT_SECRET"),refresh_token:refresh,grant_type:"refresh_token"})});const body=await response.json();if(!response.ok){if(body.error==="invalid_grant")throw Object.assign(new Error("Google Calendar authorization has expired or been revoked. Reconnect Google Calendar to continue syncing."),{code:"GOOGLE_CALENDAR_RECONNECT_REQUIRED",status:409});throw new Error(body.error_description||"Google authorization refresh failed.");}return body.access_token as string}
function required(name:string){const value=process.env[name];if(!value)throw new Error(`${name} is not configured.`);return value}
async function google(token:string,path:string,init?:RequestInit){const response=await fetch(`https://www.googleapis.com/calendar/v3${path}`,{...init,headers:{authorization:`Bearer ${token}`,"content-type":"application/json",...(init?.headers||{})}});if(response.status===204)return null;const body=await response.json();if(!response.ok)throw Object.assign(new Error(body?.error?.message||"Google Calendar request failed."),{status:response.status});return body}

export async function listOwnedCalendars(){const db=createSupabaseAdminClient();const {data,error}=await db.from("google_calendar_connections").select("encrypted_refresh_token").limit(1).single();if(error||!data?.encrypted_refresh_token)throw new Error("Google Calendar is not connected.");const body=await google(await accessToken(decryptToken(data.encrypted_refresh_token)),"/users/me/calendarList");return (body.items||[]).filter((x:{accessRole:string})=>x.accessRole==="owner").map((x:{id:string;summary:string;primary?:boolean})=>({id:x.id,name:x.summary,primary:Boolean(x.primary)}))}

export async function processPendingJobCalendarSync(jobId:string):Promise<PendingCalendarResult>{const db=createSupabaseAdminClient();const {data:queue,error:queueError}=await db.from("job_calendar_syncs").select("sync_status,event_id,connection_id").eq("job_id",jobId).maybeSingle();if(queueError)throw queueError;if(!queue)return{processed:false,skipped:"no_queue_work"};const [{data:connection,error:connectionError},{data:job,error:jobError}]=await Promise.all([queue.connection_id?db.from("google_calendar_connections").select("encrypted_refresh_token,calendar_id,auto_create_events,sync_job_changes,cancel_event_on_job_cancel").eq("id",queue.connection_id).maybeSingle():Promise.resolve({data:null,error:null}),db.from("jobs").select("status").eq("id",jobId).maybeSingle()]);if(connectionError)throw connectionError;if(jobError)throw jobError;return runPendingJobCalendarSync({queueStatus:queue.sync_status,eventId:queue.event_id,jobStatus:job?.status??null,connected:Boolean(connection?.encrypted_refresh_token&&connection.calendar_id),autoCreateEvents:Boolean(connection?.auto_create_events),syncJobChanges:Boolean(connection?.sync_job_changes),cancelOnCancellation:Boolean(connection?.cancel_event_on_job_cancel)},()=>syncJobCalendar(jobId))}

export async function syncJobCalendar(jobId:string, claimedVersion?:string){const db=createSupabaseAdminClient();const {data:connection,error:ce}=await db.from("google_calendar_connections").select("*").limit(1).maybeSingle();if(ce||!connection?.encrypted_refresh_token||!connection.calendar_id)throw new Error("Google Calendar is not connected.");const {data:job,error:je}=await db.from("jobs").select("*, property:properties(*), assigned_employee:employees!jobs_assigned_employee_id_fkey(*), crew:crews(*, crew_lead:employees!crews_crew_lead_id_fkey(*))").eq("id",jobId).single();if(je)throw je;
  const {data:existing,error:queueError}=await db.from("job_calendar_syncs").select("*").eq("job_id",jobId).maybeSingle();
  if (queueError) throw queueError;
  if (claimedVersion && (!existing || existing.updated_at !== claimedVersion ||
      existing.connection_id !== connection.id || !eligibleForRetry(job,existing,connection,pacificDate()))) {
    return {status:"Skipped",warnings:[]};
  }
  const eventId=existing?.event_id||deterministicEventId(jobId);
  const write = async (values: Record<string,unknown>) => {
    const row = { ...values, updated_at:new Date().toISOString() };
    const result = claimedVersion
      ? await db.from("job_calendar_syncs").update(row).eq("job_id",jobId).eq("updated_at",claimedVersion).select("job_id").single()
      : await db.from("job_calendar_syncs").upsert(row,{onConflict:"job_id"});
    if (result.error) throw result.error;
  };
  try{const token=await accessToken(decryptToken(connection.encrypted_refresh_token));
  if(job.status==="Cancelled"&&connection.cancel_event_on_job_cancel){try{await google(token,`/calendars/${encodeURIComponent(connection.calendar_id)}/events/${eventId}?sendUpdates=${connection.send_tech_invites?"all":"none"}`,{method:"DELETE"})}catch(e){if(![404,410].includes((e as {status?:number}).status??0))throw e}await write({job_id:jobId,connection_id:connection.id,calendar_id:connection.calendar_id,event_id:eventId,sync_status:"Cancelled",last_attempted_at:new Date().toISOString(),last_synced_at:new Date().toISOString(),last_sync_error:null});return {status:"Cancelled",warnings:[]}}
  if(!job.scheduled_date||!job.start_time){await write({job_id:jobId,connection_id:connection.id,sync_status:"Unscheduled",last_attempted_at:new Date().toISOString(),last_sync_error:null});return {status:"Unscheduled",warnings:[]}}
  const {data:roster,error:rosterError}=await db.from("job_crew_technicians").select("employee:employees!job_crew_technicians_employee_id_fkey(*)").eq("job_id",jobId);if(rosterError)throw rosterError;const people=[job.assigned_employee,job.crew?.crew_lead,...(roster||[]).map((x:{employee:unknown})=>x.employee)].filter(Boolean) as Array<{email:string|null;first_name:string;last_name:string;employment_status:string;archived_at:string|null}>;const eligible=people.filter(x=>x.employment_status==="Active"&&!x.archived_at);const attendees=connection.send_tech_invites?uniqueAttendees(eligible.map(x=>x.email))
    .filter(({email})=>!["krisg@studioscrubz.com","crystalg@studioscrubz.com"].includes(email) && !email.endsWith("@ljfacilitysvcs.com")):[];
  const warnings=connection.send_tech_invites ? eligible.filter(x=>!attendees.some(a=>a.email===x.email?.trim().toLowerCase()))
    .map(x=>`${x.first_name} ${x.last_name} needs an eligible calendar email and was not invited.`) : [];
  const settings=(await db.from("business_settings").select("timezone").limit(1).single()).data;if(!settings?.timezone)throw new Error("Set an IANA business timezone before syncing Calendar events.");const payload=buildEvent(job as CalendarJob,settings.timezone,connection.default_duration_minutes,attendees,process.env.NEXT_PUBLIC_SITE_URL||"http://localhost:3000",job.assigned_employee_name||job.crew?.crew_name);const hash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const events = `/calendars/${encodeURIComponent(connection.calendar_id)}/events`;
  const updates = `?sendUpdates=${connection.send_tech_invites?"all":"none"}`;
  const patch = (id:string) => google(token,events+"/"+encodeURIComponent(id)+updates,{method:"PATCH",body:JSON.stringify(payload)});
  const insert = async (id:string) => {
    try { return await google(token,events+updates,{method:"POST",body:JSON.stringify({...payload,id})}); }
    catch (e) {
      if ((e as {status?:number}).status !== 409) throw e;
      return patch(id);
    }
  };
  let remote;
  let syncedEventId=eventId;
  try { remote = existing?.event_id ? await patch(eventId) : await insert(eventId); }
  catch (e) {
    if (![404,410].includes((e as {status?:number}).status??0)) throw e;
    // A failed attempt can store an ID before Google ever creates the event.
    if (existing?.event_id && !existing.last_synced_at) {
      try { remote = await insert(eventId); }
      catch (retryError) {
        if (![404,410].includes((retryError as {status?:number}).status??0)) throw retryError;
      }
    }
    if (!remote) {
      syncedEventId=replacementEventId(eventId);
      remote=await insert(syncedEventId);
    }
  }
  await write({job_id:jobId,connection_id:connection.id,calendar_id:connection.calendar_id,event_id:syncedEventId,event_html_link:remote.htmlLink,sync_status:warnings.length?"Warning":"Synced",payload_hash:hash,attendee_warnings:warnings,last_attempted_at:new Date().toISOString(),last_synced_at:new Date().toISOString(),last_sync_error:null});return {status:warnings.length?"Warning":"Synced",warnings,eventUrl:remote.htmlLink}}
  catch(e){await write({job_id:jobId,connection_id:connection.id,calendar_id:connection.calendar_id,event_id:eventId,sync_status:"Failed",last_attempted_at:new Date().toISOString(),last_sync_error:e instanceof Error?e.message:"Google Calendar sync failed."});throw e}}

/** Returns only anonymous busy intervals; event text, attendees, and locations never leave this module. */
export async function getContractorCalendarBusy(timeMin:string,timeMax:string):Promise<Array<{start:string;end:string}>>{
 const db=createSupabaseAdminClient();
 const {data,error}=await db.from("google_calendar_connections")
  .select("encrypted_refresh_token,calendar_id").limit(1).maybeSingle();
 if(error)throw error;
 if(!data?.encrypted_refresh_token||!data.calendar_id)throw new Error("StudioScrubz Google Calendar is not connected.");
 const token=await accessToken(decryptToken(data.encrypted_refresh_token));
 const response=await google(token,"/freeBusy",{method:"POST",body:JSON.stringify({
  timeMin,timeMax,items:[{id:data.calendar_id}],
 })});
 const calendar=response?.calendars?.[data.calendar_id];
 if(!calendar||calendar.errors?.length)throw new Error("Google Calendar availability cannot be verified.");
 return (calendar.busy??[]).map((item:{start:string;end:string})=>({start:item.start,end:item.end}));
}
