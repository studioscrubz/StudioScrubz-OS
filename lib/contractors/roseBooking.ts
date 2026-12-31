import { bravaScopeHeading } from "./bravaScope";

export const bravaDispatchTemplate = `BRAVA JOB ASSIGNED - please add this to the schedule
Customer Name:\x20
Date:\x20
Time:\x20
Address:\x20
Service:\x20
Frequency:\x20
Bedrooms:    Bathrooms:\x20
Add-ons:
Instructions / access:\x20

IMPORTANT - BRAVA CREW REQUIREMENTS

Please ensure the cleaning team arrives 10 minutes early, wearing all-black attire with a BRAVA-approved apron, before contacting the customer or entering their home.

Thank you for helping us maintain BRAVA's professional service standards!`;

export const cleanFreaksDispatchTemplate = `Customer Name:\n\nDate:\n\nTime:\n\nAddress:\n\nService:\n\nFrequency:\n\nBedrooms:    Bathrooms:\n\nAdd-ons:\n\nInstructions / access:\n\nScope of Work:\n\nPayment Amount:`;

export function parseRoseBooking(message: string, kind: "rose" | "brava" | "clean-freaks" = "rose") {
  const allLines = message.trim().split(/\r?\n/);
  const heading = allLines[0] ?? "";
  const bravaHeading = kind === "brava" && /^(?:BRAVA JOB ASSIGNED|BRAVA NEW BOOKING|BRAVA CREW REMINDER|(?:🚨\s*)?New BRAVA cleaning job)\b/i.test(heading);
  if (!bravaHeading && !/^Customer\s+Name\s*:/i.test(heading)) {
    const validationMessage = kind === "clean-freaks"
      ? "Paste a Clean Freaks booking beginning with Customer Name:"
      : kind === "brava"
        ? "Paste a BRAVA dispatch or a booking beginning with Customer Name:."
        : "Paste a Rose booking beginning with Customer Name:";
    throw new Error(validationMessage);
  }
  const lines = (bravaHeading ? allLines.slice(1) : allLines).join("\n")
    .replace(/^(\s*Bedrooms?\s*:[^\n]*?)[^\S\r\n]+(Bathrooms?\s*:)/gim, "$1\n$2").split("\n");
  const fields = new Map<string, string>();
  const addOnHeading = /^(?:add[- ]?ons|additional services)$/i;
  const scopeHeading = /^(?:scope(?: of work)?|cleaning scope)$/i;
  const bookingHeading = /^(?:customer name|customer|date|time|team|address|service|bedrooms?|bathrooms?|frequency|pets|price|payment amount|instructions(?:\s*\/\s*access)?|access|notes|scope(?: of work)?|cleaning scope)$/i;
  let addOnKey: string | null = null;
  let collectingScope = false;
  const scopeLines: string[] = [];
  for (const line of lines) {
    if (kind === "brava" && /^IMPORTANT\s*[-–—]\s*BRAVA CREW REQUIREMENTS$/i.test(line.trim())) break;
    const field = line.match(/^\s*([^:]+):\s*(.*)$/);
    const key = field?.[1].trim().toLowerCase();
    if (collectingScope && (!field || !bookingHeading.test(key ?? ""))) {
      if (line.trim()) scopeLines.push(line.trim());
      continue;
    }
    if (field && key && scopeHeading.test(key)) {
      collectingScope = true;
      addOnKey = null;
      if (field[2].trim()) scopeLines.push(field[2].trim());
      continue;
    }
    collectingScope = false;
    if (kind === "brava" && addOnKey && (!key || !bookingHeading.test(key) && !addOnHeading.test(key))) {
      const detail = line.trim().replace(/^[•*-]\s+/, "");
      if (detail) fields.set(addOnKey, [fields.get(addOnKey), detail].filter(Boolean).join(", "));
      continue;
    }
    if (field && key) {
      fields.set(key, field[2].trim());
      addOnKey = kind === "brava" && addOnHeading.test(key) ? key : null;
    }
  }
  if (scopeLines.length) fields.set("scope of work", scopeLines.join("\n"));
  const read = (key: string) => fields.get(key) ?? "";
  const address = read("address").match(/^(.+),\s*([^,]+),\s*([a-z]{2})(?:[ ,]+(\d{5}(?:-\d{4})?))?$/i);
  const rawDate = read("date");
  const parsedDate = new Date(rawDate);
  const requestedDate = Number.isNaN(parsedDate.getTime()) ? "" :
    /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate :
    [parsedDate.getFullYear(), String(parsedDate.getMonth() + 1).padStart(2, "0"), String(parsedDate.getDate()).padStart(2, "0")].join("-");
  const appointmentTime = read("time") || (kind === "brava" && /^BRAVA CREW REMINDER\b/i.test(heading) ? read("team") : "");
  const time = appointmentTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  const hour = time ? Number(time[1]) : -1;
  const requestedTime = time && Number(time[2]) < 60 && (time[3] ? hour >= 1 && hour <= 12 : hour < 24)
    ? `${String(time[3] ? hour % 12 + (time[3].toLowerCase() === "pm" ? 12 : 0) : hour).padStart(2, "0")}:${time[2]}`
    : "";
  const price = (kind === "clean-freaks" ? read("payment amount") : read("price")).replace(/[$,]/g, "").trim();
  const addOns = read("add-ons") || (kind === "brava" ? read("add ons") || read("addons") || read("additional services") : "");
  const streetParts = address?.[1].split(",").map(part => part.trim()) ?? [];
  return {
    propertyName: read("customer name") || read("customer"),
    address: streetParts.shift() ?? read("address"),
    addressLine2: streetParts.join(", "),
    city: address?.[2].trim() ?? "",
    state: address?.[3].toUpperCase() ?? "",
    zip: address?.[4] ?? "",
    requestedDate,
    requestedTime,
    serviceType: read("service"),
    bedrooms: read("bedroom") || read("bedrooms"),
    bathrooms: read("bathrooms") || read("bathroom"),
    frequency: read("frequency"),
    pets: read("pets"),
    addOns,
    access: read("instructions / access") || read("instructions/access"),
    amount: kind !== "brava" && /^\d+(\.\d{1,2})?$/.test(price) ? price : "",
    scope: [read("scope of work") || read("cleaning scope"), kind === "brava" ? bravaScopeHeading(read("service")) : read("service"), read("frequency") && \`Frequency: \${read("frequency")}\`,
      addOns && \`Add-ons: \${addOns}\`].filter(Boolean).join("\n\n"),
    estimatedHours: "",
  };
}
