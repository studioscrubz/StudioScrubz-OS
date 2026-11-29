"use client";
import { useState } from "react";
import { inventoryAction } from "@/lib/services/inventory";
import { confirmEquipmentResponsibility } from "@/lib/services/equipmentAccountability";
type Requirement = { key: string; name: string; minimum: number; target: number; threshold: number | null; unit: string; version: string };
export function EquipmentReadinessChecklist({ jobId, disabled = false, onBegin, onEnded, onConfirmed }: { jobId: string; disabled?: boolean; onBegin?: () => void; onEnded?: () => void; onConfirmed?: () => void }) {
  const [requirements, setRequirements] = useState<Requirement[] | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function load() {
    onBegin?.();
    setBusy(true); setError(null);
    try { await inventoryAction("inventory_begin_preparation", { p_job: jobId }); const rows = await inventoryAction<Requirement[]>("inventory_job_requirements", { p_job: jobId }); setRequirements(rows); setChecked({}); setConfirmed(false); setNotice(null); setKey(crypto.randomUUID()); }
    catch (e) { setError(e instanceof Error ? e.message : "Checklist could not be loaded"); } finally { setBusy(false); }
  }
  function change(itemKey: string, value: boolean) {
    setChecked(previous => ({ ...previous, [itemKey]: value }));
    setKey(crypto.randomUUID());
  }
  async function submit() {
    if (!requirements || busy || disabled || confirmed || requirements.some(item => !checked[item.key])) return;
    const results = requirements.map(item => ({ key: item.key, status: "checked", quantity: item.minimum, notes: "" }));
    setBusy(true); setError(null); setNotice(null);
    try {
      const ready = await inventoryAction<boolean>("inventory_submit_inspection", { p_id: key, p_job: jobId, p_requirements: requirements, p_results: results });
      if (ready) { await confirmEquipmentResponsibility(jobId); setConfirmed(true); setNotice("Equipment readiness confirmed."); onConfirmed?.(); }
      else { setNotice("Inspection saved with exceptions. Resolve missing supplies or unsafe equipment before readiness can be approved."); setKey(crypto.randomUUID()); }
    } catch (e) { setError(e instanceof Error ? e.message : "Inspection failed"); } finally { setBusy(false); }
  }
  return <section className="mt-3 space-y-3 rounded-lg border bg-white p-3">
    {!requirements && <button type="button" disabled={disabled || busy} onClick={() => void load()} className="rounded-lg bg-[#143d1a] px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? "Loading…" : "Check Equipment — begin paid preparation"}</button>}
    {requirements && <button type="button" disabled={disabled || busy} onClick={() => { setBusy(true); void inventoryAction("inventory_end_preparation", { p_job: jobId }).then(() => { setRequirements(null); onEnded?.(); setNotice("Paid preparation ended. Time is recorded in the existing payroll ledger."); }).catch(e => setError(e instanceof Error ? e.message : "Preparation could not be ended")).finally(() => setBusy(false)); }} className="ml-2 rounded-lg border px-3 py-2 text-sm font-bold disabled:opacity-50">End preparation without starting job</button>}
    {requirements && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <fieldset disabled={disabled || busy || confirmed} className="space-y-2">
        <legend className="text-sm font-bold">Equipment checklist</legend>
        <p className="text-xs">Check each item once it is present, safe, and sufficient for the job.</p>
        {requirements.map(item => <label key={item.key} className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={!!checked[item.key]} onChange={event => change(item.key, event.target.checked)} />
          <span>{item.name}{item.minimum > 1 && <span className="text-neutral-600"> · at least {item.minimum} {item.unit}</span>}</span>
        </label>)}
      </fieldset>
      {!confirmed && <button type="submit" disabled={busy || disabled || requirements.some(item => !checked[item.key])} className="rounded-lg bg-[#143d1a] px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Submit Checklist</button>}
    </form>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}{notice && <p role="status" className="text-sm">{notice}</p>}
  </section>;
}
