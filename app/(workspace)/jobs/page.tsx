import { redirect } from "next/navigation";
import { JobsPage } from "@/components/jobs/JobsPage";

export default async function Page({ searchParams }: { searchParams: Promise<{ jobId?: string | string[] }> }) {
  const { jobId } = await searchParams;
  if (typeof jobId === "string" && /^[\w-]+$/.test(jobId)) redirect(`/jobs/${encodeURIComponent(jobId)}`);
  return <JobsPage />;
}
