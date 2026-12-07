import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

type SquareMoney = { amount?: number; currency?: string };
export type SquarePayment = { id?: string; order_id?: string; status?: string; amount_money?: SquareMoney; tip_money?: SquareMoney; total_money?: SquareMoney; created_at?: string; updated_at?: string; location_id?: string; source_type?: string; note?: string };
export type SquarePaymentAmounts = { serviceCents:number; tipCents:number; grossCents:number; currency:"USD" };

export function getSquarePaymentAmounts(payment:SquarePayment):SquarePaymentAmounts {
  const serviceCents=payment.amount_money?.amount;
  const tipCents=payment.tip_money?.amount??0;
  const grossCents=payment.total_money?.amount;
  const currenciesAreUsd=payment.amount_money?.currency==="USD"&&payment.total_money?.currency==="USD"&&(!payment.tip_money||payment.tip_money.currency==="USD");
  if(!Number.isSafeInteger(serviceCents)||serviceCents!<=0||!Number.isSafeInteger(tipCents)||tipCents<0||!Number.isSafeInteger(grossCents)||grossCents!<=0||!currenciesAreUsd||grossCents!==serviceCents!+tipCents){
    throw new Error("Square Payment amounts are invalid.");
  }
  return {serviceCents:serviceCents!,tipCents,grossCents:grossCents!,currency:"USD"};
}

function config() {
  const accessToken = process.env.SQUARE_ACCESS_TOKEN;
  const locationId = process.env.SQUARE_LOCATION_ID;
  const apiVersion = process.env.SQUARE_API_VERSION;
  const environment = process.env.SQUARE_ENVIRONMENT || "sandbox";
  if (!accessToken || !locationId || !apiVersion) throw new Error("Square server credentials are not configured.");
  if (!['sandbox','production'].includes(environment)) throw new Error("SQUARE_ENVIRONMENT must be sandbox or production.");
  return { accessToken, locationId, apiVersion, environment, baseUrl: environment === "production" ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com" };
}

export function getSquareEnvironment(): "sandbox" | "production" {
  return config().environment as "sandbox" | "production";
}

async function squareRequest(path: string, init: RequestInit) {
  const square = config();
  const response = await fetch(`${square.baseUrl}${path}`, { ...init, cache: "no-store", headers: { Authorization: `Bearer ${square.accessToken}`, "Content-Type": "application/json", "Square-Version": square.apiVersion, ...init.headers } });
  const body = await response.json().catch(() => null) as { errors?: Array<{ detail?: string; code?: string }> } | null;
  if (!response.ok) throw new Error(body?.errors?.map(error => error.detail || error.code).filter(Boolean).join("; ") || "Square request failed.");
  return body;
}

export async function createSquarePaymentLink(input: { idempotencyKey: string; invoiceNumber: string; amountCents: number; redirectUrl: string }) {
  const square = config();
  const body = await squareRequest("/v2/online-checkout/payment-links", { method: "POST", body: JSON.stringify({ idempotency_key: input.idempotencyKey, quick_pay: { name: `StudioScrubz Invoice ${input.invoiceNumber}`, price_money: { amount: input.amountCents, currency: "USD" }, location_id: square.locationId }, checkout_options: { redirect_url: input.redirectUrl, allow_tipping: true }, payment_note: `StudioScrubz Invoice ${input.invoiceNumber}` }) }) as { payment_link?: { id?: string; order_id?: string; url?: string } };
  if (!body.payment_link?.id || !body.payment_link.order_id || !body.payment_link.url) throw new Error("Square did not return a complete payment link.");
  return { id: body.payment_link.id, orderId: body.payment_link.order_id, url: body.payment_link.url };
}

export async function getSquarePayment(paymentId: string): Promise<SquarePayment> {
  const body = await squareRequest(`/v2/payments/${encodeURIComponent(paymentId)}`, { method: "GET" }) as { payment?: SquarePayment };
  if (!body.payment) throw new Error("Square payment verification returned no Payment.");
  return body.payment;
}

export function verifySquareWebhookSignature(rawBody: string, signature: string | null) {
  const signatureKey = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY;
  const notificationUrl = process.env.SQUARE_WEBHOOK_NOTIFICATION_URL;
  if (!signatureKey || !notificationUrl || !signature) return false;
  const expected = createHmac("sha256", signatureKey).update(notificationUrl + rawBody).digest("base64");
  const expectedBytes = Buffer.from(expected);
  const actualBytes = Buffer.from(signature);
  return expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes);
}

export function configuredSquarePointOfSale() {
  const applicationId = process.env.SQUARE_POS_APPLICATION_ID;
  if (!applicationId || process.env.SQUARE_ENVIRONMENT !== "production") return null;
  return { applicationId, locationId: config().locationId };
}

export async function getSquareOrderCardTender(orderId: string, locationId: string) {
  const body = await squareRequest(`/v2/orders/${encodeURIComponent(orderId)}`, { method: "GET" }) as {
    order?: { id?: string; location_id?: string; line_items?: Array<{ note?: string }>; tenders?: Array<{ payment_id?: string; type?: string }> };
  };
  const order = body.order;
  const tender = order?.tenders?.[0];
  if (order?.id !== orderId || order.location_id !== locationId || order.tenders?.length !== 1 || tender?.type !== "CARD" || !tender.payment_id) {
    return null;
  }
  return { paymentId: tender.payment_id, itemNotes: (order.line_items ?? []).map(item => item.note) };
}
