export const workOrderNumberPattern = /^[A-Z0-9]+(?:-[A-Z0-9]+){2,}$/i;

export type LjWorkOrder = { number: string; site: string; notes: string; scope?: string; address?: string; service?: string; date?: string; startTime?: string; duration?: number; rate?: number };

const sectionHeading = /^(?:ASSIGNMENT DETAILS|SERVICE REQUIREMENTS|CHECK.IN(?:, ACCESS)? & (?:COMPLETION|DOCUMENTATION & BILLING)|ATTENDANCE[^\n]*|SCHEDULE NOTES|BILLING & PAYMENT)\s*$/im;

export function parseLjWorkOrders(pages: string[]): LjWorkOrder[] {
  return pages.flatMap((page) => {
    const number = page.match(/\b(?:LJ\s+)?(?:Work Order|WO)(?:[ \t]*(?:Number|No\.?|#))?[ \t]*:?[ \t]+([A-Z0-9]+(?:-[A-Z0-9]+){2,})\b/im)?.[1];
    if (!number) return [];
    const value = (label: string) => page.match(new RegExp(`^${label}\\s*:?[^\\S\\n]+([^\\n]+)`, "im"))?.[1].trim() ?? "";
    const address = value("Service location");
    const site = value("Account\\s*/\\s*(?:store|location)") || address;
    const service = value("Service type");
    const window = value("(?:Authorized|Service) window");
    const date = readVisitDate(value("(?:Scheduled )?Service date"));
    const times = [...window.matchAll(/\b(1[0-2]|0?[1-9]):([0-5]\d)\s*([AP])\.?M\.?/gi)].map(([, hour, minutes, meridiem]) =>
      Number(hour) % 12 * 60 + (meridiem.toUpperCase() === "P" ? 720 : 0) + Number(minutes));
    const startTime = times.length === 2 ? `${String(Math.floor(times[0] / 60)).padStart(2, "0")}:${String(times[0] % 60).padStart(2, "0")}` : undefined;
    const duration = times.length === 2 ? ((times[1] - times[0] + 1440) % 1440) / 60 : undefined;
    const rateText = value("(?:Contractor compensation|Compensation|Approved rate)");
    const charge = rateText.match(/^\$([\d,]+(?:\.\d{2})?)\s*(?:flat\b|per (?:verified monthly service|completed cleaning|visit)\b|$)/i)?.[1];
    const section = (heading: RegExp) => {
      const match = heading.exec(page);
      return match ? page.slice(match.index + match[0].length).split(sectionHeading)[0].trim() : "";
    };
    const dispatchNote = page.match(/^Dispatch note:\s*([^\n]+)/im)?.[1].trim();
    const scope = section(/^SERVICE REQUIREMENTS[^\S\n]*$/im);
    const notes = [
      site,
      service,
      window && `Service window: ${window}`,
      rateText && `Work order rate: ${rateText}`,
      scope,
      section(/^CHECK.IN(?:, ACCESS)? & (?:COMPLETION|DOCUMENTATION & BILLING)[^\S\n]*$/im),
      dispatchNote && `Dispatch note: ${dispatchNote}`,
    ].filter(Boolean).join("\n\n");
    return [{ number: number.toUpperCase(), site, notes, scope, address, service, date, startTime, duration: duration || undefined, rate: charge ? Number(charge.replaceAll(",", "")) : undefined }];
  }).filter((order, index, orders) => orders.findIndex((candidate) => candidate.number === order.number) === index);
}


function readVisitDate(value: string) {
  // A service period, deadline, or monthly rule does not choose an appointment.
  const numeric = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const named = value.match(/^([A-Za-z]+) (\d{1,2})(?:[–-]\d{1,2})?, (\d{4})(?: \(overnight\))?$/i);
  if (!numeric && !named) return undefined;
  const months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
  const month = numeric ? Number(numeric[1]) : months.indexOf(named![1].toLowerCase()) + 1;
  const day = Number((numeric ?? named)![2]);
  const year = Number((numeric ?? named)![3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10) : undefined;
}
