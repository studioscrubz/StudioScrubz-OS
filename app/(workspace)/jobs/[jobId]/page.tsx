import { JobsPage } from "@/components/jobs/JobsPage";

export default async function Page({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  return <JobsPage key={jobId} jobId={jobId} />;
}
