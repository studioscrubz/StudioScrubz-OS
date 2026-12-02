import "server-only";
import { hasPermission } from "@/lib/auth/permissions";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ApplicationAttention } from "@/types/attention";
import type { UserProfile } from "@/types/auth";

export async function loadApplicationAttention(
  db: ReturnType<typeof createSupabaseAdminClient>,
  profile?: UserProfile,
): Promise<ApplicationAttention[]> {
  const [jobApplications, partnerApplications] = await Promise.all([
    !profile || hasPermission(profile, "jobApplications.manage")
      ? db.from("job_applications").select("id,created_at").eq("status", "New").order("created_at", { ascending: false }).limit(100)
      : null,
    !profile || hasPermission(profile, "contractors.view")
      ? db.from("partner_network_applications").select("id,created_at").eq("status", "Submitted").order("created_at", { ascending: false }).limit(100)
      : null,
  ]);

  if (jobApplications?.error || partnerApplications?.error) {
    throw new Error("Application alerts could not be loaded.");
  }
  return [
    ...(jobApplications?.data ?? []).map(row => ({ ...row, kind: "job" as const })),
    ...(partnerApplications?.data ?? []).map(row => ({ ...row, kind: "partner" as const })),
  ];
}
