import { requireMasterAdmin,apiError } from "@/lib/google-calendar/route-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { calendarStatuses,pacificDate } from "@/lib/google-calendar/retry";

export async function GET() {
  try {
    await requireMasterAdmin();
    const db=createSupabaseAdminClient();
    const {data,error,count}=await db.from("jobs")
      .select("id,job_number,scheduled_date,sync:job_calendar_syncs!inner(sync_status)",{count:"exact"})
      .gte("scheduled_date",pacificDate()).not("start_time","is",null)
      .is("archived_at",null).in("status",calendarStatuses)
      .in("sync.sync_status",["Pending","Failed"])
      .order("scheduled_date").order("start_time").limit(20);
    if(error) return Response.json({error:"Calendar backlog unavailable."},{status:503});
    return Response.json({count,visits:data},{headers:{"Cache-Control":"private, no-store"}});
  } catch(error){return apiError(error);}
}
