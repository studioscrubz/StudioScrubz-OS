"use client";

import { useState, useSyncExternalStore } from "react";

const subscribe = () => () => {};
const isSupported = () => /iPhone/i.test(navigator.userAgent) && window.location.hostname === "app.studioscrubz.com";
const serverSnapshot = () => false;

export function TapToPayButton({ invoiceId }: { invoiceId: string }) {
  const supported = useSyncExternalStore(subscribe, isSupported, serverSnapshot);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [launched, setLaunched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function prepare() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/tap-to-pay`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Tap to Pay could not be prepared.");
      if (typeof data.url !== "string" || !data.url.startsWith("square-commerce-v1://payment/create?data=")) {
        throw new Error("The Square link could not be opened.");
      }
      setUrl(data.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Tap to Pay could not be prepared.");
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return null;
  const action = "inline-block rounded-xl bg-[#143d1a] px-4 py-2 font-bold text-white";
  return <div className="my-4">
    {launched ? <p role="status">Complete Tap to Pay in Square. Check Square before attempting another charge.</p>
      : url ? <a className={action} href={url} onClick={() => setLaunched(true)}>Open Square</a>
      : <button type="button" className={action} disabled={busy} onClick={prepare}>{busy ? "Preparing…" : "Tap to Pay"}</button>}
    {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
  </div>;
}
