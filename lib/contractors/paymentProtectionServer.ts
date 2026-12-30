import "server-only";
import {bookingClientKind} from "./bravaPayout";
import {ContractorAccessError,type ContractorContext} from "./server";
export async function paymentProtection(ctx:ContractorContext,companyId:string){
 const db=ctx.admin;
 const [company,agreement,control]=await Promise.all([
 db.from("contractor_companies").select("id,name,client_id,payment_terms,contact_email,agreements_email").eq("id",companyId).single(),
 db.from("contractor_payment_agreements").select("*").eq("company_id",companyId).maybeSingle(),
 db.from("contractor_payment_controls").select("*").eq("company_id",companyId).maybeSingle()]);
 if(company.error||agreement.error||control.error)throw company.error??agreement.error??control.error;
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const invoices=company.data.client_id?await db.from("invoices").select("invoice_number,due_date,balance_due").eq("client_id",company.data.client_id).is("archived_at",null).not("status","in",'("Draft","Cancelled","Canceled","Void","Voided","Paid")').lt("due_date",today).gt("balance_due",0):{data:[],error:null};
 if(invoices.error)throw invoices.error;
 const overdue=invoices.data??[];
 const exception=Boolean(control.data?.exception_until&&new Date(control.data.exception_until)>new Date());
 // Rose Company and Brava may create and receive new assignments without a signed payment agreement.
 // Other contractors retain the signed-agreement requirement; all companies remain subject to manual holds and overdue-invoice protection.
 const agreementRequired=!["brava","rose"].includes(bookingClientKind(company.data.name)??"");
 const missingSignature=agreementRequired&&!agreement.data?.partner_signed_at;
 const blocked=Boolean(control.data?.manual_hold)||(!exception&&(missingSignature||overdue.length>0));
 return {company:company.data,agreement:agreement.data,control:control.data,overdue,blocked,exception,agreementRequired};
}
export async function requirePaymentProtection(ctx:ContractorContext,companyId:string){
 const state=await paymentProtection(ctx,companyId);
 if(!state.blocked)return;
 const reason=state.control?.manual_hold?"a manual credit hold is active"
  :state.overdue.length?"past-due invoices must be resolved"
  :"a signed payment agreement is required";
 throw new ContractorAccessError(`New assignments are on hold because ${reason}. Contact StudioScrubz management.`,409);
}
