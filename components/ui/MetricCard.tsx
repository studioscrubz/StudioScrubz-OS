import type { ReactNode } from "react";
import type { SemanticTone } from "@/lib/ui/status";

const toneStyles: Record<SemanticTone, string> = { brand: "border-[var(--border)]", success: "border-[var(--status-success-border)]", info: "border-[var(--status-info-border)]", warning: "border-[var(--status-warning-border)]", danger: "border-[var(--status-danger-border)]", neutral: "border-[var(--border)]" };

export function MetricCard({ label, value = "—", hint, tone = "brand", className = "" }: { label: string; value?: ReactNode; hint?: ReactNode; tone?: SemanticTone; className?: string }) {
  return <article className={`min-w-0 rounded-lg border bg-[var(--surface)] px-2 py-2 text-center ${toneStyles[tone]} ${className}`}><div className="mb-0.5 flex items-center justify-center gap-1"><p className="text-[11px] font-semibold leading-tight text-[var(--muted)]">{label}</p><span aria-hidden className="size-1 shrink-0 rounded-full bg-[var(--brand-gold)]" /></div><p aria-label={value === "—" ? `${label}: no data yet` : undefined} className="break-words text-lg font-extrabold leading-tight tabular-nums text-[var(--brand-green)]">{value}</p>{hint && <p className="mt-1 text-[11px] text-[var(--muted)]">{hint}</p>}</article>;
}
