import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { syncJobCalendar } from "@/lib/google-calendar/server";
import { apiError, requireMasterAdmin } from "@/lib/google-calendar/route-auth";
import { calendarStatuses, pacificDate } from "@/lib/google-calendar/retry";

export const maxDuration = 60;

async function processQueue() {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("jobs")
    .select("id, sync:job_calendar_syncs!inner(sync_status,updated_at,last_attempted_at)")
    .is("archived_at", null).gte("scheduled_date", pacificDate()).not("start_time","is",null)
    .in("status",calendarStatuses).in("sync.sync_status", ["Pending","Failed"])
    .order("scheduled_date").order("start_time").order("id").limit(100);
  if (error) throw error;
  let synced = 0, failed = 0, skipped = 0;
  const started = Date.now();
  for (const row of data ?? []) {
    if (synced + failed >= 20 || Date.now() - started > 48000) break;
    const queue = Array.isArray(row.sync) ? row.sync[0] : row.sync;
    if (!queue || (queue.last_attempted_at && Date.now() - Date.parse(queue.last_attempted_at) < 120000)) {
      skipped++;
      continue;
    }
    // Compare the queued version so concurrent retries cannot both claim the same visit.
    const version = new Date().toISOString();
    const claim = await db.from("job_calendar_syncs").update({last_attempted_at:version,updated_at:version})
      .eq("job_id",row.id).eq("updated_at",queue.updated_at).eq("sync_status",queue.sync_status)
      .select("updated_at").maybeSingle();
    if (claim.error) throw claim.error;
    if (!claim.data) { skipped++; continue; }
    try {
      const result = await syncJobCalendar(row.id,claim.data.updated_at);
      if (result.status === "Skipped") skipped++;
      else synced++;
    } catch { failed++; }
  }
  return Response.json({synced,failed,skipped},{headers:{"Cache-Control":"no-store"}});
}

export async function GET(request:Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return Response.json({error:"Unauthorized"},{status:401});
  try { return await processQueue(); }
  catch { return Response.json({error:"Calendar queue unavailable."},{status:503}); }
}

export async function POST(request:Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return Response.json({error:"Open the StudioScrubz dashboard to retry."},{status:403});
  try {
    await requireMasterAdmin();
    return await processQueue();
  } catch (error) { return apiError(error); }
}
