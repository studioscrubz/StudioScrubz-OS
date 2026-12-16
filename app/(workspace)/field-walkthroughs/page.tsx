import { FieldWalkthroughsPage } from "@/components/walkthroughs/FieldWalkthroughsPage";
export default async function Page({ searchParams }: PageProps<"/field-walkthroughs">) {
  const { walkthroughId } = await searchParams;
  const assessmentId = typeof walkthroughId === "string" ? walkthroughId : undefined;
  return <FieldWalkthroughsPage key={assessmentId ?? "list"} assessmentId={assessmentId} />;
}
