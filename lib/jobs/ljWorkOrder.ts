export const workOrderNumberPattern = /^[A-Z0-9]+(?:-[A-Z0-9]+){2,}$/i;

export type LjWorkOrder = { number: string; site: string; notes: string };

const sectionHeading = /^(?:ASSIGNMENT DETAILS|SERVICE REQUIREMENTS|CHECK.IN, ACCESS & COMPLETION|BILLING & PAYMENT)\s*$/im;

export function parseLjWorkOrders(pages: string[]): LjWorkOrder[] {
  return pages.flatMap((page) => {
    const number = page.match(/^\s*(?:LJ\s+)?Work Order(?:\s+(?:Number|No\.?|#))?\s*:?\s+([A-Z0-9]+(?:-[A-Z0-9]+){2,})\b/im)?.[1];
    if (!number) return [];
    const value = (label: string) => page.match(new RegExp(`^${label}\\s*:?[^\\S\\n]+([^\\n]+)`, "im"))?.[1].trim() ?? "";
    const site = value("Account\\s*/\\s*store") || value("Service location");
    const section = (heading: RegExp) => {
      const match = heading.exec(page);
      return match ? page.slice(match.index + match[0].length).split(sectionHeading)[0].trim() : "";
    };
    const dispatchNote = page.match(/^Dispatch note:\s*([^\n]+)/im)?.[1].trim();
    const notes = [
      site,
      value("Service type"),
      value("Authorized window") && `Authorized window: ${value("Authorized window")}`,
      section(/^SERVICE REQUIREMENTS[^\S\n]*$/im),
      section(/^CHECK.IN, ACCESS & COMPLETION[^\S\n]*$/im),
      dispatchNote && `Dispatch note: ${dispatchNote}`,
    ].filter(Boolean).join("\n\n");
    return [{ number: number.toUpperCase(), site, notes }];
  }).filter((order, index, orders) => orders.findIndex((candidate) => candidate.number === order.number) === index);
}
