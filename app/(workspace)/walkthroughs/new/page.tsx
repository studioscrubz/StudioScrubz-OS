import { redirect } from "next/navigation";
import { StartAssessmentPage } from "@/components/walkthroughs/StartAssessmentPage";

export default async function Page({ searchParams }: PageProps<"/walkthroughs/new">) {
  const { estimateId } = await searchParams;
  if (typeof estimateId !== "string" || !estimateId) redirect("/open-estimates");
  return <StartAssessmentPage key={estimateId} estimateId={estimateId} />;
}
