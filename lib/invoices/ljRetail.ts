import type { ContractorInvoiceEligibleJob as Visit } from "@/types/invoice";

const orders:Record<string,{number:string; visits:number}> = {
  "2026-11-24": {number:"LJ-LL-010178-1124",visits:8},
  "2026-12-24": {number:"LJ-JAN-10178-261226-7B4E",visits:9},
};

export function retailCycle(date:string) {
  const [year,month,day] = date.slice(0,10).split("-").map(Number);
  const index = month - (day >= 24 ? 1 : 2);
  const start = new Date(Date.UTC(year,index,24)).toISOString().slice(0,10);
  const end = new Date(Date.UTC(year,index+1,23)).toISOString().slice(0,10);
  const order = orders[start];
  return {start,end,number:order?.number ?? "",visits:order?.visits ?? 8};
}

export function isAnaheimRetail(name:string|null, address:string|null, service:string|null) {
  return /\blululemon\b/i.test(name ?? "") && /\b1545\s+disneyland\b/i.test(address ?? "") &&
    /^(retail cleaning|recurring retail janitorial)$/i.test(service?.trim() ?? "");
}

export function retailGroups(jobs:Visit[]) {
  const groups = new Map<string,Visit[]>();
  for (const job of jobs) {
    if (!isAnaheimRetail(job.property_name,job.property_address,job.service_name)) continue;
    const {start} = retailCycle(job.service_date);
    groups.set(start,[...(groups.get(start) ?? []),job]);
  }
  return groups;
}

export function retailSelection(jobs:Visit[]): null | {error:string} | {cycle:ReturnType<typeof retailCycle>;period:string;preset:string;extra:number} {
  const groups = retailGroups(jobs);
  if (!groups.size) return null;
  if (groups.size > 1 || [...groups.values()][0].length !== jobs.length)
    return {error:"Keep Anaheim retail visits in one billing cycle. Invoice windows and other work separately."} as const;
  const cycle = retailCycle(jobs[0].service_date);
  const period = cycle.start+" through "+cycle.end;
  const preset = ["Company name: StudioScrubz","LJ vendor ID: SSK100826",
    "LJ work order number: "+cycle.number,"Billing period: "+period].join("\n");
  return {cycle,period,preset,extra:Math.max(0,jobs.length-cycle.visits)};
}

export function retailValidation(jobs:Visit[],notes:string,confirmed:boolean) {
  const selection = retailSelection(jobs);
  if (!selection) return "";
  if ("error" in selection) return selection.error;
  const workOrder = notes.match(/^LJ work order number:[ \t]*(LJ-[A-Z0-9-]+)[ \t]*$/im)?.[1];
  if (!workOrder || (selection.cycle.number && workOrder !== selection.cycle.number) ||
      Object.entries(orders).some(([start,order])=>order.number===workOrder && start!==selection.cycle.start))
    return "Check the LJ work order for this billing cycle.";
  if (!notes.includes(selection.period) || !notes.includes("SSK100826") || !notes.includes("StudioScrubz"))
    return "Keep the company, LJ vendor ID and billing dates in the invoice notes.";
  if (selection.extra && !confirmed) return "Confirm LJ approval for the additional visits first.";
  return "";
}

export function recordedRetailOrder(date:string, notes:string|null) {
  const matches = [...(notes ?? "").matchAll(/^LJ work order number:[ \t]*([^\r\n]*)/gim)];
  if (matches.length !== 1) return false;
  const number = matches[0][1].trim().toUpperCase();
  if (!/^LJ-(?=[A-Z0-9-]*\d)[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(number)) return false;
  const cycle = retailCycle(date);
  return !Object.entries(orders).some(([start,order]) => start !== cycle.start && order.number === number);
}
