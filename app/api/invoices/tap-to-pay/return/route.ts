import { bindTapToPayOrder, TAP_TO_PAY_ORIGIN, tapToPayKey, tapToPaySession, validTapToPayId } from "@/lib/invoices/tapToPay";
import { configuredSquarePointOfSale, getSquareOrderCardTender, getSquarePayment, getSquarePaymentAmounts } from "@/lib/square";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { scheduleAttentionPushAfterResponse } from "@/lib/push/postResponse";

function back(result: "confirmed" | "cancelled" | "review") {
  return Response.redirect(`${TAP_TO_PAY_ORIGIN}/invoices?tapToPay=${result}`, 303);
}

export async function GET(request: Request) {
  try {
    const auth = await tapToPaySession();
    const square = configuredSquarePointOfSale();
    if (!auth || !square) return back("review");
    const raw = new URL(request.url).searchParams.get("data");
    if (!raw || raw.length > 4096) return back("review");
    const reply = JSON.parse(raw);
    if (!validTapToPayId(reply?.state)) return back("review");
    const id = reply.state;
    const admin = createSupabaseAdminClient();
    const { data: attempt, error } = await admin.from("square_checkout_attempts")
      .select("status,invoice_id").eq("id", id).eq("idempotency_key", tapToPayKey(auth.user.id, id))
      .eq("square_environment", "production").maybeSingle();
    if (error) throw error;
    if (!attempt) return back("review");
    if (attempt.status === "Completed") return back("confirmed");
    if (reply.status === "error" && reply.error_code === "payment_canceled") {
      const { data: cancelled, error: cancelError } = await admin.from("square_checkout_attempts")
        .update({ status: "Cancelled", updated_at: new Date().toISOString() })
        .eq("id", id).eq("status", "Pending").is("square_order_id", null).select("id").maybeSingle();
      if (cancelError) throw cancelError;
      return back(cancelled || attempt.status === "Cancelled" ? "cancelled" : "review");
    }
    const orderId = reply.transaction_id;
    if (reply.status !== "ok" || typeof orderId !== "string" || !/^[\w-]{1,192}$/.test(orderId)) return back("review");
    const tender = await getSquareOrderCardTender(orderId, square.locationId);
    if (!tender) return back("review");
    const { paymentId, itemNotes } = tender;
    const payment = await getSquarePayment(paymentId);
    if (payment.id !== paymentId || payment.order_id !== orderId) return back("review");
    const matched = await bindTapToPayOrder(payment, square.locationId, itemNotes, id);
    if (matched?.id !== id) return back("review");
    const amounts = getSquarePaymentAmounts(payment);
    const { data, error: settlementError } = await admin.rpc("record_square_invoice_payment_v2", {
      p_attempt_id: id, p_square_payment_id: paymentId, p_square_order_id: orderId,
      p_service_amount_cents: amounts.serviceCents, p_tip_amount_cents: amounts.tipCents,
      p_gross_amount_cents: amounts.grossCents, p_currency: amounts.currency,
      p_paid_at: payment.updated_at || payment.created_at || new Date().toISOString(),
    });
    if (settlementError) throw settlementError;
    if (data && typeof data === "object" && "conflict" in data && data.conflict) return back("review");
    const { data: invoice } = await admin.from("invoices").select("status").eq("id", attempt.invoice_id).maybeSingle();
    if (invoice?.status === "Paid") scheduleAttentionPushAfterResponse();
    return back("confirmed");
  } catch (error) {
    console.error("Tap to Pay confirmation failed", error);
    return back("review");
  }
}
