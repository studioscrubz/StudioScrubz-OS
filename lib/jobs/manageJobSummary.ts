import type { JobsiteGpsSummary } from "@/lib/services/jobsiteGps";

/** Use the site verification from the server when available. */
export function jobGpsStatus(summary: JobsiteGpsSummary | null, leadId: string | null, employeeId: string | null, now: number | null) {
  if (!summary) return "Loading status…";
  if (!summary.configured) return "Setup Required";
  if (summary.siteVerified !== undefined) return summary.siteVerified ? "Verified" : "Awaiting Verification";
  const checks = summary.employeeChecks.filter(check => check.employeeId === leadId);
  if (leadId && leadId === employeeId && summary.lastCheck) checks.push({ ...summary.lastCheck, employeeId: leadId });
  const latest = checks.sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))[0];
  return latest?.result === "Within Radius" && now !== null && Date.parse(latest.checkedAt) >= now - 12 * 60 * 60 * 1000
    ? "Verified" : "Awaiting Verification";
}
