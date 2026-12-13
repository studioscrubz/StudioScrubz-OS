"use client";

import { useEffect, useState } from "react";
import { notifyAttentionRefresh } from "@/lib/attentionEvents";
import { inventoryAction } from "@/lib/services/inventory";

type Requirement = { key: string; name: string; minimum: number; unit: string };
type Preparation = { clockedIn: false } | { clockedIn: true; requirements: Requirement[] };

export function DailyEquipmentPreparation() {
  const [preparation, setPreparation] = useState<Preparation | null>(null);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let active = true;
    void inventoryAction<Preparation | null>("get_daily_equipment_preparation", {})
      .then(value => { if (active) setPreparation(value); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Unable to load equipment preparation."); });
    return () => { active = false; };
  }, []);

  async function clockIn() {
    setBusy(true);
    setError(null);
    try {
      setPreparation(await inventoryAction<Preparation | null>("clock_in_daily_equipment_preparation", {}));
      notifyAttentionRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to clock in for preparation.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(requirements: Requirement[]) {
    if (requirements.some((_, index) => !checked[index])) return;
    setBusy(true);
    setError(null);
    try {
      await inventoryAction("submit_daily_equipment_preparation", { p_checked: requirements });
      setPreparation(null);
      setCompleted(true);
      notifyAttentionRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the checklist.");
    } finally {
      setBusy(false);
    }
  }

  if (!preparation && !error && !completed) return null;

  return <section className="mt-3 space-y-3 rounded-xl border border-[#143d1a]/25 bg-[var(--surface)] p-4">
    {preparation && !preparation.clockedIn && <>
      <button type="button" disabled={busy} onClick={() => void clockIn()} className="rounded-lg bg-[#143d1a] px-4 py-2 font-extrabold text-white disabled:opacity-50">
        Clock In for Equipment Preparation
      </button>
      <p className="text-sm text-[var(--muted)]">Tap when you arrive at the equipment unit. This starts paid preparation time.</p>
    </>}
    {preparation?.clockedIn && <details>
      <summary className="cursor-pointer rounded-lg py-2 font-extrabold text-[var(--brand-green)]">
        Daily Equipment Preparation
        <span className="ml-2 inline-block text-sm font-medium text-[var(--muted)]">
          {preparation.requirements.filter((_, index) => checked[index]).length} of {preparation.requirements.length} checked
        </span>
      </summary>
      <form className="mt-3 space-y-3" onSubmit={event => { event.preventDefault(); void submit(preparation.requirements); }}>
        <fieldset disabled={busy} className="space-y-4">
          <legend className="sr-only">Equipment checklist</legend>
          <p className="text-sm text-[var(--muted)]">Check each item once it is safe and sufficient for today’s work.</p>
          {[
            { title: "Equipment & supplies", safety: false },
            { title: "Safety checks", safety: true },
          ].map(group => {
            const items = preparation.requirements
              .map((item, index) => ({ item, index }))
              .filter(({ item }) => item.key.startsWith("safety:") === group.safety);
            if (!items.length) return null;
            return <div key={group.title} className="overflow-hidden rounded-lg border">
              <h4 className="bg-neutral-100 px-3 py-2 text-sm font-bold text-[#143d1a]">{group.title}</h4>
              <div className="divide-y">
                {items.map(({ item, index }) => <label key={`${item.key}:${index}`} className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                  <input type="checkbox" className="size-5 shrink-0 accent-[#143d1a]" checked={Boolean(checked[index])} onChange={event => setChecked(values => ({ ...values, [index]: event.target.checked }))} />
                  <span className="min-w-0">
                    <span className="block font-medium">{item.name}</span>
                    {!group.safety && item.minimum > 0 && <span className="block text-xs text-[var(--muted)]">Minimum {item.minimum}{item.unit === "each" ? "" : ` ${item.unit}`}</span>}
                  </span>
                </label>)}
              </div>
            </div>;
          })}
        </fieldset>
        <button type="submit" disabled={busy || preparation.requirements.some((_, index) => !checked[index])} className="rounded-lg bg-[#143d1a] px-4 py-2 font-bold text-white disabled:opacity-50">
          Submit Checklist &amp; Clock Out
        </button>
      </form>
    </details>}
    {completed && <p role="status" className="text-sm font-semibold">Checklist saved. Equipment preparation time is recorded.</p>}
    {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
  </section>;
}
