import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { packetBucket } from "@/lib/onboarding/packet";

export const handbookFilename = "StudioScrubz_Employee_Handbook.pdf";

export async function readHandbook(admin: ReturnType<typeof createSupabaseAdminClient>, caseId: string) {
  const storage = admin.storage.from(packetBucket);
  const { data: files, error: listError } = await storage.list(caseId, { search: "handbook.pdf" });
  if (listError) throw listError;

  if (files.some(file => file.name === "handbook.pdf")) {
    const { data, error } = await storage.download(`${caseId}/handbook.pdf`);
    if (error) throw error;
    return Buffer.from(await data.arrayBuffer());
  }

  const encoded = await readFile(join(process.cwd(), "assets/email/new-hire/employee-handbook-v1.pdf.base64"), "utf8");
  return Buffer.from(encoded, "base64");
}
