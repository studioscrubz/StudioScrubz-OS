import { randomUUID } from "node:crypto";
import { outstandingInvoiceDepositCents } from "@/lib/invoiceDeposit";
import { TAP_TO_PAY_CALLBACK, TAP_TO_PAY_ORIGIN, TAP_TO_PAY_STATUSES, tapToPayKey, tapToPayNote, tapToPaySession } from "@/lib/invoices/tapToPay";
import { configuredSquarePointOfSale } from "@/lib/square";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("origin") !== TAP_TO_PAY_ORIGIN) return Response.json({ error: "Open this invoice in StudioScrubz OS." }, { status: 403 });
  try {
    const auth = await tapToPaySession();
    if (!auth) return Response.json({ error: "You do not have permission to record payments." }, { status: 403 });
    const square = configuredSquarePointOfSale();
    if (!square) return Response.json({ error: "Tap to Pay is awaiting Square setup." }, { status: 503 });
    const { id } = await params;
    const { data: invoice, error } = await auth.session.from("invoices")
      .select("id,status,total,archived_at,deposit_requested,client_name,terms,customer_notes").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!invoice || invoice.archived_at || !TAP_TO_PAY_STATUSES.includes(invoice.status)) {
      return Response.json({ error: "This invoice is not eligible for Tap to Pay." }, { status: 409 });
    }
    if (/\bbrava\b/i.test(invoice.client_name ?? "") ||
        /\b(?:zelle(?:\s+only|, unless previously agreed upon)|only\s+(?:via\s+|by\s+)?zelle)\b/i.test(`${invoice.terms ?? ""} ${invoice.customer_notes ?? ""}`)) {
      return Response.json({ error: "This invoice requires Zelle." }, { status: 409 });
    }
    const admin = createSupabaseAdminClient();
    const { data: payments, error: paymentError } = await admin.from("payments").select("amount").eq("invoice_id", id).is("voided_at", null);
    if (paymentError) throw paymentError;
    const paid = (payments ?? []).reduce((total, payment) => total + Number(payment.amount), 0);
    if (outstandingInvoiceDepositCents(Number(invoice.total), paid, invoice.deposit_requested) > 0) {
      return Response.json({ error: "Record the required Zelle deposit first." }, { status: 409 });
    }
    const amount = Math.round((Number(invoice.total) - paid) * 100);
    if (!Number.isSafeInteger(amount) || amount <= 0) return Response.json({ error: "There is no payable balance." }, { status: 409 });
    const { data: pending, error: pendingError } = await admin.from("square_checkout_attempts")
      .select("id,status").eq("invoice_id", id).eq("square_environment", "production")
      .or("status.in.(Created,Pending),and(status.eq.Conflict,idempotency_key.like.pos:*)").limit(1).maybeSingle();
    if (pendingError) throw pendingError;
    if (pending) return Response.json({ error: "A Square payment or checkout needs review. Check Square before collecting again." }, { status: 409 });
    const attempt = randomUUID();
    const { error: insertError } = await admin.from("square_checkout_attempts").insert({
      id: attempt, invoice_id: id, idempotency_key: tapToPayKey(auth.user.id, attempt),
      square_environment: "production", amount_cents: amount, currency: "USD", status: "Pending",
    });
    if (insertError?.code === "23505" || insertError?.code === "23514") {
      return Response.json({ error: "The balance or payment status changed. Refresh the invoice before continuing." }, { status: 409 });
    }
    if (insertError) throw insertError;
    const data = {
      amount_money: { amount: String(amount), currency_code: "USD" },
      callback_url: TAP_TO_PAY_CALLBACK,
      client_id: square.applicationId,
      location_id: square.locationId,
      version: "1.3",
      state: attempt,
      notes: tapToPayNote(attempt),
      options: { supported_tender_types: ["CREDIT_CARD"], clear_default_fees: true, auto_return: true },
    };
    return Response.json({ url: `square-commerce-v1://payment/create?data=${encodeURIComponent(JSON.stringify(data))}` });
  } catch (error) {
    console.error("Tap to Pay preparation failed", error);
    return Response.json({ error: "Tap to Pay could not be prepared." }, { status: 500 });
  }
}
