import { bindTapToPayOrder } from "@/lib/invoices/tapToPay";
import { configuredSquarePointOfSale, getSquareOrderCardTender, getSquarePayment, getSquarePaymentAmounts, verifySquareWebhookSignature } from "@/lib/square";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { scheduleAttentionPushAfterResponse } from "@/lib/push/postResponse";

type SquareWebhook = { type?: string; data?: { object?: { payment?: { id?: string; order_id?: string } } } };

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!verifySquareWebhookSignature(rawBody, request.headers.get("x-square-hmacsha256-signature"))) return Response.json({ error: "Invalid webhook signature." }, { status: 401 });
  try {
    const event = JSON.parse(rawBody) as SquareWebhook;
    if (!["payment.created", "payment.updated"].includes(event.type || "")) return Response.json({ received: true, ignored: true });
    const webhookPayment = event.data?.object?.payment;
    const paymentId = webhookPayment?.id;
    if (!paymentId) return Response.json({ error: "Square Payment ID is missing." }, { status: 400 });
    const orderId = webhookPayment?.order_id;
    if (!orderId) return Response.json({ error: "Square Order ID is missing." }, { status: 400 });
    const admin = createSupabaseAdminClient();
    const { data: attempt, error: attemptError } = await admin.from("square_checkout_attempts").select("id,invoice_id").eq("square_order_id", orderId).maybeSingle();
    if (attemptError) throw attemptError;
    const pos = attempt ? null : configuredSquarePointOfSale();
    if (!attempt && !pos) return Response.json({ received: true, ignored: true, reason: "Unknown Square order" });
    const payment = await getSquarePayment(paymentId);
    if (!payment.id || !payment.order_id || payment.order_id !== orderId) return Response.json({ error: "Square Payment details are invalid." }, { status: 400 });
    let matchedAttempt = attempt;
    if (!matchedAttempt && pos && payment.status === "COMPLETED" && payment.location_id === pos.locationId && payment.source_type === "CARD") {
      const tender = await getSquareOrderCardTender(orderId, pos.locationId);
      if (tender?.paymentId === paymentId) matchedAttempt = await bindTapToPayOrder(payment, pos.locationId, tender.itemNotes);
    }
    if (!matchedAttempt) return Response.json({ received: true, ignored: true, reason: "Unknown Square order" });
    if (payment.status !== "COMPLETED") {
      if (["FAILED", "CANCELED"].includes(payment.status || "")) await admin.from("square_checkout_attempts").update({ status: payment.status === "CANCELED" ? "Cancelled" : "Failed", updated_at: new Date().toISOString() }).eq("id", matchedAttempt.id);
      return Response.json({ received: true, ignored: true, status: payment.status });
    }
    let amounts:ReturnType<typeof getSquarePaymentAmounts>;
    try { amounts=getSquarePaymentAmounts(payment) } catch { return Response.json({ error: "Square Payment details are invalid." }, { status: 400 }) }
    const { data, error } = await admin.rpc("record_square_invoice_payment_v2", { p_attempt_id: matchedAttempt.id, p_square_payment_id: payment.id, p_square_order_id: payment.order_id, p_service_amount_cents: amounts.serviceCents, p_tip_amount_cents: amounts.tipCents, p_gross_amount_cents: amounts.grossCents, p_currency: amounts.currency, p_paid_at: payment.updated_at || payment.created_at || new Date().toISOString() });
    if (error) throw error;
    if (data && typeof data === "object" && "conflict" in data && data.conflict) console.error("Square payment requires manual reconciliation", { paymentId: payment.id, orderId: payment.order_id, attemptId: matchedAttempt.id });
    if (!(data && typeof data === "object" && "conflict" in data && data.conflict)) {
      const { data: paidInvoice, error: invoiceError } = await admin.from("invoices").select("status").eq("id", matchedAttempt.invoice_id).single();
      if (!invoiceError && paidInvoice.status === "Paid") scheduleAttentionPushAfterResponse();
    }
    return Response.json({ received: true, settlement: data });
  } catch (cause) {
    console.error("Square webhook processing failed", cause);
    return Response.json({ error: "Square webhook processing failed." }, { status: 500 });
  }
}
