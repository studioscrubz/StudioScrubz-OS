"use client";

import { useRef, useState } from "react";
import { type LjWorkOrder, workOrderNumberPattern } from "@/lib/jobs/ljWorkOrder";

const input = "mt-2 block w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm";

export function LjWorkOrderFields({ onReview }: { onReview: (order: LjWorkOrder | null) => void }) {
  const request = useRef(0);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState<LjWorkOrder[]>([]);
  const [number, setNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [site, setSite] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState("");

  function resetReview() {
    setReviewed(false);
    onReview(null);
  }

  function select(order?: LjWorkOrder) {
    setNumber(order?.number ?? "");
    setNotes(order?.notes ?? "");
    setSite(order?.site ?? "");
    resetReview();
  }

  async function load(file?: File) {
    const current = ++request.current;
    setFileName("");
    setOrders([]);
    setError("");
    select();
    setBusy(Boolean(file));
    if (!file) return;
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error("Choose a PDF smaller than 15 MB.");
      if (await file.slice(0, 5).text() !== "%PDF-") throw new Error("Choose a valid PDF work order.");
      const { readLjWorkOrderPdf } = await import("@/lib/jobs/readLjWorkOrderPdf");
      const found = await readLjWorkOrderPdf(file);
      if (current !== request.current) return;
      setFileName(file.name);
      setOrders(found);
      if (found.length === 1) select(found[0]);
      if (!found.length) setError("No work order was recognized. Enter the number and notes from the PDF.");
    } catch (cause) {
      if (current === request.current) setError(cause instanceof Error ? cause.message : "The PDF could not be read.");
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  const needsSelection = orders.length > 1 && !site && !number;
  const canReview = !busy && Boolean(fileName && workOrderNumberPattern.test(number.trim()) && notes.trim());
  return <section className="rounded-xl border p-5">
    <h3 className="font-extrabold text-[#143d1a]">LJ Work Order</h3>
    <label className="mt-4 block text-sm font-semibold">Work order PDF (required)
      <input className={input} type="file" accept="application/pdf,.pdf" onChange={(event) => void load(event.target.files?.[0])}/>
    </label>
    {busy && <p role="status" className="mt-2 text-sm">Reading work order…</p>}
    {error && <p role="status" className="mt-2 text-sm text-red-800">{error}</p>}
    {fileName && <div className="mt-4 space-y-4">
      {orders.length > 1 && <label className="block text-sm font-semibold">Work order for this job
        <select className={input} defaultValue="" onChange={(event) => select(orders.find(order => order.number === event.target.value))}>
          <option value="">Select a work order</option>
          {orders.map(order => <option key={order.number} value={order.number}>{order.number}{order.site ? ` · ${order.site}` : ""}</option>)}
        </select>
      </label>}
      {!needsSelection && <>
        <label className="block text-sm font-semibold">Work order number
          <input className={input} value={number} maxLength={80} onChange={(event) => { setNumber(event.target.value); resetReview(); }}/>
        </label>
        <label className="block text-sm font-semibold">Internal job notes from work order
          <textarea className={`${input} min-h-32`} maxLength={12000} value={notes} onChange={(event) => { setNotes(event.target.value); resetReview(); }}/>
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={reviewed} disabled={!canReview} onChange={(event) => {
            setReviewed(event.target.checked);
            onReview(event.target.checked ? { number: number.trim().toUpperCase(), site, notes: notes.trim() } : null);
          }}/>
          I reviewed the work order and confirmed it matches this job.
        </label>
      </>}
    </div>}
  </section>;
}
