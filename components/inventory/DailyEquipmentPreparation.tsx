"use client";

import { useEffect, useRef, useState } from "react";
import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";
import { notifyAttentionRefresh, notifyJobProgressChanged } from "@/lib/attentionEvents";
import { inventoryAction } from "@/lib/services/inventory";

type Requirement = { key: string; name: string; minimum: number; unit: string };
type Preparation = { clockedIn: false } | { clockedIn: true; requirements: Requirement[] };

export function DailyEquipmentPreparation() {
  const [preparation, setPreparation] = useState<Preparation | null>(null);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  const refreshVersion = useRef(0);
  const actionPending = useRef(false);
  async function refreshPreparation() {
    if (actionPending.current) return;
    const version = ++refreshVersion.current;
    try {
      const value = await inventoryAction<Preparation | null>("get_daily_equipment_preparation", {});
      if (version !== refreshVersion.current) return;
      setPreparation(value);
      if (!value?.clockedIn) setChecked({});
    } catch (cause) {
      if (version === refreshVersion.current) setError(cause instanceof Error ? cause.message : "Unable to load equipment preparation.");
    }
  }

  useOperationalRealtime(["jobs", "time_entries"], refreshPreparation);
  useEffect(() => {
    const initialLoad = window.setTimeout(() => void refreshPreparation(), 0);
    return () => { window.clearTimeout(initialLoad); refreshVersion.current += 1; };
  }, []);

  async function clockIn() {
    actionPending.current = true;
    refreshVersion.current += 1;
    setBusy(true);
    setError(null);
    try {
      setPreparation(await inventoryAction<Preparation | null>("clock_in_daily_equipment_preparation", {}));
      notifyAttentionRefresh();
      notifyJobProgressChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to clock in for preparation.");
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  async function submit(requirements: Requirement[]) {
    if (requirements.some((_, index) => !checked[index])) return;
    actionPending.current = true;
    refreshVersion.current += 1;
    setBusy(true);
    setError(null);
    try {
      await inventoryAction("submit_daily_equipment_preparation", { p_checked: requirements });
      setPreparation(null);
      setChecked({});
      setCompleted(true);
      notifyAttentionRefresh();
      notifyJobProgressChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the checklist.");
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  if (!preparation && !error && !completed) return null;

  const checklistRows: { item: Requirement; indexes: number[] }[] = [];
  const towelIndexes: number[] = [];
  const requirements = preparation?.clockedIn ? preparation.requirements : [];
  requirements.forEach((item, index) => {
    const isSafetyCheck = item.key.startsWith("safety:");
    if (!isSafetyCheck && (/\bmicrofib(?:er|re)\b/i.test(item.name) || (/\btowels?\b/i.test(item.name) && /\b(?:blue|gray|grey|green|orange|red|yellow)\b/i.test(item.name)))) {
      if (towelIndexes.length === 0) {
        checklistRows.push({ item: { ...item, name: "Microfiber towels", minimum: 0 }, indexes: towelIndexes });
      }
      towelIndexes.push(index);
    } else {
      checklistRows.push({ item, indexes: [index] });
    }
  });

  return <section className="mt-3 space-y-3 rounded-xl border border-[#143d1a]/25 bg-[var(--surface)] p-4">
    {preparation && !preparation.clockedIn && <>
      <button type="button" disabled={busy} onClick={() => void clockIn()} className="rounded-lg bg-[#143d1a] px-4 py-2 font-extrabold text-white disabled:opacity-50">
        Clock In for Equipment Preparation
      </button>
      <p className="text-sm text-[var(--muted)]">Tap when you arrive at the equipment unit. This starts paid preparation time.</p>
    </>}
    {preparation?.clockedIn && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(preparation.requirements); }}>
      <fieldset disabled={busy} className="space-y-4">
        <legend className="font-extrabold text-[var(--brand-green)]">Daily Equipment Preparation</legend>
        <p className="text-sm text-[var(--muted)]">Check each item once it is safe and sufficient for today’s work.</p>
        <p className="text-sm font-semibold" role="status">
          {checklistRows.filter(row => row.indexes.every(index => checked[index])).length} of {checklistRows.length} checked
        </p>
        {[
          { title: "Equipment & supplies", safety: false },
          { title: "Safety checks", safety: true },
        ].map(group => {
          const items = checklistRows.filter(({ item }) => item.key.startsWith("safety:") === group.safety);
          if (!items.length) return null;
          return <div key={group.title} className="overflow-hidden rounded-lg border">
            <h4 className="bg-neutral-100 px-3 py-2 text-sm font-bold text-[#143d1a]">{group.title}</h4>
            <div className="divide-y">
              {items.map(({ item, indexes }) => <label key={indexes[0]} className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                <input type="checkbox" className="size-5 shrink-0 accent-[#143d1a]" checked={indexes.every(index => checked[index])} onChange={event => {
                  const isChecked = event.target.checked;
                  setChecked(values => {
                    const next = { ...values };
                    for (const index of indexes) next[index] = isChecked;
                    return next;
                  });
                }} />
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
    </form>}
    {completed && <p role="status" className="text-sm font-semibold">Checklist saved. Equipment preparation time is recorded.</p>}
    {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
  </section>;
}
