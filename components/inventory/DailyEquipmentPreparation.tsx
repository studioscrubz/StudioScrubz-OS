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
    {preparation?.clockedIn && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(preparation.requirements); }}>
      <fieldset disabled={busy} className="space-y-2">
        <legend className="font-extrabold text-[var(--brand-green)]">Daily Equipment Preparation</legend>
        <p className="text-sm text-[var(--muted)]">Check each item once it is safe and sufficient for today’s work.</p>
        {preparation.requirements.map((item, index) => <label key={`${item.key}:${index}`} className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={Boolean(checked[index])} onChange={event => setChecked(values => ({ ...values, [index]: event.target.checked }))} />
          <span>{item.name}{item.minimum > 1 && ` · at least ${item.minimum} ${item.unit}`}</span>
        </label>)}
      </fieldset>
      <button type="submit" disabled={busy || preparation.requirements.some((_, index) => !checked[index])} className="rounded-lg bg-[#143d1a] px-4 py-2 font-bold text-white disabled:opacity-50">
        Submit Checklist &amp; Clock Out
      </button>
    </form>}
    {completed && <p role="status" className="text-sm font-semibold">Checklist saved. Equipment preparation time is recorded.</p>}
    {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
  </section>;
}
