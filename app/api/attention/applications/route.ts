import { loadApplicationAttention } from "@/lib/attention/applications";
import { hasPermission } from "@/lib/auth/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/types/auth";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const session = await createSupabaseServerClient();
    const { data: { user } } = await session.auth.getUser();
    if (!user) return Response.json({ error: "Authentication required." }, { status: 401, headers });

    const db = createSupabaseAdminClient();
    const { data, error } = await db.from("user_profiles").select("*").eq("id", user.id).maybeSingle();
    if (error) throw error;
    const profile = data as UserProfile | null;
    if (!hasPermission(profile, "attention.view") || !profile) {
      return Response.json({ error: "Attention access is required." }, { status: 403, headers });
    }

    return Response.json(await loadApplicationAttention(db, profile), { headers });
  } catch {
    return Response.json({ error: "Application alerts could not be loaded." }, { status: 500, headers });
  }
}
