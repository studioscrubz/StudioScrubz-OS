"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WalkthroughFormModal } from "@/components/walkthroughs/WalkthroughFormModal";
import { getEstimateById } from "@/lib/services/estimates";
import type { EstimateWithRelations } from "@/types/estimate";

export function StartAssessmentPage({ estimateId }: { estimateId: string }) {
  const router = useRouter();
  const [estimate, setEstimate] = useState<EstimateWithRelations | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getEstimateById(estimateId).then(row => {
      if (!active) return;
      if (row.archived_at || row.status === "Archived" || row.status === "Declined") {
        setError("This estimate is no longer available for an assessment.");
        return;
      }
      setEstimate(row);
    }).catch(() => {
      if (active) setError("The estimate could not be loaded.");
    });
    return () => { active = false; };
  }, [estimateId]);

  if (error) return <section className="space-y-3 p-4">
    <p role="alert">{error}</p>
    <Link className="font-bold underline" href="/open-estimates">Back to Estimates</Link>
  </section>;
  if (!estimate) return <p role="status" className="p-4">Loading estimate…</p>;

  return <WalkthroughFormModal
    page
    initialEstimate={estimate}
    onClose={() => router.push("/open-estimates")}
    onSaved={() => router.push("/walkthroughs")}
    onViewDuplicate={item => router.push(`/walkthroughs?walkthroughId=${encodeURIComponent(item.id)}`)}
  />;
}
