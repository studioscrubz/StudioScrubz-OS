export const blankForms = {
  "fw4.pdf": "Federal W-4",
  "de4.pdf": "California DE 4",
  "i-9.pdf": "Form I-9",
  "i-9instr.pdf": "Form I-9 instructions",
} as const;

export type BlankForm = keyof typeof blankForms;

export function isBlankForm(value: string): value is BlankForm {
  return Object.hasOwn(blankForms, value);
}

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
    "Open the blank forms under Your documents. Copies are also attached to your New-Hire Packet email. Complete the W-4, DE 4, and Section 1 of Form I-9.",
    "Arrange I-9 document review with your hiring manager. Your employer or its authorized representative completes Section 2.",
    "Submit completed forms and choose direct deposit or a paper check through the secure process your hiring manager provides. Keep completed forms, identification, Social Security numbers, and bank details out of email replies.",
  ] },
  { title: "Review company policies", items: [
    "Read the Employee work policies and Cleaning training and SOP sections below.",
    "Open the employee handbook under Your documents or from the email attachment. Your manager will provide any remaining documents and collect the applicable acknowledgments.",
  ] },
  { title: "Attend paid orientation", items: [
    "Your manager will confirm the time, meeting location, and first-shift supervisor.",
    "Training covers chemical safety, PPE, cleaning checklists, job-site GPS and photos, and Time Clock. Record all paid orientation and training time.",
  ] },
];
