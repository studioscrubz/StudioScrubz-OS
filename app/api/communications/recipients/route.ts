import { hasPermission } from "@/lib/auth/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const session = await createSupabaseServerClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return Response.json({}, {status: 401});
  const {data: profile, error: profileError} = await session.from("user_profiles").select("*").eq("id",user.id).single();
  if (profileError) return Response.json({}, {status: 503});
  if (!profile?.is_active || !hasPermission(profile,"communications.create")) return Response.json({}, {status:403});

  // Keep row-level access checks and only expose fields used by the picker.
  const {data,error} = await session.from("clients")
    .select("id,first_name,last_name,company_name,email")
    .is("archived_at",null).not("email","is",null).order("id");
  if (error) return Response.json({}, {status:503});
  return Response.json(data.filter(row=>row.email?.trim()), {headers:{"Cache-Control":"private, no-store"}});
}
