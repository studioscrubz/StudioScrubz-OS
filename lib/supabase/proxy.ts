import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";

export async function updateSession(request: NextRequest, { partnerEntry = false } = {}) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  function partnerPage(authenticated: boolean) {
    const destination = request.nextUrl.clone();
    destination.pathname = authenticated ? "/contractor" : "/contractor/login";
    const rewrite = NextResponse.rewrite(destination, { request });
    for (const cookie of response.cookies.getAll()) rewrite.cookies.set(cookie);
    rewrite.headers.set("Cache-Control", "private, no-store");
    rewrite.headers.set("Referrer-Policy", "no-referrer");
    return rewrite;
  }

  if (!url || !publishableKey) return partnerEntry ? partnerPage(false) : response;

  const supabase = createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  if (partnerEntry) return partnerPage(!error && Boolean(data?.claims));
  const isLogin = request.nextUrl.pathname === "/login";
  const isPublicDocument = request.nextUrl.pathname === "/request-estimate"
    || request.nextUrl.pathname === "/api/webhooks/square"
    || request.nextUrl.pathname === "/api/public/agreements/accept"
    || ["/api/public/proposals/accept", "/api/public/proposals/view", "/api/public/proposals/decline"].includes(request.nextUrl.pathname)
    || request.nextUrl.pathname === "/api/public/careers/lead-generator"
    || request.nextUrl.pathname.startsWith("/api/public/request-estimate")
    || request.nextUrl.pathname.startsWith("/api/public/assessments/")
    || request.nextUrl.pathname.startsWith("/api/public/change-requests/")
    || request.nextUrl.pathname.startsWith("/api/public/invoices/")
    || request.nextUrl.pathname === "/api/public/internal-schedule-rsvp"
    || request.nextUrl.pathname.startsWith("/internal-event/rsvp/")
    || request.nextUrl.pathname.startsWith("/onboarding/invite/")
    || request.nextUrl.pathname.startsWith("/api/onboarding/invite/")
    || ["/agreement/", "/assessment/", "/change-request/", "/estimate/", "/invoice/", "/proposal/"].some((prefix) => request.nextUrl.pathname.startsWith(prefix));

  if ((error || !data?.claims) && !isLogin && !isPublicDocument) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("returnTo", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}
