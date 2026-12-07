import "server-only";
import { hasPermission } from "@/lib/auth/permissions";
import { getSquarePaymentAmounts, type SquarePayment } from "@/lib/square";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/types/auth";

export const TAP_TO_PAY_ORIGIN = "https://app.studioscrubz.com";
export const TAP_TO_PAY_CALLBACK = `${TAP_TO_PAY_ORIGIN}/api/invoices/tap-to-pay/return`;
export const TAP_TO_PAY_STATUSES = ["Open", "Sent", "Past Due", "Partially Paid"];
const attemptPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const notePrefix = "StudioScrubz Tap to Pay ";
export const tapToPayNote = (id: string) => notePrefix + id;
export const validTapToPayId = (id: unknown): id is string => typeof id === "string" && attemptPattern.test(id);
export const tapToPayKey = (userId: string, id: string) => `pos:${userId}:${id}`;

export async function tapToPaySession() {
  const session = await createSupabaseServerClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return null;
  const { data } = await session.from("user_profiles").select("*").eq("id", user.id).single();
  const profile = data as UserProfile | null;
  return profile?.is_active && hasPermission(profile, "invoices.recordPayment") ? { session, user } : null;
}

// The browser return and signed Square webhook can arrive in either order.
export async function bindTapToPayOrder(payment: SquarePayment, locationId: string, notes: Array<string | undefined>, expectedAttemptId?: string) {
  const ids = [...new Set([payment.note, ...notes]
    .filter((note): note is string => Boolean(note?.startsWith(notePrefix)))
    .map(note => note.slice(notePrefix.length)))];
  const id = ids.length === 1 ? ids[0] : null;
  if (!validTapToPayId(id) || (expectedAttemptId && id !== expectedAttemptId) || payment.status !== "COMPLETED" || payment.source_type !== "CARD" ||
      payment.location_id !== locationId || !payment.order_id || !payment.id) return null;
  const admin = createSupabaseAdminClient();
  const { data: attempt, error } = await admin.from("square_checkout_attempts")
    .select("id,invoice_id,square_order_id,idempotency_key,created_at")
    .eq("id", id).eq("square_environment", "production").maybeSingle();
  if (error) throw error;
  if (!attempt?.idempotency_key.startsWith("pos:") ||
      !payment.created_at || !(Date.parse(payment.created_at) >= Date.parse(attempt.created_at))) return null;
  getSquarePaymentAmounts(payment);
  if (attempt.square_order_id === payment.order_id) return attempt;
  if (attempt.square_order_id) return null;
  const { error: bindError } = await admin.from("square_checkout_attempts")
    .update({ square_order_id: payment.order_id }).eq("id", id).is("square_order_id", null);
  if (bindError) throw bindError;
  const { data: bound, error: readError } = await admin.from("square_checkout_attempts")
    .select("id,invoice_id").eq("id", id).eq("square_order_id", payment.order_id).maybeSingle();
  if (readError) throw readError;
  return bound;
}
