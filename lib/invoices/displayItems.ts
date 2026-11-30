import type { InvoiceJobLine, InvoiceLineItem } from "@/types/invoice";

export function invoiceDisplayItems(invoice: {
  is_consolidated: boolean;
  job_lines: readonly Omit<InvoiceJobLine, "invoice_id">[];
  line_items: InvoiceLineItem[];
}): InvoiceLineItem[] {
  if (!invoice.is_consolidated || !invoice.job_lines.length) return invoice.line_items;

  const unmatchedJobs = [...invoice.job_lines];
  return invoice.line_items.filter(item => {
    const match = unmatchedJobs.findIndex(job =>
      item.description === [job.job_number_snapshot, job.property_name_snapshot, job.service_name_snapshot].join(" - ") &&
      item.quantity === 1 && item.rate === job.amount && item.amount === job.amount
    );
    if (match < 0) return true;
    unmatchedJobs.splice(match, 1);
    return false;
  });
}
