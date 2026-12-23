import { retailCycle } from "@/lib/invoices/ljRetail";
import { isLjContractor } from "@/lib/email/ljDeliveryPolicy";

export const LJ_STOREFRONT_SERVICE = "Monthly Exterior Windows / Storefront";
export const LJ_STOREFRONT_SCOPE = [
  "Exterior windows",
  "Clean all exterior glass within reach of 12 feet. Remove cobwebs, dirt, and grime from glass, frames, and mullions. Leave signs and posters in place. Use a window mop, squeegee, and fresh solution. Wipe frames, mullions, corners, and edges. Leave exterior glass streak- and residue-free.",
  "Awnings and storefront",
  "Use a soft awning brush to remove loose debris and cobwebs. Lightly scrub the façade with a soft brush and neutral cleaner. Rinse awnings and façade with a low-pressure hose, then rinse debris from the sidewalk.",
  "Equipment and access",
  "Bring an awning brush or pad, extension pole, neutral cleaner, window kit, towels, and approved supplies. Wear LJ-approved uniforms and follow the site access and pass requirements.",
  "Schedule and completion",
  "Select a date in the third week of the month and notify LJ in advance. Complete before public opening during the LJ-confirmed 7:00–9:00 a.m. window. Text LJ at arrival and completion. Text one before photo and one matching after photo of the same area. Report access or quality issues immediately. No signature is required.",
].join("\n\n");

export function ljStorefrontScope(company: string | null | undefined, service: string) {
  return company && isLjContractor(company, null) && service.trim().toLowerCase() === LJ_STOREFRONT_SERVICE.toLowerCase()
    ? LJ_STOREFRONT_SCOPE : null;
}

export function lululemonWorkOrder(site: { address: string; city: string | null; property_name: string | null } | null, service: string, date: string) {
  if (!site || !/^lululemon\b/i.test(site.property_name ?? "") || !/^1545\s+disneyland\b/i.test(site.address.trim()) || site.city?.trim().toLowerCase() !== "anaheim") return null;
  const name = service.trim().toLowerCase();
  if (name === LJ_STOREFRONT_SERVICE.toLowerCase()) {
    if (date >= "2026-12-01" && date <= "2026-12-21") return "LJ-EXT-10178-202612-01";
    if (date >= "2027-01-01" && date <= "2027-01-31") return "LJ-EXT-10178-202701-01";
  }
  if (/^(retail cleaning|recurring retail janitorial)$/.test(name) && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return retailCycle(date).number || null;
  }
  return null;
}
