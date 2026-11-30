import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("public invoice print is visible and flows across pages, with customer notes", () => {
  const page = read("components/invoices/PublicInvoicePage.tsx");
  const css = read("app/globals.css");
  assert.match(page, /id="public-invoice" className="document-print-root/);
  assert.match(page, /print:overflow-visible/);
  assert.match(page, /invoice\.customer_notes&&<section/);
  assert.match(page, /Invoice Notes/);
  assert.match(page, /print:hidden/);
  assert.match(css, /body \* \{ visibility: hidden; \}/);
  assert.match(css, /\.document-print-root, \.document-print-root \* \{ visibility: visible; \}/);
  assert.match(css, /#public-invoice\.document-print-root \{[^}]*overflow: visible;/);
  assert.match(css, /#public-invoice > div \{[^}]*overflow: visible;/);
  assert.match(css, /#public-invoice \.overflow-x-auto \{ overflow: visible; \}/);
  assert.match(css, /#public-invoice tr \{ break-inside: avoid-page; \}/);
});

const displayItemsModule = {};
vm.runInNewContext(ts.transpileModule(
  readFileSync(new URL("../lib/invoices/displayItems.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText, { exports: displayItemsModule });

function renderInternalInvoicePrint(invoice) {
  const source = read("components/invoices/InvoicesPage.tsx");
  const script = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const output = { html: "", printed: false };
  const popup = {
    document: {
      write(content) { output.html += content; },
      close() {},
    },
    print() { output.printed = true; },
  };
  const exports = {};
  vm.runInNewContext(script + "\nexports.__printInvoice=printInvoice;", {
    exports,
    require: (name) => name === "@/lib/invoices/displayItems" ? displayItemsModule : {},
    window: { open: () => popup },
    Intl,
    console,
  });
  exports.__printInvoice(invoice);
  return output;
}

test("direct Print / Save PDF includes escaped customer notes and excludes internal notes", () => {
  const result = renderInternalInvoicePrint({
    id: "invoice-test",
    invoice_number: "INV-TEST",
    client_name: "Example Client",
    property_name: "Example Property",
    service_name: "Standard Cleaning",
    line_items: [{ id: "line1", description: "Cleaning", quantity: 1, rate: 125, amount: 125 }],
    is_consolidated: false,
    contract_billing_type: null,
    job: null,
    tax: 0,
    total: 125,
    amount_paid: 0,
    balance_due: 125,
    due_date: "2026-10-28",
    customer_notes: "Bring <supplies> & leave a note\nThank you!",
    notes: "PRIVATE STAFF-ONLY NOTE",
    terms: "Due upon receipt",
  });
  assert.equal(result.printed, true);
  assert.match(result.html, /<h3>Invoice Notes<\/h3>/);
  assert.match(result.html, /Bring &lt;supplies&gt; &amp; leave a note<br>Thank you!/);
  assert.match(result.html, /Due upon receipt/);
  assert.doesNotMatch(result.html, /PRIVATE STAFF-ONLY NOTE/);
  assert.doesNotMatch(result.html, /<supplies>/);
});

test("empty customer notes are omitted from the direct print document", () => {
  const result = renderInternalInvoicePrint({
    invoice_number: "INV-EMPTY",
    line_items: [],
    is_consolidated: false,
    contract_billing_type: null,
    job: null,
    tax: 0,
    total: 0,
    amount_paid: 0,
    balance_due: 0,
    customer_notes: " ",
  });
  assert.equal(result.printed, true);
  assert.doesNotMatch(result.html, /<h3>Invoice Notes<\/h3>/);
});

test("public invoice photos print in fixed groups without fragmenting across pages", () => {
  const page = read("components/invoices/PublicInvoicePage.tsx");
  const css = read("app/globals.css");

  assert.match(page, /invoice-service-photos mt-8/);
  assert.match(page, /invoice-service-photo-pages mt-3/);
  assert.match(page, /Math\.ceil\(photos\.length \/ 4\)/);
  assert.match(page, /photos\.slice\(pageIndex \* 4 \+ rowIndex \* 2, pageIndex \* 4 \+ rowIndex \* 2 \+ 2\)/);
  assert.match(page, /invoice-service-photo-sheet/);
  assert.match(page, /invoice-service-photo-row grid grid-cols-2 gap-3/);
  assert.match(page, /photo\.caption&&<figcaption/);
  assert.match(css, /#public-invoice \.invoice-service-photos \{[^}]*break-before: page;/);
  assert.match(css, /#public-invoice \.invoice-service-photo-sheet \+ \.invoice-service-photo-sheet \{[^}]*page-break-before: always;/);
  assert.match(css, /#public-invoice \.invoice-service-photo-row \{[^}]*display: flex;[^}]*page-break-inside: avoid;/);
  assert.match(css, /#public-invoice \.invoice-service-photo \{[^}]*border: 0;[^}]*page-break-inside: avoid;/);
  assert.match(css, /#public-invoice \.invoice-service-photo img \{[^}]*max-width: 100%;[^}]*max-height: 3\.25in;[^}]*object-fit: contain;/);
  assert.doesNotMatch(css, /#public-invoice \.invoice-service-photo-grid \{[^}]*display: grid;/);
});

test("public invoice print requires all photos to load successfully", () => {
  const page = read("components/invoices/PublicInvoicePage.tsx");
  const css = read("app/globals.css");
  assert.match(page, /const printReady = !photosLoading && !photosError && !photoFailed && readyPhotoCount === photos\.length;/);
  assert.match(page, /onLoad=\{\(\) => setPhotoLoadState/);
  assert.match(page, /onError=\{\(\) => setPhotoLoadState/);
  assert.match(page, /disabled=\{!printReady\}/);
  assert.match(page, /Service photos are unavailable\. Refresh before printing/);
  assert.match(css, /#public-invoice \.invoice-customer-notes \{[^}]*break-inside: avoid-page;/);
  assert.match(css, /#public-invoice > div > article > footer \{[^}]*break-inside: avoid-page;/);
});

test("invoice photos use stable, access-scoped, resized previews rather than expiring full-size links", () => {
  const listing = read("app/api/public/invoices/[token]/photos/route.ts");
  const photo = read("app/api/public/invoices/[token]/photos/[photoId]/route.ts");
  const page = read("components/invoices/PublicInvoicePage.tsx");
  assert.doesNotMatch(listing, /createSignedUrls|signedUrl/);
  assert.match(listing, /photos: data\.map\(\(photo\) =>/);
  assert.match(listing, /photos\/\$\{encodeURIComponent\(photo\.id\)\}/);
  assert.match(photo, /client_access_token_expires_at/);
  assert.match(photo, /\.eq\("invoice_id", invoice\.id\)/);
  assert.match(photo, /\.eq\("customer_visible", true\)/);
  assert.match(photo, /OPERATIONAL_PHOTO_BUCKET/);
  assert.match(photo, /\.resize\(\{ width: 1000, height: 1000, fit: "inside", withoutEnlargement: true \}\)/);
  assert.match(photo, /\.jpeg\(\{ quality: 78, mozjpeg: true \}\)/);
  assert.match(photo, /"Cache-Control": "private, no-store, max-age=0"/);
  assert.match(page, /photoLoadState\[photo\.id\] === "failed" \? "Photo unavailable\. Retry photos below\."/);
  assert.match(page, /setPhotoRevision\(\(value\)=>value\+1\)/);
  assert.match(page, /max-h-56 w-full object-contain/);
  assert.doesNotMatch(page, /aspect-\[4\/3\] w-full object-cover/);
});
