"use client";

import { useEffect, useState } from "react";
import { NewHirePacket } from "@/components/onboarding/NewHirePacket";
import { packetDocumentKeys, packetDocuments, type PacketDocument } from "@/lib/onboarding/packet";

const endpoint = "/api/employees/onboarding/packet";

export function PacketControls({ caseId, position, hourlyRate, canEdit }: {
  caseId: string;
  position: string;
  hourlyRate: number;
  canEdit: boolean;
}) {
  const [documents, setDocuments] = useState<PacketDocument[] | null>(null);
  const [category, setCategory] = useState<PacketDocument>("offer");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${endpoint}?caseId=${caseId}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load packet files.");
        setDocuments(data.documents);
      })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [caseId]);

  return <details className="space-y-4 rounded-lg border p-4">
    <summary className="cursor-pointer font-bold">Preview New-Hire Packet</summary>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {canEdit && <form className="space-y-2" onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const payload = new FormData(form);
      payload.set("caseId", caseId);
      setBusy(true);
      setError("");
      try {
        const response = await fetch(endpoint, { method: "POST", body: payload });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not save the PDF.");
        setDocuments(previous => packetDocumentKeys.filter(key => key === category || previous?.includes(key)));
        form.reset();
        setCategory("offer");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not save the PDF.");
      } finally {
        setBusy(false);
      }
    }}>
      <p className="text-sm">The employee handbook is included automatically. Upload a handbook PDF here if this hire needs a different version. Add any other employee-facing PDFs before sending. Check that each PDF is for this hire. Keep tax forms, identity documents, bank details, and screening reports in their designated systems.</p>
      <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Document type
          <select name="document" value={category} onChange={event => setCategory(event.target.value as PacketDocument)} className="block rounded border p-2">
            {packetDocumentKeys.map(key => <option key={key} value={key}>{packetDocuments[key]}</option>)}
          </select>
        </label>
        <label className="text-sm">PDF (up to 4 MB)
          <input required type="file" name="file" accept="application/pdf,.pdf" className="block" />
        </label>
        <button className="rounded border px-3 py-2 font-semibold" type="submit">{busy ? "Saving…" : "Save PDF"}</button>
      </fieldset>
    </form>}
    {documents && <NewHirePacket position={position} hourlyRate={hourlyRate} minimumShiftHours={2} documents={documents} />}
  </details>;
}
