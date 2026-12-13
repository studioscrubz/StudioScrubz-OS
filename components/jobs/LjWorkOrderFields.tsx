"use client";

import { useRef, useState } from "react";
import { type LjWorkOrder, workOrderNumberPattern } from "@/lib/jobs/ljWorkOrder";

const input = "mt-2 block w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm";

export function LjWorkOrderFields({ onReview, reviewed }: { onReview: (order: LjWorkOrder | null) => void; reviewed: boolean }) {
  const request = useRef(0);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState<LjWorkOrder[]>([]);
  const [number, setNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<LjWorkOrder>();
  const [error, setError] = useState("");

  function resetReview() {
    onReview(null);
  }

  function select(order?: LjWorkOrder) {
    setNumber(order?.number ?? "");
    setNotes(order?.notes ?? "");
    setSelectedOrder(order);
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
      if (file.size > 15 * 1024 * 1024) throw new Error("Choose a PDF or JPEG smaller than 15 MB.");
      const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
      const isPdf = new TextDecoder().decode(header) === "%PDF-";
      const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      if (!isPdf && !isJpeg) throw new Error("Choose a valid PDF or JPEG work order.");
      if (current !== request.current) return;
      if (isJpeg) setFileName(file.name);
      const found = isJpeg
        ? await import("@/lib/jobs/readLjWorkOrderJpeg").then(module => module.readLjWorkOrderJpeg(file))
        : await import("@/lib/jobs/readLjWorkOrderPdf").then(module => module.readLjWorkOrderPdf(file));
      if (current !== request.current) return;
      setFileName(file.name);
      setOrders(found);
      if (found.length === 1) select(found[0]);
      if (!found.length) setError("No work order number was recognized. Enter it from the document.");
    } catch (cause) {
      if (current === request.current) setError(cause instanceof Error ? cause.message : "The PDF could not be read.");
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  const needsSelection = orders.length > 1 && !selectedOrder;
  const canReview = !busy && Boolean(fileName && workOrderNumberPattern.test(number.trim()));
  return <section className="rounded-xl border p-5">
    <h3 className="font-extrabold text-[#143d1a]">LJ Work Order</h3>
    <label className="mt-4 block text-sm font-semibold">Work order PDF or JPEG
      <input className={input} type="file" accept="application/pdf,image/jpeg,.pdf,.jpg,.jpeg" onChange={(event) => void load(event.target.files?.[0])}/>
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
            onReview(event.target.checked ? { ...selectedOrder, number: number.trim().toUpperCase(), site: selectedOrder?.site ?? "", notes: notes.trim() } : null);
          }}/>
          Use this work order to fill in the job. Review the populated fields before saving.
        </label>
      </>}
    </div>}
  </section>;
}
