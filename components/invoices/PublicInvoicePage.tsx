"use client";

import { invoiceDisplayItems } from "@/lib/invoices/displayItems";
import { DocumentBrandFooter } from "@/components/branding/DocumentBrand";
import { useEffect, useState, type ReactNode } from "react";
import { getPublicInvoice, getPublicInvoicePaymentConfirmation } from "@/lib/services/publicInvoices";
import { outstandingInvoiceDepositCents } from "@/lib/invoiceDeposit";
import type { PublicInvoice, PublicInvoicePhoto } from "@/types/publicInvoice";

type ConfirmationState = "idle" | "checking" | "delayed" | "failed" | "cancelled" | "complete";

export function PublicInvoicePage({ token, paymentPending = false }: { token: string; paymentPending?: boolean }) {
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmationState, setConfirmationState] = useState<ConfirmationState>(paymentPending ? "checking" : "idle");
  const [photos, setPhotos] = useState<PublicInvoicePhoto[]>([]);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [photosLoading, setPhotosLoading] = useState(true);
  const [photosError, setPhotosError] = useState<string | null>(null);
  const [photoLoadState, setPhotoLoadState] = useState<Record<string, "loaded" | "failed">>({});
  async function load() {
    setLoading(true); setError(null);
    try { setInvoice(await getPublicInvoice(token)); }
    catch (cause) { setError(message(cause)); }
    finally { setLoading(false); }
  }
  useEffect(() => { let active=true;void getPublicInvoice(token).then(value=>{if(active)setInvoice(value)}).catch(cause=>{if(active)setError(message(cause))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}; }, [token]);
  useEffect(() => {
    let active = true;
    setPhotosLoading(true); setPhotosError(null); setPhotoLoadState({});
    void fetch(`/api/public/invoices/${encodeURIComponent(token)}/photos`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Service photos could not be loaded.");
        return response.json() as Promise<{ photos: PublicInvoicePhoto[] }>;
      })
      .then((body) => { if (active) setPhotos(body.photos); })
      .catch(() => { if (active) { setPhotos([]); setPhotosError("Service photos are unavailable. Refresh before printing."); } })
      .finally(() => { if (active) setPhotosLoading(false); });
    return () => { active = false; };
  }, [token, photoRevision]);
  useEffect(() => { if(!paymentPending)return;let active=true,attempts=0,timer:ReturnType<typeof setTimeout>;const poll=()=>{void Promise.all([getPublicInvoice(token),getPublicInvoicePaymentConfirmation(token).catch(()=>null)]).then(([value,status])=>{if(!active)return;setInvoice(value);attempts++;if(value.status==="Paid"||value.balance_due<=0){setConfirmationState("complete");return}if(status==="Failed"){setConfirmationState("failed");return}if(status==="Cancelled"){setConfirmationState("cancelled");return}if(attempts<15)timer=setTimeout(poll,2000);else setConfirmationState("delayed")}).catch(()=>{attempts++;if(!active)return;if(attempts<15)timer=setTimeout(poll,2000);else setConfirmationState("delayed")})};timer=setTimeout(poll,1500);return()=>{active=false;clearTimeout(timer)}; }, [paymentPending,token]);
  if (loading) return <Shell><p className="p-8">Loading your Invoice...</p></Shell>;
  if (error || !invoice) return <Shell><div className="p-8"><h1 className="text-2xl font-bold text-[#143d1a]">Invoice unavailable</h1><p className="mt-3 text-neutral-600">{error}</p></div></Shell>;
  const depositDueCents = outstandingInvoiceDepositCents(invoice.total, invoice.amount_paid, Boolean(invoice.deposit_requested));
  const payable = !invoice.customer_notes?.match(/Payment method: Zelle(?: only|, unless previously agreed upon)\./) && invoice.balance_due > 0 && !["Draft", "Paid", "Cancelled", "Archived"].includes(invoice.status);
  const awaitingConfirmation = confirmationState === "checking" || confirmationState === "delayed";
  const paid = invoice.status === "Paid" || invoice.balance_due <= 0;
  const totalReceived = invoice.payments.reduce((sum, payment) => sum + payment.received_amount, 0);
  const totalUnapplied = invoice.payments.reduce((sum, payment) => sum + payment.unapplied_amount, 0);
  const readyPhotoCount = photos.filter((photo) => photoLoadState[photo.id] === "loaded").length;
  const photoFailed = photos.some((photo) => photoLoadState[photo.id] === "failed");
  const printReady = !photosLoading && !photosError && !photoFailed && readyPhotoCount === photos.length;
  const printStatus = photosError || (photoFailed ? "At least one service photo failed to load. Refresh before printing." :
    photosLoading ? "Preparing invoice service photos…" :
    !printReady ? `Loading service photos (${readyPhotoCount}/${photos.length})…` : null);
  return <Shell>
    <article className="p-6 sm:p-10">
      <header className="invoice-branded-header overflow-hidden rounded-xl border border-[#d9e5d4]"><picture><source srcSet="/branding/document-banner.jpg"/><img src="/branding/studioscrubz-logo.png" alt="StudioScrubz logo" className="block h-auto w-full"/></picture><div className="sr-only">{invoice.business_name} · {invoice.tagline||"No mess. No stress."}</div><div className="flex flex-wrap items-end justify-between gap-3 bg-white px-6 py-5"><div><h1 className="text-4xl font-extrabold tracking-wide text-[#143d1a]">INVOICE</h1><p className="mt-2 font-bold text-[#143d1a]">{invoice.invoice_number}</p></div><div className="rounded-lg bg-[#f0f5eb] px-4 py-3 text-right text-xs"><p><b className="text-[#143d1a]">Invoice Date:</b> {date(invoice.issue_date)}</p><p className="mt-1"><b className="text-[#143d1a]">Due Date:</b> {invoice.due_date?date(invoice.due_date):"Due on receipt"}</p></div></div></header>
      {paid&&<section className="mt-6 rounded-xl border-2 border-green-500 bg-green-50 p-6 text-center"><p className="text-sm font-extrabold uppercase tracking-[.18em] text-green-700">Payment Complete</p><h2 className="mt-2 text-4xl font-extrabold text-green-800">PAID</h2><p className="mt-3 font-bold text-green-900">Amount Paid: {money(invoice.amount_paid)}</p><p className="mt-1 text-green-800">Balance Due: {money(invoice.balance_due)}</p></section>}
      <div className="mt-7 grid gap-6 sm:grid-cols-2"><Block title="Bill To" rows={[["Client / Company",invoice.client_name||"-"],["Property / Site",invoice.property_name||"-"]]}/><Block title="Invoice Details" rows={[["Status",invoice.status],["Issue Date",date(invoice.issue_date)],["Due Date",invoice.due_date?date(invoice.due_date):"Due on receipt"],["Source",source(invoice)],["Service",invoice.service_name||"-"]]}/></div>
      {invoice.is_consolidated&&<><h2 className="mt-8 text-lg font-extrabold text-[#143d1a]">Jobs & Service Locations</h2><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[700px] text-sm"><thead className="bg-[#143d1a] text-white"><tr><th className="p-3 text-left">Job</th><th className="p-3 text-left">Location</th><th className="p-3 text-left">Service</th><th className="p-3 text-left">Date</th><th className="p-3 text-right">Amount</th></tr></thead><tbody>{invoice.job_lines.map(line=><tr key={line.id} className="border-b"><td className="p-3 font-bold">{line.job_number_snapshot}</td><td className="p-3">{line.property_name_snapshot}<small className="block text-neutral-500">{line.property_address_snapshot}</small></td><td className="p-3">{line.service_name_snapshot}</td><td className="p-3">{date(line.service_date_snapshot)}</td><td className="p-3 text-right font-bold">{money(line.amount)}</td></tr>)}</tbody></table></div></>}
      {invoiceDisplayItems(invoice).length>0&&<><h2 className="mt-8 text-lg font-extrabold text-[#143d1a]">Services</h2><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead className="bg-[#143d1a] text-white"><tr><th className="p-3 text-left">Description</th><th className="p-3 text-right">Quantity</th><th className="p-3 text-right">Rate</th><th className="p-3 text-right">Amount</th></tr></thead><tbody>{invoiceDisplayItems(invoice).map(item=><tr key={item.id} className="border-b"><td className="p-3">{item.description}</td><td className="p-3 text-right">{item.quantity}</td><td className="p-3 text-right">{money(item.rate)}</td><td className="p-3 text-right font-bold">{money(item.amount)}</td></tr>)}</tbody></table></div></>}
      <div className="ml-auto mt-6 max-w-sm rounded-xl border border-[#bfd9a7] bg-[#eef5e7] p-5"><Block title="Totals" rows={[["Subtotal",money(invoice.subtotal)],...(invoice.discount>0?[["Discount",`-${money(invoice.discount)}`]]:[]),...(invoice.tax>0?[["Tax",money(invoice.tax)]]:[]),["Total",money(invoice.total)],["Full Payments Received",money(totalReceived)],["Applied to Invoice",money(invoice.amount_paid)],...(totalUnapplied>0?[["Unapplied Customer Credit",money(totalUnapplied)]]:[]),["Remaining Balance",money(invoice.balance_due)],...(depositDueCents > 0 ? [["Deposit Due", money(depositDueCents / 100)] as [string, string]] : [])]}/></div>
      {invoice.payments.length>0&&<section className="mt-8"><h2 className="text-lg font-extrabold text-[#143d1a]">Payments Received</h2>{invoice.payments.map((payment,index)=><div key={`${payment.payment_date}-${index}`} className="mt-2 rounded-lg border p-3 text-sm"><div className="flex justify-between gap-4"><span>{date(payment.payment_date)} - {payment.payment_method}</span><b>{money(payment.received_amount)}</b></div>{payment.received_amount!==payment.amount&&<p className="mt-1 text-neutral-600">Applied to Invoice: <b>{money(payment.amount)}</b></p>}{payment.tip_amount>0&&<p className="mt-1 text-neutral-600">Tip: <b>{money(payment.tip_amount)}</b></p>}{payment.unapplied_amount>0&&<p className="mt-1 font-bold text-amber-800">Unapplied Customer Credit: {money(payment.unapplied_amount)}</p>}</div>)}</section>}
      {invoice.customer_notes&&<section className="invoice-customer-notes mt-8"><h2 className="text-lg font-extrabold text-[#143d1a]">Invoice Notes</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-neutral-700">{invoice.customer_notes}</p></section>}{invoice.terms&&<section className="mt-8 rounded-xl border border-[#dce8d0] bg-[#f4f8ef] p-5"><h2 className="text-lg font-extrabold text-[#143d1a]">Payment Terms</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-neutral-700">{invoice.terms.replace(/\?{2,}/g," ")}</p></section>}
      {photos.length>0&&<section className="invoice-service-photos mt-8">
        <h2 className="text-lg font-extrabold text-[#143d1a]">Service Photos</h2>
        <div className="invoice-service-photo-pages mt-3">
          {Array.from({ length: Math.ceil(photos.length / 4) }, (_, pageIndex) =>
            <div className="invoice-service-photo-sheet" key={pageIndex}>
              {[0, 1].map((rowIndex) => {
                const pair = photos.slice(pageIndex * 4 + rowIndex * 2, pageIndex * 4 + rowIndex * 2 + 2);
                return pair.length ? <div className="invoice-service-photo-row grid grid-cols-2 gap-3" key={rowIndex}>
                  {pair.map((photo) => <figure key={photo.id} className="invoice-service-photo min-w-0 rounded-lg border border-neutral-200 bg-white p-2">
                    <img src={`${photo.url}?revision=${photoRevision}`} alt={photo.caption||photo.originalFilename} loading="eager"
                      onLoad={() => setPhotoLoadState((current) => current[photo.id] === "loaded" ? current : { ...current, [photo.id]: "loaded" })}
                      onError={() => setPhotoLoadState((current) => current[photo.id] === "failed" ? current : { ...current, [photo.id]: "failed" })}
                      className={`max-h-56 w-full object-contain ${photoLoadState[photo.id] === "loaded" ? "block" : "hidden"}`}/>
                    {photoLoadState[photo.id] !== "loaded" && <p className="invoice-photo-state p-3 text-center text-xs text-neutral-600">
                      {photoLoadState[photo.id] === "failed" ? "Photo unavailable. Retry photos below." : "Loading photo…"}
                    </p>}
                    {photo.caption&&<figcaption className="p-2 text-xs text-neutral-600">{photo.caption}</figcaption>}
                  </figure>)}
                </div> : null;
              })}
            </div>)}
        </div>
      </section>}
      <footer className="mt-10 rounded-xl bg-[#143d1a] px-5 py-6 text-center text-sm text-white"><p className="mb-3 text-base font-extrabold italic text-[#e7cb56]">No mess. No stress.</p>{[invoice.business_email,invoice.business_phone,invoice.website].filter(Boolean).join(" | ")}<br/>{[invoice.address,invoice.city,invoice.state,invoice.zip].filter(Boolean).join(", ")}</footer>
    <DocumentBrandFooter /></article>
    <section className="border-t bg-neutral-50 p-6 print:hidden">
      {payable && depositDueCents > 0 && (
        <div className="mb-4 rounded-lg border bg-white p-4">
          <p className="font-bold">Zelle deposit due · {money(depositDueCents / 100)}</p>
          <p className="mt-1 text-sm text-neutral-700">
            {invoice.zelle_deposit_recipient?.name && invoice.zelle_deposit_recipient.phone
              ? <>Send the deposit to {invoice.zelle_deposit_recipient.name} at {invoice.zelle_deposit_recipient.phone} via Zelle.</>
              : <>Contact StudioScrubz for the Zelle recipient details.</>} Include invoice {invoice.invoice_number} in the memo.
            Your balance updates after StudioScrubz confirms and records the payment.
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-3">{payable&&depositDueCents===0&&!awaitingConfirmation&&<button disabled={checkoutBusy} className="rounded-lg bg-[#143d1a] px-5 py-2.5 font-bold text-white disabled:opacity-50" onClick={()=>void startCheckout()}>{checkoutBusy?"Preparing secure checkout...":invoice.amount_paid > 0 ? "Pay Remaining Balance" : "Pay Invoice"}</button>}<button disabled={!printReady} className="rounded-lg border px-5 py-2.5 font-bold text-[#143d1a] disabled:cursor-not-allowed disabled:opacity-50" onClick={()=>window.print()}>{printReady?"Print / Save as PDF":"Preparing photos…"}</button><button className="rounded-lg border px-5 py-2.5 font-bold text-[#143d1a]" onClick={()=>void load()}>Refresh</button></div>{printStatus&&<div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="status" className={`text-sm ${photosError||photoFailed?"text-red-700":"text-neutral-600"}`}>{printStatus}</p>
          {(photosError||photoFailed)&&<button type="button" className="rounded-lg border border-[#143d1a] px-3 py-2 text-xs font-bold text-[#143d1a]" onClick={()=>setPhotoRevision((value)=>value+1)}>Retry Photos</button>}
        </div>}{checkoutError&&<p className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-700">{checkoutError}</p>}{paid?<p className="mt-4 rounded-lg bg-green-50 p-4 font-bold text-green-800">Payment Complete. Thank you for your payment.</p>:invoice.status==="Cancelled"||invoice.status==="Archived"?<p className="mt-4 rounded-lg bg-neutral-200 p-4 font-bold">This Invoice is {invoice.status.toLowerCase()} and cannot be paid.</p>:confirmationState==="checking"?<p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm font-bold text-amber-900">Payment received by Square. Confirming your payment...</p>:confirmationState==="delayed"?<p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">Your payment is still being confirmed. Refresh this page in a moment.</p>:confirmationState==="failed"?<p className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-800">Your payment was not completed. No charge was recorded by StudioScrubz. You may try again.</p>:confirmationState==="cancelled"?<p className="mt-4 rounded-lg bg-neutral-100 p-4 text-sm text-neutral-700">Checkout was cancelled and no payment was recorded. You may return to payment when ready.</p>:null}</section>
  </Shell>;

  async function startCheckout(){setCheckoutBusy(true);setCheckoutError(null);try{const response=await fetch(`/api/public/invoices/${encodeURIComponent(token)}/square-checkout`,{method:"POST"});const body=await response.json() as {checkoutUrl?:string;error?:string};if(!response.ok||!body.checkoutUrl)throw new Error(body.error||"Secure checkout could not be prepared.");window.location.assign(body.checkoutUrl)}catch(cause){setCheckoutError(message(cause));setCheckoutBusy(false)}}
}

function source(invoice: PublicInvoice) { if(invoice.is_consolidated)return`Consolidated Jobs (${invoice.job_lines.length})`;if(invoice.contract_billing_type){const period=invoice.billing_period_start?` - ${new Date(`${invoice.billing_period_start}T12:00:00`).toLocaleDateString("en-US",{month:"long",year:"numeric"})}`:"";return `${invoice.agreement_number||"Agreement"} - ${invoice.contract_billing_type}${period}`;}return invoice.job_number?invoice.job_number:"Service Invoice"; }
function Block({title,rows}:{title:string;rows:string[][]}){return <section><h2 className="font-extrabold text-[#143d1a]">{title}</h2>{rows.map(([label,value])=><div key={label} className="mt-2 flex justify-between gap-4 text-sm"><span className="text-neutral-500">{label}</span><b className="text-right">{value}</b></div>)}</section>}
function Shell({children}:{children:ReactNode}){return <main id="public-invoice" className="document-print-root min-h-screen bg-[#f5f6f4] px-4 py-10 print:min-h-0 print:bg-white print:p-0"><div className="mx-auto max-w-4xl overflow-hidden rounded-2xl border bg-white shadow-sm print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:shadow-none">{children}</div></main>}
function money(value:number){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(value??0)}
function date(value:string){return new Date(`${value.slice(0,10)}T12:00:00`).toLocaleDateString("en-US")}
function message(cause:unknown){console.error(cause);if(cause instanceof Error)return cause.message;if(cause&&typeof cause==="object"&&"message" in cause&&typeof cause.message==="string")return cause.message;return"This Invoice could not be loaded."}
