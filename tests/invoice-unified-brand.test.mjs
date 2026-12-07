import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import test from "node:test";
const read=(file)=>readFileSync(new URL("../"+file,import.meta.url),"utf8");

test("all invoice PDF delivery modes use the same branded generator and official asset",()=>{
 const pdf=read("lib/invoices/downloadPdf.ts");
 const invoicePage=read("components/invoices/InvoicesPage.tsx");
 const publicInvoice=read("components/invoices/PublicInvoicePage.tsx");
 const serverAttachment=read("lib/email/contractorInvoiceAttachment.ts");
 const banner="/branding/document-banner.jpg";
 assert.ok(existsSync(new URL(`../public${banner}`,import.meta.url)));
 assert.ok(pdf.includes(`image.src="${banner}"`));
 assert.ok(publicInvoice.includes(`srcSet="${banner}"`));
 assert.ok(serverAttachment.includes(`"public${banner}"`));
 assert.match(serverAttachment,/await invoicePdfBytes\([^\n]+,logo\)/);
 assert.match(pdf,/const GREEN="#143d1a"/);
 assert.match(pdf,/const GOLD="#d4af37"/);
 assert.match(pdf,/replace\(\/\\\?\{2,\}\/g," "\)/);
 assert.match(pdf,/async function invoicePdfBytes/);
 assert.match(invoicePage,/const attachmentBytes=useMemo\(\(\)=>invoicePdfBytes\(invoice\),\[invoice\]\)/);
 assert.match(invoicePage,/const pdf=await attachmentBytes/);
 assert.match(invoicePage,/downloadInvoicePdf\(x\)/);
 assert.match(invoicePage,/sendCommunicationsEmail\(/);
});

test("internal and customer-facing print invoices carry the same brand identity",()=>{
 const internal=read("components/invoices/InvoicesPage.tsx");
 const customer=read("components/invoices/PublicInvoicePage.tsx");
 assert.match(internal,/\/branding\/studioscrubz-logo\.png/);
 assert.match(customer,/\/branding\/studioscrubz-logo\.png/);
 assert.match(internal,/No mess\. No stress\./);
 assert.match(customer,/No mess\. No stress\./);
 assert.match(customer,/invoice\.terms\.replace/);
 assert.match(internal,/x\.terms\.replace/);
});
