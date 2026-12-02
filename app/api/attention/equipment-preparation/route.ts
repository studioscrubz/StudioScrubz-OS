import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const session = await createSupabaseServerClient();
    const { data: { user } } = await session.auth.getUser();
    if (!user) return Response.json({ error: "Authentication required." }, { status: 401, headers });
    const { data, error } = await createSupabaseAdminClient().from("equipment_preparation_notifications")
      .select("id,recipient_user_id,work_date,created_at")
      .eq("recipient_user_id", user.id)
      .gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString());
    if (error) throw error;
    return Response.json(data, { headers });
  } catch {
    return Response.json({ error: "Equipment preparation notifications could not be loaded." }, { status: 500, headers });
  }
}
