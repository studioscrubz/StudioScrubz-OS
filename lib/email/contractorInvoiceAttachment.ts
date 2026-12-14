import "server-only";
import {readFile} from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {invoicePdfBytes} from "@/lib/invoices/downloadPdf";
import {formatJobServiceAddress} from "@/types/job";
import type {InvoiceWithRelations} from "@/types/invoice";
import type {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {isLjContractor,ljAccountingEmail} from "./ljDeliveryPolicy";
export async function contractorInvoiceAttachment(admin:ReturnType<typeof createSupabaseAdminClient>,invoiceId:string){
 const {data:invoice,error}=await admin.from("invoices").select("*,job_lines:invoice_job_lines(*),job:jobs!invoices_job_id_fkey(job_number,scheduled_date,property:properties!jobs_property_id_fkey(address,address_line_2,city,state,zip))").eq("id",invoiceId).single();
 if(error&&error.code!=="PGRST116"){
  console.error("Invoice PDF query failed.",error.code);
  throw new Error("Invoice details could not be loaded for delivery.");
 }
 if(!invoice||invoice.archived_at||["Cancelled","Archived"].includes(invoice.status))throw new Error("Invoice unavailable for delivery.");
 if(!invoice.client_id)return null;
 const {data:company,error:ce}=await admin.from("contractor_companies").select("name,contact_email,billing_email").eq("client_id",invoice.client_id).maybeSingle();
 if(ce)throw ce;
 const {data:client,error:cl}=await admin.from("clients").select("client_type,email").eq("id",invoice.client_id).single();
 if(cl)throw cl;
 if(!company&&client.client_type!=="Contractor")return null;
 const isLJ = isLjContractor(invoice.client_name ?? "", invoice.customer_email)
  || isLjContractor(company?.name ?? "", company?.contact_email ?? null)
  || isLjContractor("", company?.billing_email ?? client.email);
 if (isLJ && !/\bLJ-(?=[A-Z0-9-]*\d)[A-Z0-9]+(?:-[A-Z0-9]+)*\b/i.test(invoice.customer_notes ?? "")) {
  throw new Error("Add the LJ work order number to Invoice Notes before emailing this invoice.");
 }
 const recipient = isLJ ? ljAccountingEmail : (company?.billing_email || company?.contact_email || invoice.customer_email || client.email);
 if(!recipient||!/^\S+@\S+\.\S+$/.test(recipient))throw new Error("Contractor billing email is unavailable.");
 const job=invoice.job?{...invoice.job,service_address:formatJobServiceAddress(invoice.job.property)}:null;
 if (isLJ) {
  const hasPropertyAddress = invoice.is_consolidated
   ? invoice.job_lines.length > 0 && invoice.job_lines.every(line => Boolean(line.property_address_snapshot?.trim()))
   : Boolean(invoice.job?.property?.address?.trim());
  if (!hasPropertyAddress) {
   throw new Error("Add the property address for every service location before emailing this LJ invoice.");
  }
 }
 let logo:Uint8Array|undefined;
 try{logo=await sharp(await readFile(path.join(process.cwd(),"public/branding/document-banner.jpg"))).resize(750,146,{fit:"fill"}).toColourspace("srgb").jpeg({quality:88}).toBuffer();}catch{ /* retain branded header if asset is unavailable */ }
 const bytes=await invoicePdfBytes({...invoice,job} as unknown as InvoiceWithRelations,logo);
 return {recipient:recipient.trim().toLowerCase(),invoice,attachment:{filename:invoice.invoice_number.replace(/[^A-Za-z0-9._-]/g,"_")+".pdf",content:Buffer.from(bytes).toString("base64"),contentType:"application/pdf"}};
}
