import "server-only";
import { authorizedHiring, id, noStore, OnboardingError, responseError } from "@/lib/onboarding/server";
import { isPacketDocument, packetBucket, packetDocumentKeys } from "@/lib/onboarding/packet";

export async function GET(request: Request) {
  try {
    const { admin } = await authorizedHiring();
    const caseId = id(new URL(request.url).searchParams.get("caseId"));
    const { data, error } = await admin.storage.from(packetBucket).list(caseId);
    if (error) throw error;
    return Response.json({ documents: packetDocumentKeys.filter(key => key === "handbook" || data.some(file => file.name === key + ".pdf")) }, { headers: noStore });
  } catch (error) {
    return responseError(error);
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await authorizedHiring();
    const form = await request.formData();
    const caseId = id(form.get("caseId"));
    const document = form.get("document");
    const file = form.get("file");
    if (!isPacketDocument(document) || !(file instanceof File) || file.type !== "application/pdf" || file.size > 4_000_000 ||
        await file.slice(0, 5).text() !== "%PDF-") {
      throw new OnboardingError("Select a PDF up to 4 MB.");
    }
    const { data, error } = await admin.from("employee_onboarding_cases").select("status,invite_sent_at").eq("id", caseId).maybeSingle();
    if (error) throw error;
    if (!data || data.invite_sent_at || data.status !== "draft") {
      throw new OnboardingError("Packet documents can only be changed before the first invitation is sent.", 409);
    }
    const saved = await admin.storage.from(packetBucket).upload(`${caseId}/${document}.pdf`, file, { upsert: true, contentType: "application/pdf" });
    if (saved.error) throw saved.error;
    return Response.json({ ok: true }, { headers: noStore });
  } catch (error) {
    return responseError(error);
  }
}
