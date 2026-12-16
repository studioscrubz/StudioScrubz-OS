import { WalkthroughsPage } from "@/components/walkthroughs/WalkthroughsPage";

export default async function Page({ searchParams }: PageProps<"/walkthroughs">) {
  const { walkthroughId, review } = await searchParams;
  return <WalkthroughsPage assessmentId={typeof walkthroughId === "string" ? walkthroughId : undefined} pricingReview={review === "pricing"} />;
}
