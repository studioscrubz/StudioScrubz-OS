export const EMAIL_SENDER_PROFILES = {
  operations: { from: "StudioScrubz Operations <operations@studioscrubz.com>", replyTo: "operations@studioscrubz.com" },
  hr: { from: "StudioScrubz HR <hr@studioscrubz.com>", replyTo: "hr@studioscrubz.com" },
  general: { from: "StudioScrubz <info@studioscrubz.com>", replyTo: "info@studioscrubz.com" },
  estimate: { from: "StudioScrubz Estimates <estimates@studioscrubz.com>", replyTo: "estimates@studioscrubz.com" },
  proposal: { from: "StudioScrubz Estimates <estimates@studioscrubz.com>", replyTo: "estimates@studioscrubz.com" },
  serviceAgreement: { from: "StudioScrubz <info@studioscrubz.com>", replyTo: "info@studioscrubz.com" },
  billing: { from: "StudioScrubz Billing <billing@studioscrubz.com>", replyTo: "billing@studioscrubz.com" },
  scheduling: { from: "StudioScrubz Scheduling <scheduling@studioscrubz.com>", replyTo: "scheduling@studioscrubz.com" },
  postConstructionDeposit: { from: "StudioScrubz Billing <billing@studioscrubz.com>", replyTo: "billing@studioscrubz.com" },
  vendor: { from: "StudioScrubz Vendors <vendors@studioscrubz.com>", replyTo: "vendors@studioscrubz.com" },
  careers: { from: "StudioScrubz Careers <careers@studioscrubz.com>", replyTo: "careers@studioscrubz.com" },
  marketing: { from: "StudioScrubz <donotreply@studioscrubz.com>", replyTo: "info@studioscrubz.com" },
  contractorInvitation: { from: "StudioScrubz Partner Network <operations@studioscrubz.com>", replyTo: "operations@studioscrubz.com" },
  systemNotification: { from: "StudioScrubz Notifications <notifications@studioscrubz.com>", replyTo: "studioscrubz@gmail.com" },
  noReply: { from: "StudioScrubz <donotreply@studioscrubz.com>", replyTo: null },
  prospectOutreach: { from: "StudioScrubz <info@studioscrubz.com>", replyTo: "info@studioscrubz.com" },
} as const;

export type EmailSenderProfileKey = keyof typeof EMAIL_SENDER_PROFILES;
export type EmailSenderIdentity = { from: string; replyTo: string | null };

export function resolveEmailSenderProfile(key: EmailSenderProfileKey): EmailSenderIdentity {
  return EMAIL_SENDER_PROFILES[key];
}

export const manualDepartments = [
  ["operations", "Operations"], ["billing", "Billing"], ["scheduling", "Scheduling"],
  ["hr", "HR"], ["estimate", "Estimates"], ["general", "General"],
] as const;

export function manualDepartment(role: string, type: string, value: unknown) {
  if (type !== "General" || !["Manager", "Master Admin"].includes(role)) return undefined;
  return manualDepartments.find(([key]) => key === value)?.[0];
}

export function manualLjOperations(department: string | undefined, email: string) {
  return department === "operations" && email.trim().toLowerCase() === "services@ljfacilitysvcs.com";
}
