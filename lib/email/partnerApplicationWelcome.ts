import "server-only";
import { sendResendEmail } from "@/lib/email/resend";
import { resolveEmailSenderProfile } from "@/lib/email/senderProfiles";
import { escapeEmailHtml } from "@/lib/email/studioScrubzTemplate";

export function sendPartnerApplicationWelcome(application: {
  id: string;
  contact_name: string;
  email: string;
}) {
  const paragraphs = [
    `Hello ${application.contact_name},`,
    "Thank you for applying to join the StudioScrubz Partner Network. We appreciate your interest and look forward to learning how we can support your team.",
    "As part of our review, could you reply with the cities, counties, or ZIP codes where you currently need cleaning coverage? Please include any areas where you expect your needs to grow.",
    "If your company uses its own service agreement for subcontracted cleaning, please attach a copy when you reply. Once your partnership is approved, we’ll return the signed agreement along with our certificate of insurance.",
    "StudioScrubz maintains a team of well-trained Scrub Technicians who deliver consistent, professional cleaning with efficient turnaround. If we don’t yet have a crew in one of your service areas, we can recruit and train locally and coordinate scheduling around your needs.",
    "We look forward to hearing more about your operation and exploring how we can work together.",
  ];

  return sendResendEmail({
    ...resolveEmailSenderProfile("contractorInvitation"),
    recipientEmail: application.email,
    subject: "Thank you for applying to the StudioScrubz Partner Network",
    text: paragraphs.join("\n\n"),
    html: paragraphs.map(paragraph => `<p>${escapeEmailHtml(paragraph)}</p>`).join(""),
    signature: "Best regards,\nStudioScrubz Operations Team",
    idempotencyKey: `partner-application-welcome:${application.id}`,
  });
}
