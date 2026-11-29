import "server-only";
import { sendResendEmail } from "@/lib/email/resend";
import { authorizedHiring, id, noStore, OnboardingError, responseError } from "@/lib/onboarding/server";

export async function POST(request: Request) {
  try {
    const { admin, actor } = await authorizedHiring();
    const form = await request.formData();
    const caseId = id(form.get("caseId"));
    const file = form.get("file");
    if (!(file instanceof File) || file.type !== "application/pdf" || file.size > 4_000_000 ||
        await file.slice(0, 5).text() !== "%PDF-") {
      throw new OnboardingError("Select a completed offer PDF up to 4 MB.");
    }

    const { data: onboarding, error } = await admin.from("employee_onboarding_cases")
      .select("employee_id,candidate_email,status").eq("id", caseId).maybeSingle();
    if (error) throw error;
    if (!onboarding || onboarding.status !== "draft") {
      throw new OnboardingError("Only draft onboarding cases can issue a conditional offer.", 409);
    }

    const { data: employee, error: employeeError } = await admin.from("employees")
      .select("archived_at,employment_type,employment_status").eq("id", onboarding.employee_id).maybeSingle();
    if (employeeError) throw employeeError;
    if (!employee || employee.archived_at || employee.employment_type !== "Part-Time" || employee.employment_status !== "Inactive") {
      throw new OnboardingError("Select an inactive part-time new hire.", 409);
    }

    const { data: screening, error: screeningError } = await admin.from("employee_background_screenings")
      .select("status").eq("employee_id", onboarding.employee_id).maybeSingle();
    if (screeningError) throw screeningError;
    if (screening && screening.status !== "not_started") {
      throw new OnboardingError("This candidate already has an offer or screening in progress.", 409);
    }

    const pdf = Buffer.from(await file.arrayBuffer());
    await sendResendEmail({
      recipientEmail: onboarding.candidate_email,
      subject: "StudioScrubz conditional employment offer",
      text: "Your conditional employment offer is attached. Please review it, sign it if you accept, and contact your hiring manager to return the signed offer. Keep identification, Social Security numbers, and bank details out of email.",
      html: "<p>Your conditional employment offer is attached. Please review it, sign it if you accept, and contact your hiring manager to return the signed offer.</p><p>Keep identification, Social Security numbers, and bank details out of email.</p>",
      idempotencyKey: `conditional-offer-${caseId}`,
      replyTo: null,
      attachments: [{ filename: "StudioScrubz_Conditional_Employment_Offer.pdf", content: pdf.toString("base64"), contentType: "application/pdf" }],
    });

    const now = new Date().toISOString();
    const patch = { status: "conditional_offer_issued", conditional_offer_at: now, updated_at: now, updated_by: actor };
    const write = screening
      ? await admin.from("employee_background_screenings").update(patch)
          .eq("employee_id", onboarding.employee_id).eq("status", "not_started").select("employee_id").maybeSingle()
      : await admin.from("employee_background_screenings").insert({ employee_id: onboarding.employee_id, ...patch })
          .select("employee_id").single();
    if (write.error || !write.data) {
      console.error("Conditional offer submitted but screening status could not be recorded", { caseId, code: write.error?.code });
      throw new OnboardingError("The email provider accepted the offer, but the status could not be recorded. Check Background Screening before sending again.", 502);
    }
    return Response.json({ ok: true }, { headers: noStore });
  } catch (error) {
    return responseError(error);
  }
}
