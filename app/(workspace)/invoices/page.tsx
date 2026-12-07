import { InvoicesWorkspace } from "@/components/invoices/InvoicesWorkspace";

export default async function Page({ searchParams }: { searchParams: Promise<{ tapToPay?: string }> }) {
  const { tapToPay } = await searchParams;
  const message = tapToPay === "confirmed" ? "Square confirmed the payment and it was recorded on the invoice."
    : tapToPay === "cancelled" ? "Tap to Pay was cancelled in Square."
      : tapToPay === "review" ? "Check the transaction in Square before collecting payment again. If it went through, verify the payment record on the invoice."
        : null;
  return <>
    {message && <p role="status" className="mb-4 rounded-xl border bg-white px-4 py-3 text-sm">{message}</p>}
    <InvoicesWorkspace/>
  </>;
}
