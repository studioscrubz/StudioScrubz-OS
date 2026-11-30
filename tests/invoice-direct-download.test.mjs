import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const displayItemsModule = {};
vm.runInNewContext(ts.transpileModule(
  readFileSync(new URL("../lib/invoices/displayItems.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText, { exports: displayItemsModule });

function createPdf(invoice){
 const source=readFileSync(new URL("../lib/invoices/downloadPdf.ts",import.meta.url),"utf8");
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const exports={};
 vm.runInNewContext(js,{exports,require: (name) => name === "@/lib/invoices/displayItems" ? displayItemsModule : {},TextEncoder,Intl,Uint8Array,Blob,URL,document:{},window:{}});
 return exports.invoicePdfBytes(invoice);
}
test("invoice PDF is a real self-contained PDF and excludes internal notes",async()=>{
 const pdf=await createPdf({
  invoice_number:"INV-2026-001",client_name:"Test Client",property_name:"Unit 5",
  service_name:"Deep Clean",issue_date:"2026-11-24",due_date:"2026-12-24",
  status:"Sent",line_items:[{description:"Kitchen and bathroom",quantity:2,rate:100,amount:200}],
  subtotal:200,discount:0,tax:0,total:200,amount_paid:50,balance_due:150,
  customer_notes:"Door code provided separately",notes:"INTERNAL SECRET",
  terms:"Net 30",is_consolidated:false,job_lines:[]
 });
 const s=Buffer.from(pdf).toString("latin1");
 assert.match(s,/^%PDF-1\.4/);
 assert.match(s,/\/Type \/Catalog/);
 assert.match(s,/xref\n0 /);
 assert.match(s,/%%EOF/);
 assert.match(s,/INV-2026-001/);
 assert.match(s,/Kitchen and bathroom/);
 assert.match(s,/Door code provided separately/);
 assert.doesNotMatch(s,/INTERNAL SECRET/);
});
test("invoice download is available on both desktop and mobile without print popup",()=>{
 const s=readFileSync(new URL("../components/invoices/InvoicesPage.tsx",import.meta.url),"utf8");
 assert.equal((s.match(/<Action text="Download PDF"/g)||[]).length,2);
 assert.match(s,/downloadInvoicePdf\(x\)/);
});

test("invoice PDF email uses attachment-bearing verified Communications delivery",()=>{
 const ui=readFileSync(new URL("../components/invoices/InvoicesPage.tsx",import.meta.url),"utf8");
 assert.equal((ui.match(/<Action text="Email PDF"/g)||[]).length,2);
 assert.match(ui,/sendCommunicationsEmail\(/);
 assert.match(ui,/invoicePdfBytes\(invoice\)/);
 assert.match(ui,/contentType:"application\/pdf"/);
 assert.match(ui,/job\?\.job_number/);
 assert.match(ui,/job\?\.scheduled_date/);
 assert.match(ui,/communicationType:"Invoice"/);
});

test("consolidated PDF lists each visit once and retains additional charges", async () => {
 const pdf = await createPdf({
  invoice_number:"INV-CONSOLIDATED",issue_date:"2026-11-30",status:"Draft",
  is_consolidated:true,job_lines:[{job_number_snapshot:"JOB-123",property_name_snapshot:"Anaheim",
   property_address_snapshot:"123 Example Drive",service_name_snapshot:"Retail Cleaning",service_date_snapshot:"2026-11-27",amount:125}],
  line_items:[{description:"JOB-123 - Anaheim - Retail Cleaning",quantity:1,rate:125,amount:125},
   {description:"After-hours fee",quantity:1,rate:25,amount:25}],
  subtotal:150,discount:0,tax:0,total:150,amount_paid:0,balance_due:150
 });
 const rendered = Buffer.from(pdf).toString("latin1");
 assert.equal((rendered.match(/JOB-123/g) ?? []).length, 1);
 assert.match(rendered,/2026-11-27/);
 assert.match(rendered,/After-hours fee/);
});
