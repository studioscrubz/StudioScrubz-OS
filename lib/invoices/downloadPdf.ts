import { invoiceDisplayItems } from "@/lib/invoices/displayItems";
import type {InvoiceWithRelations} from "@/types/invoice";

// One branded PDF source for previews, downloads and invoice email attachments.
// Keep financial figures and customer-facing terms exactly as saved in the invoice.
const GREEN="#143d1a";
const GOLD="#d4af37";
const money=(value:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(value);
function readable(value:unknown):string{
 return String(value??"").normalize("NFKD")
  .replace(/[\u0300-\u036f]/g,"")
  .replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"')
  .replace(/[\u2013\u2014]/g,"-").replace(/\u2026/g,"...")
  .replace(/\u2022/g,"-").replace(/\?{2,}/g," ").replace(/[\u00a0\u2000-\u200b\ufeff]/g," ")
  .replace(/[^\x0a\x0d\x20-\x7e]/g,"");
}
function escaped(value:string):string{
 return readable(value).replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)");
}
function wrap(value:unknown,max=90):string[]{
 const out:string[]=[];
 for(const paragraph of readable(value).split(/\r?\n/)){
  if(!paragraph.trim()){out.push("");continue;}
  let current="";
  for(const word of paragraph.trim().split(/\s+/)){
   if(word.length>max){
    if(current){out.push(current);current="";}
    for(let i=0;i<word.length;i+=max)out.push(word.slice(i,i+max));
    continue;
   }
   if(current && (current+" "+word).length>max){out.push(current);current="";}
   current=current?current+" "+word:word;
  }
  if(current)out.push(current);
 }
 return out;
}
function rgb(hex:string):string{
 const parts=[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16)/255);
 return parts.map(n=>n.toFixed(3)).join(" ");
}
function textAt(text:string,x:number,y:number,size=10,bold=false,color="#232a24"):string{
 return `${rgb(color)} rg BT /${bold?"F2":"F1"} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escaped(text)}) Tj ET\n`;
}
function rectangle(x:number,y:number,w:number,h:number,color:string):string{
 return `${rgb(color)} rg ${x} ${y} ${w} ${h} re f\n`;
}

async function logoImage():Promise<Uint8Array|null>{
 if(typeof Image==="undefined"||typeof document==="undefined"||typeof atob==="undefined")return null;
 return new Promise(resolve=>{
  const image=new Image();
  image.onload=()=>{
   try{
    const canvas=document.createElement("canvas");
    canvas.width=750;canvas.height=146;
    const ctx=canvas.getContext("2d");
    if(!ctx)return resolve(null);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const base64=canvas.toDataURL("image/jpeg",0.88).split(",")[1];
    const binary=atob(base64);
    resolve(Uint8Array.from(binary,ch=>ch.charCodeAt(0)));
   }catch{resolve(null);}
  };
  image.onerror=()=>resolve(null);
  image.src="/branding/document-banner.jpg";
 });
}

async function brandedPdfBytes(title:string,number:string,render:(layout:{line:(content:string,bold?:boolean,size?:number,color?:string,left?:number)=>void;heading:(value:string)=>void;field:(label:string,value:unknown)=>void;gap:(amount?:number)=>void;check:(height:number)=>void;total:(value:string)=>void;serviceRow:(description:string,quantity:string,rate:string,amount:string,header?:boolean)=>void})=>void,serverLogo?:Uint8Array,invoice?:InvoiceWithRelations):Promise<Uint8Array>{
 const logo=serverLogo??(invoice?await logoImage():null);
 const streams:string[]=[];
 let commands="";
 let y=610;
 const startPage=()=>{
  if(commands)streams.push(commands);
  commands="";
  if(invoice){
   commands+=rectangle(44,621,524,135,"#d9e5d4");
   commands+=rectangle(45,622,522,133,"#ffffff");
   if(logo)commands+="q 522 0 0 101.616 45 653.384 cm /Im1 Do Q\n";
   else commands+=rectangle(45,654,522,101,GREEN)+textAt("StudioScrubz",65,700,25,true,GOLD);
   commands+=textAt(title,58,636,19,true,GREEN);
   commands+=textAt(number,158,638,10,true,GREEN);
   commands+=rectangle(366,626,191,23,"#f0f5eb");
   commands+=textAt("Invoice Date: "+invoice.issue_date,374,640,8,true,GREEN);
   commands+=textAt("Due Date: "+(invoice.due_date??"Due on receipt"),374,630,8,true,GREEN);
   commands+=rectangle(44,27,524,28,GREEN);
   commands+=textAt("No mess. No stress.",249,37,11,true,"#e7cb56");
   y=597;
   return;
  }
  commands+=rectangle(0,678,612,114,GREEN);
  commands+=`${rgb("#80b645")} rg 0 670 m 230 650 420 703 612 689 c 612 671 l 0 657 l h f\n`;
  commands+=rectangle(0,0,612,37,GREEN);
  commands+=rectangle(0,37,612,7,"#a4d766");
  commands+=textAt("No mess. No stress.",242,13,12,true,"#ffffff");
  if(logo)commands+="q 88 0 0 88 34 690 cm /Im1 Do Q\n";
  commands+=textAt("StudioScrubz",logo?138:46,732,25,true,GOLD);
  commands+=textAt("PROFESSIONAL CLEANING SERVICES",logo?140:48,712,8,true,"#ffffff");
  commands+=textAt(title,43,638,25,true,GREEN);
  commands+=textAt(number,44,622,10,true,GREEN);
  y=590;
 };
 const check=(height:number)=>{if(y-height<68)startPage();};
 const gap=(amount=11)=>{check(amount);y-=amount;};
 const line=(content:string,bold=false,size=10,color="#232a24",left=44)=>{
  const max=left===44?88:73;
  for(const value of wrap(content,max)){
   check(size+6);
   commands+=textAt(value,left,y,size,bold,color);
   y-=size+5;
  }
 };
 const heading=(value:string)=>{
  check(33);gap(5);
  if(invoice){
   commands+=textAt(value,44,y,13,true,GREEN);y-=22;return;
  }
  commands+=rectangle(44,y-6,524,23,GREEN);
  commands+=textAt(value.toUpperCase(),53,y+1,11,true,"#ffffff");y-=31;
 };
 const field=(label:string,value:unknown)=>{
  const clean=readable(value);
  if(clean)line(label+": "+clean,false,10);
 };
 const total=(value:string)=>{check(24);commands+=rectangle(44,y-7,524,20,"#e9f5d6");commands+=textAt(value,54,y,12,true,GREEN);y-=30;};
 const serviceRow=(description:string,quantity:string,rate:string,amount:string,header=false)=>{
  const descriptions=wrap(description,48);
  check(22);
  if(header)commands+=rectangle(44,y-6,524,21,GREEN);
  const color=header?"#ffffff":"#232a24";
  commands+=textAt(quantity,341,y,9,header,color);
  commands+=textAt(rate,408,y,9,header,color);
  commands+=textAt(amount,484,y,9,true,color);
  for(const value of descriptions){
   check(15);
   commands+=textAt(value,53,y,9,header,color);
   y-=14;
  }
  if(!header)commands+=rectangle(44,y+4,524,0.6,"#d9e5d4");
  y-=9;
 };
 startPage();
 render({line,heading,field,gap,check,total,serviceRow});
 streams.push(commands);
 const objects:string[]=[];
 const push=(value:string)=>{objects.push(value);return objects.length;};
 const catalog=push(""),tree=push("");
 const regular=push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
 const bold=push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
 const logoRef=logo?push(""):null;
 const refs:number[]=[];
 for(const stream of streams){
  const content=push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  refs.push(push(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> ${logoRef?"/XObject << /Im1 "+logoRef+" 0 R >>":""} >> /Contents ${content} 0 R >>`));
 }
 if(logoRef&&logo){
  const binary=Array.from(logo,n=>String.fromCharCode(n)).join("");
  objects[logoRef-1]=`<< /Type /XObject /Subtype /Image /Width ${invoice?750:220} /Height ${invoice?146:220} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.byteLength} >>\nstream\n${binary}\nendstream`;
 }
 objects[tree-1]=`<< /Type /Pages /Count ${refs.length} /Kids [${refs.map(n=>n+" 0 R").join(" ")}] >>`;
 objects[catalog-1]=`<< /Type /Catalog /Pages ${tree} 0 R >>`;
 let doc="%PDF-1.4\n";
 const offsets=[0];
 for(const [i,body] of objects.entries()){
  offsets.push(doc.length);doc+=`${i+1} 0 obj\n${body}\nendobj\n`;
 }
 const xref=doc.length;
 doc+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
 for(const offset of offsets.slice(1))doc+=String(offset).padStart(10,"0")+" 00000 n \n";
 doc+=`trailer\n<< /Size ${objects.length+1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return Uint8Array.from(doc,char=>char.charCodeAt(0)&255);
}

export async function invoicePdfBytes(invoice:InvoiceWithRelations,serverLogo?:Uint8Array):Promise<Uint8Array>{
 return brandedPdfBytes("INVOICE",invoice.invoice_number,({line,heading,field,gap,check,total,serviceRow})=>{
 heading("Bill To");
 field("Client / Company",invoice.client_name);
 field("Property / Site",invoice.property_name);
 heading("Invoice Details");
 field("Status",invoice.status);
 field("Service",invoice.service_name);
 if(invoice.job?.job_number)line(invoice.job.job_number,true,10);
 if(invoice.job?.scheduled_date)field("Service Date",invoice.job.scheduled_date);
 if(invoice.job?.service_address)field("Service Address",invoice.job.service_address);
 gap(7);
 if(invoice.is_consolidated && invoice.job_lines.length){
  heading("Jobs & Service Locations");
  for(const job of invoice.job_lines){
   line([job.job_number_snapshot,job.service_date_snapshot,money(job.amount)].filter(Boolean).join("  |  "),true,9);
   line([job.property_name_snapshot,job.property_address_snapshot,job.service_name_snapshot].filter(Boolean).join("  |  "),false,9);
   gap(3);
  }
 }
 const serviceItems=invoiceDisplayItems(invoice);
 if(serviceItems.length){
  check(80);
  heading("Services");
  serviceRow("Description","Quantity","Rate","Amount",true);
  for(const item of serviceItems){
   serviceRow(item.description||"Service",String(item.quantity),money(item.rate),money(item.amount));
  }
 }
 heading("Totals");
 field("Subtotal",money(invoice.subtotal));
 if(invoice.discount>0)field("Discount","-"+money(invoice.discount));
 if(invoice.tax>0)field("Tax",money(invoice.tax));
 total("TOTAL   "+money(invoice.total));
 field("Amount Paid",money(invoice.amount_paid));
 line("BALANCE DUE   "+money(invoice.balance_due),true,12,GREEN);
 if(invoice.customer_notes?.trim()){
  heading("Invoice Notes");for(const value of wrap(invoice.customer_notes,88))line(value,false,9);
 }
 if(invoice.terms?.trim()){
  heading("Payment Terms");
  for(const value of wrap(invoice.terms,88)){
   if(value)line(value,false,9);
   else gap(7);
  }
 }

 },serverLogo,invoice);
}
export async function brandedContractorAgreementPdfBytes(terms:string,signatures:string,serverLogo:Uint8Array):Promise<Uint8Array>{
 return brandedPdfBytes("CONTRACTOR AGREEMENT","Subcontractor Service Agreement / Payment Protection Addendum",({line,heading,gap,check})=>{
  heading("Agreement terms");
  for(const paragraph of terms.split(/\n\n/)){for(const value of wrap(paragraph,88))line(value,false,10);gap(7);}
  check(120);
  heading("Signatures");
  for(const value of wrap(signatures,88))line(value,false,10);
  gap(8);
  line("747-365-6265 | info@studioscrubz.com | studioscrubz.com",false,9);
 },serverLogo);
}

export async function downloadInvoicePdf(invoice:InvoiceWithRelations):Promise<void>{
 const bytes=await invoicePdfBytes(invoice);
 const blob=new Blob([bytes as BlobPart],{type:"application/pdf"});
 const url=URL.createObjectURL(blob);
 const link=document.createElement("a");
 link.href=url;
 link.download=readable(invoice.invoice_number).replace(/[^A-Za-z0-9._-]/g,"_")+".pdf";
 document.body.appendChild(link);
 link.click();
 link.remove();
 window.setTimeout(()=>URL.revokeObjectURL(url),60000);
}
