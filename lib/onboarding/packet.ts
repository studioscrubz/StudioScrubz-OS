export const packetDocuments = {
  offer: "Signed employment offer",
  wage: "California wage notice",
  workers_comp: "Workers’ compensation information",
  handbook: "Employee handbook and policies",
  training: "Orientation and training guide",
} as const;

export type PacketDocument = keyof typeof packetDocuments;
export const packetDocumentKeys = Object.keys(packetDocuments) as PacketDocument[];
export const packetBucket = "employee-onboarding-packets";

export function isPacketDocument(value: unknown): value is PacketDocument {
  return typeof value === "string" && Object.hasOwn(packetDocuments, value);
}

export const packetSections = [
  { title: "Complete your secure forms", items: [
    "Ask your hiring manager where to complete the federal W-4, California DE 4, I-9 Section 1, and payroll payment selection.",
    "Arrange I-9 document review with your hiring manager. Your employer or its authorized representative completes Section 2.",
    "Use the secure process designated by management for tax forms, identity documents, Social Security numbers, and bank details.",
  ] },
  { title: "Review company policies", items: [
    "Review attendance and timekeeping, uniform and appearance, client privacy and access, incident and damage reporting, and workplace safety.",
    "Your manager will provide any remaining documents and collect the applicable policy acknowledgments.",
  ] },
  { title: "Attend paid orientation", items: [
    "Your manager will confirm the time, meeting location, and first-shift supervisor.",
    "Training covers chemical safety, PPE, cleaning checklists, job-site GPS and photos, and Time Clock. Record all paid orientation and training time.",
  ] },
];
