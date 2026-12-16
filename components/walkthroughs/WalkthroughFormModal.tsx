"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { archiveWalkthrough, createWalkthrough, getAvailableEstimates, getEligibleWalkthroughAssignees, getWalkthroughClients, getWalkthroughProperties, permanentlyDeleteAssessment, syncQualificationRecords, updateWalkthrough, WalkthroughDuplicateError } from "@/lib/services/walkthroughs";
import type { WalkthroughAssigneeOption } from "@/lib/services/walkthroughs";
import type { Client } from "@/types/client";
import type { AvailableEstimate, CustomerPhotoAssessmentSubmission, WalkthroughInput, WalkthroughMeasurements, WalkthroughRecommendation, WalkthroughScopeItem, WalkthroughStatus, WalkthroughUpdate, WalkthroughWithRelations } from "@/types/walkthrough";
import { EMPTY_MEASUREMENTS } from "@/types/walkthrough";
import type { Property } from "@/types/property";
import { findCatalogService, getAvailableServiceAddons, getServiceCatalog } from "@/lib/services/serviceCatalog";
import type { CatalogService, ServiceCatalogBundle } from "@/types/serviceCatalog";
import { CatalogAddonPicker } from "@/components/serviceCatalog/CatalogAddonPicker";
import { PhotoUploader } from "@/components/photos/PhotoUploader";
import type { WalkthroughPhotoCategory } from "@/types/photo";
import { useAuth } from "@/components/auth/AuthProvider";
import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";
import { serviceFrequencyLabel } from "@/lib/scheduling/frequency";
import { salesStageForAssessment } from "@/lib/walkthroughWorkflow";
import { SalesContactAttempts } from "@/components/walkthroughs/SalesContactAttempts";
import { PhotoSubmissionAccessCard } from "@/components/walkthroughs/PhotoSubmissionAccessCard";
import {
  PostConstructionFieldWalkthrough,
  postConstructionCompletionIssues,
} from "@/components/walkthroughs/PostConstructionFieldWalkthrough";
import { AssessmentHistory } from "@/components/walkthroughs/AssessmentHistory";

const scopeOptions = ["Floors", "Bathrooms", "Kitchen", "Windows", "Baseboards", "Appliances", "Common Areas", "Workstations", "Trash", "Sanitizing", "Pressure Washing", "Other"];
const recommendationOptions = ["Deep cleaning recommended", "Recurring service recommended", "Additional crew recommended", "Special equipment required", "Pressure washing recommended", "Carpet service recommended"];
const photoCategories: readonly WalkthroughPhotoCategory[] = ["General", "Exterior", "Interior", "Kitchen", "Bathroom", "Flooring", "Damage / Concern", "Other"];

type Props = { page?: boolean; walkthrough?: WalkthroughWithRelations; initialEstimate?: AvailableEstimate; onClose: () => void; onSaved: () => void; onArchived?: () => void; onDeleted?: () => void; onViewDuplicate?: (walkthrough: WalkthroughWithRelations) => void };

export function WalkthroughFormModal({ page = false, walkthrough, initialEstimate, onClose, onSaved, onArchived, onDeleted, onViewDuplicate }: Props) {
  const router = useRouter();
  const { profile } = useAuth();
  const canWritePhotos = Boolean(profile && ["Master Admin", "Administrator", "Manager", "Sales"].includes(profile.role));
  const canArchive = Boolean(profile && ["Master Admin", "Administrator", "Manager"].includes(profile.role));
  const canPermanentlyDelete = profile?.is_active === true && profile.role === "Master Admin";
  const [mode, setMode] = useState<"estimate" | "manual">(walkthrough?.estimate_id || initialEstimate ? "estimate" : "manual");
  const [estimates, setEstimates] = useState<AvailableEstimate[]>(initialEstimate ? [initialEstimate] : []);
  const [clients, setClients] = useState<Client[]>(walkthrough?.client ? [walkthrough.client] : []);
  const [properties, setProperties] = useState<Property[]>(walkthrough?.property ? [walkthrough.property] : []);
  const [services, setServices] = useState<CatalogService[]>([]);
  const [catalog,setCatalog]=useState<ServiceCatalogBundle|null>(null);
  const [estimateId, setEstimateId] = useState(walkthrough?.estimate_id ?? initialEstimate?.id ?? "");
  const [clientId, setClientId] = useState(walkthrough?.client_id ?? initialEstimate?.client_id ?? "");
  const [propertyId, setPropertyId] = useState(walkthrough?.property_id ?? initialEstimate?.property_id ?? "");
  const [estimateSearch, setEstimateSearch] = useState("");
  const [date, setDate] = useState(walkthrough?.walkthrough_date ?? "");
  const [time, setTime] = useState(walkthrough?.walkthrough_time?.slice(0, 5) ?? "");
  const [eligibleAssignees, setEligibleAssignees] = useState<WalkthroughAssigneeOption[]>([]);
  const [assignedEmployeeId, setAssignedEmployeeId] = useState(walkthrough?.assigned_employee_id ?? "");
  const [assignedTo, setAssignedTo] = useState(walkthrough?.assigned_to ?? "");
  const [notes, setNotes] = useState(walkthrough?.notes ?? initialEstimate?.notes ?? "");
  const [customerNotes,setCustomerNotes]=useState(walkthrough?.estimate?.notes??initialEstimate?.notes??"");
  const [status] = useState<WalkthroughStatus>(walkthrough?.status ?? "New");
  const [measurements, setMeasurements] = useState<WalkthroughMeasurements>(()=>initialMeasurements(walkthrough,initialEstimate));
  const [scope, setScope] = useState<WalkthroughScopeItem[]>(()=>walkthrough?.scope??initialEstimate?.result.scope.map((label,index)=>({id:`estimate-scope-${index}`,label}))??[]);
  const [recommendations, setRecommendations] = useState<WalkthroughRecommendation[]>(walkthrough?.recommendations ?? []);
  const [customScope, setCustomScope] = useState("");
  const [customRecommendation, setCustomRecommendation] = useState("");
  const [loading, setLoading] = useState(!initialEstimate && !walkthrough);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<WalkthroughWithRelations | null>(null);

  useOperationalRealtime(["services", "service_addons", "service_addon_links", "service_price_tiers", "recurring_pricing_rules"], async () => {
    const bundle = await getServiceCatalog();
    setServices(bundle.services);
    setCatalog(bundle);
    setMeasurements(current=>withCatalogServiceDescription(current,bundle,initialEstimate??walkthrough?.estimate));
  });

  useEffect(() => {
    let active = true;
    void Promise.all([getAvailableEstimates(), getWalkthroughClients(), getWalkthroughProperties(), getServiceCatalog(), getEligibleWalkthroughAssignees()])
      .then(([estimateRows, clientRows, propertyRows, bundle, assigneeRows]) => { if (active) { setEligibleAssignees(assigneeRows); setEstimates(mergeById(estimateRows, initialEstimate ? [initialEstimate] : [])); setClients(mergeById(clientRows, walkthrough?.client ? [walkthrough.client] : [])); setProperties(mergeById(propertyRows, walkthrough?.property ? [walkthrough.property] : [])); setServices(bundle.services);setCatalog(bundle);setMeasurements(current=>withCatalogServiceDescription(current,bundle,initialEstimate??walkthrough?.estimate)); } })
      .catch((caught: unknown) => { console.error("Walkthrough relationship data failed to load", caught); if (active) setError(message(caught, "Estimate, client, or property information could not be loaded.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [initialEstimate, walkthrough]);

  const selectedEstimate = estimates.find((item) => item.id === estimateId) ?? initialEstimate;
  const selectedClient = selectedEstimate?.client ?? clients.find((item) => item.id === clientId) ?? walkthrough?.client;
  const selectedProperty = selectedEstimate?.property ?? properties.find((item) => item.id === propertyId) ?? walkthrough?.property;
  const division = selectedEstimate?.division ?? selectedProperty?.property_type ?? (selectedClient?.client_type === "Contractor" ? "Residential" : selectedClient?.client_type) ?? "Residential";
  const filteredEstimates = useMemo(() => { const term = estimateSearch.trim().toLocaleLowerCase(); return estimates.filter((item) => !term || [item.estimate_number, displayClient(item.client), item.property?.address||"Deleted Property", item.service_name].filter(Boolean).join(" ").toLocaleLowerCase().includes(term)); }, [estimateSearch, estimates]);
  const clientProperties = properties.filter((item) => item.client_id === clientId);
  const catalogService=catalog?findCatalogService(catalog.services,division,measurements.serviceType):undefined;
  const availableAddons=catalog&&catalogService?getAvailableServiceAddons(catalog,catalogService.id,division):[];
  const onSiteMethod=measurements.assessmentMethod==="On-Site Walkthrough"||measurements.assessmentMethod==="In-Person Walkthrough";

  function chooseEstimate(id: string) { setEstimateId(id); const found = estimates.find((item) => item.id === id); if (found) { setClientId(found.client_id ?? ""); setPropertyId(found.property_id ?? ""); setMeasurements(current=>withCatalogServiceDescription({...current,...("calculatorType" in found.result.calculatorInput?initialMeasurements(undefined,found):{}),serviceType:found.service_name??found.result.serviceName,serviceDescription:found.result.serviceDescription?.trim()??"",catalogAddons:found.result.catalogAddons??[]},catalog,found)); } }
  function chooseService(serviceId:string){const service=services.find(item=>item.id===serviceId);if(service)setMeasurements(current=>({...current,serviceType:service.service_name,serviceDescription:service.description?.trim()??"",catalogAddons:[]}))}
  function chooseClient(id: string) { setClientId(id); setPropertyId(""); }
  function addScope(label: string) { if (label.trim() && !scope.some((item) => item.label.toLocaleLowerCase() === label.trim().toLocaleLowerCase())) setScope([...scope, { id: crypto.randomUUID(), label: label.trim() }]); setCustomScope(""); }
  function addRecommendation(text: string) { if (text.trim() && !recommendations.some((item) => item.text.toLocaleLowerCase() === text.trim().toLocaleLowerCase())) setRecommendations([...recommendations, { id: crypto.randomUUID(), text: text.trim() }]); setCustomRecommendation(""); }

  async function save(nextStatus?: WalkthroughStatus) {
    if (!clientId || !propertyId) return setError("Select a valid client and property relationship.");
    if (!measurements.currentCleaningSituation) return setError("Select Yes or No for Current Cleaner / Vendor.");
    if (!walkthrough && !assignedEmployeeId) return setError("Assign an active Master Admin, Manager, or Crew Lead before creating this assessment.");
    if (!walkthrough && (!date || !time)) return setError("Walkthrough date and time are required before creating this assessment.");
    if ((measurements.assessmentMethod === "On-Site Walkthrough" || measurements.assessmentMethod === "In-Person Walkthrough")&&(!date || !time)) return setError("On-site walkthrough date and time are required.");
    if (mode === "estimate" && !estimateId) return setError("Select an estimate or choose Create Without Estimate.");
    setSaving(true); setError(null); setDuplicate(null);
    const effectiveStatus=nextStatus??status;

    if (
      effectiveStatus === "Completed" &&
      /post[- ]construction/i.test(measurements.serviceType)
    ) {
      const issues = postConstructionCompletionIssues(
        measurements,
        false
      );

      if (issues.length) {
        return setError(
          `Complete or mark for follow-up: ${issues.join(", ")}.`
        );
      }
    }
    const input: WalkthroughUpdate = { estimate_id: mode === "estimate" ? estimateId : null, client_id: clientId, property_id: propertyId, division, walkthrough_date: date || null, walkthrough_time: time || null, status: effectiveStatus, sales_stage: /post[- ]construction/i.test(measurements.serviceType)?salesStageForAssessment({status:effectiveStatus,measurements,walkthrough_date:date||null,walkthrough_time:time||null,pricing_review:walkthrough?.pricing_review}):walkthrough?.sales_stage, contact_name: selectedEstimate ? customerName(selectedEstimate) : selectedClient ? displayClient(selectedClient) : null, phone: selectedEstimate?.customer_phone ?? selectedClient?.phone ?? null, email: selectedEstimate?.customer_email ?? selectedClient?.email ?? null, assigned_employee_id: assignedEmployeeId || null, assigned_to: clean(assignedTo), notes: clean(notes), scope, measurements, recommendations };
    try {
      if (walkthrough) await updateWalkthrough(walkthrough.id, input); else await createWalkthrough({ ...input, photos: [] } as WalkthroughInput);
      await syncQualificationRecords({estimate:selectedEstimate,property:selectedProperty,measurements,customerNotes});
      onSaved();
      if (!walkthrough && !page) router.push("/walkthroughs");
    }
    catch (caught) { console.error("Walkthrough save failed", caught); if (caught instanceof WalkthroughDuplicateError) setDuplicate(caught.walkthrough); else setError(message(caught, "The walkthrough could not be saved.")); }
    finally { setSaving(false); }
  }

  async function archive() {
    if (!walkthrough || !window.confirm("Archive this Assessment?")) return;
    setSaving(true); setError(null);
    try { await archiveWalkthrough(walkthrough.id); (onArchived ?? onSaved)(); }
    catch (caught) { setError(message(caught, "The Assessment could not be archived.")); }
    finally { setSaving(false); }
  }

  async function reviewCustomerSubmission(action:"approve"|"more"|"onsite") {
    if (!walkthrough || !measurements.customerPhotoAssessment || !profile) return;
    const reviewNote=action==="more"?window.prompt("What additional information or photos are needed?"):
      action==="onsite"?window.prompt("Optional note for the on-site Assessment:", "An on-site Assessment is required to verify scope and condition."):null;
    if(action==="more"&&!reviewNote?.trim())return;
    if(action!=="more"&&!window.confirm(action==="approve"?"Approve this customer Photo Assessment for the existing pricing review workflow?":"Require an on-site Assessment? The customer submission and photos will be preserved."))return;
    const now=new Date().toISOString();
    const nextMeasurements:WalkthroughMeasurements={...measurements,customerPhotoAssessment:{...measurements.customerPhotoAssessment,reviewStatus:action==="approve"?"Approved for Pricing":action==="more"?"More Information Requested":"On-Site Assessment Required",reviewNote:reviewNote?.trim()||null,reviewedAt:now,reviewedBy:profile.id},...(action==="more"?{photoSubmissionStatus:"Sent" as const}:{})};
    setSaving(true);setError(null);
    try{
      await updateWalkthrough(walkthrough.id,{measurements:nextMeasurements,scope,status:action==="approve"?"Completed":status,sales_stage:action==="approve"?"Pricing Review":action==="more"?"Awaiting Customer Photos":date&&time?"Walkthrough Scheduled":"Assessment Method Required"});
      setMeasurements(nextMeasurements);onSaved();
    }catch(caught){setError(message(caught,"The customer submission review could not be saved."))}finally{setSaving(false)}
  }

  async function removePermanently() {
    if (!walkthrough || !window.confirm(`Permanently delete this Assessment for ${selectedClient ? displayClient(selectedClient) : "this client"}?\n\nThe Assessment will be permanently removed. Retained communication history and downstream business records will NOT be deleted. This action cannot be undone.`)) return;
    setSaving(true); setError(null);
    try { const deleted=await permanentlyDeleteAssessment(walkthrough.id);if(!deleted)throw new Error("The Assessment no longer exists.");(onDeleted??onSaved)(); }
    catch (caught) { setError(message(caught, "The Assessment could not be permanently deleted.")); }
    finally { setSaving(false); }
  }

  return <div className={page ? "py-4 sm:py-6" : "fixed inset-0 z-[75] overflow-y-auto bg-[#07190a]/65 p-3 backdrop-blur-[2px] sm:p-6"}><section role={page ? undefined : "dialog"} aria-modal={page ? undefined : true} className={page ? "mx-auto max-w-5xl rounded-2xl border bg-[#f5f6f4]" : "mx-auto max-w-5xl rounded-2xl bg-[#f5f6f4] shadow-2xl"}><header className="sticky top-0 z-20 flex items-center justify-between rounded-t-2xl border-b border-neutral-200 bg-white px-5 py-4 sm:px-7"><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#9a7a17]">Sales qualification · property assessment</p><h2 className="mt-1 text-xl font-extrabold text-[#143d1a]">{walkthrough ? "Sales Assessment Details" : "New Sales Assessment"}</h2></div><button type="button" onClick={onClose} disabled={saving} aria-label={page ? (walkthrough ? "Back to Sales Assessments" : "Back to Estimates") : "Close walkthrough"} className="grid size-9 place-items-center rounded-lg border border-neutral-200 text-xl text-neutral-500">×</button></header>
    <div className="space-y-5 p-4 sm:p-7">{error && <Alert text={error} />}{duplicate && <DuplicatePanel walkthrough={duplicate} cancel={() => setDuplicate(null)} view={() => onViewDuplicate?.(duplicate)} />}
      {!walkthrough && <Panel title="Link an Estimate"><div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-[#edf1eb] p-1.5"><ModeButton active={mode === "estimate"} text="Link an Estimate" click={() => setMode("estimate")} /><ModeButton active={mode === "manual"} text="Create Without Estimate" click={() => { setMode("manual"); setEstimateId(""); setClientId(""); setPropertyId(""); }} /></div>{mode === "estimate" ? <div className="space-y-2"><input type="search" value={estimateSearch} onChange={(e) => setEstimateSearch(e.target.value)} placeholder="Search estimate, customer, property, or service" className={inputClass} /><select value={estimateId} onChange={(e) => chooseEstimate(e.target.value)} className={inputClass} disabled={loading}><option value="">Select an active estimate</option>{filteredEstimates.map((item) => <option key={item.id} value={item.id}>{item.estimate_number} — {customerName(item)} — {item.property?.address||"Deleted Property"} — {item.division} — {item.service_name ?? "Service"} — {currency(item.result.finalPrice)}</option>)}</select></div> : <div className="grid gap-4 sm:grid-cols-2"><Select label="Client" value={clientId} set={chooseClient} options={clients.map((item) => ({ value: item.id, label: displayClient(item) }))} placeholder="Select client" /><Select label="Property" value={propertyId} set={setPropertyId} options={clientProperties.map((item) => ({ value: item.id, label: item.address }))} placeholder={clientId ? "Select property" : "Select a client first"} disabled={!clientId} /></div>}</Panel>}
      {(selectedClient || selectedProperty) && <Panel title="Linked Information"><div className="grid gap-4 text-sm sm:grid-cols-3"><Info label="Client" value={selectedClient ? displayClient(selectedClient) : "—"} /><Info label="Company" value={selectedClient?.company_name??"—"} /><Info label="Phone" value={selectedEstimate?.customer_phone??selectedClient?.phone??"—"}/><Info label="Email" value={selectedEstimate?.customer_email??selectedClient?.email??"—"}/><Info label="Property" value={selectedProperty?fullAddress(selectedProperty):"—"} /><Info label="Division" value={division} />{selectedEstimate && <><Info label="Estimate" value={selectedEstimate.estimate_number} /><Info label="Service" value={selectedEstimate.service_name ?? "—"} /><Info label="Price" value={currency(selectedEstimate.result.finalPrice)} /></>}</div></Panel>}
      {walkthrough&&/post[- ]construction/i.test(measurements.serviceType)&&<Panel title="Current Stage"><div className="grid gap-4 sm:grid-cols-2"><Info label="Stage" value={walkthrough.sales_stage??salesStageForAssessment(walkthrough)}/><Info label="Next Required Action" value={nextAssessmentAction(walkthrough.sales_stage??salesStageForAssessment(walkthrough))}/></div></Panel>}
      {selectedEstimate&&<CustomerRequestContext estimate={selectedEstimate}/>}
      {walkthrough&&clientId&&<SalesContactAttempts clientId={clientId} propertyId={propertyId||null} estimateId={estimateId||null}/>}
      <Panel title="Walkthrough Method">
        <WalkthroughMethod value={measurements} set={setMeasurements}/>
      </Panel>
      <Panel title="Schedule Walkthrough">
        <Qualification value={measurements} set={setMeasurements} customerNotes={customerNotes} setCustomerNotes={setCustomerNotes} division={division}/>
        <div className="mt-5 border-t border-neutral-200 pt-5">
          <h4 className="font-extrabold text-[#143d1a]">Walkthrough Schedule</h4>
          <div className="mt-4 grid gap-4 sm:grid-cols-3"><Text label="Date" type="date" value={date} set={setDate} required /><Text label="Time" type="time" value={time} set={setTime} required /><Select label="Assigned Field Representative" value={assignedEmployeeId} set={id => { setAssignedEmployeeId(id); setAssignedTo(eligibleAssignees.find(item => item.employee_id === id)?.display_name ?? ""); }} options={eligibleAssignees.map(item => ({value:item.employee_id,label:item.display_name}))} placeholder="Select an active Master Admin, Manager, or Crew Lead" />{assignedEmployeeId && !eligibleAssignees.some(item => item.employee_id === assignedEmployeeId) && <p className="text-sm text-amber-700">The historical assignee is no longer eligible. Select an active Master Admin, Manager, or Crew Lead to reassign this walkthrough.</p>}</div>
          <div className="mt-4 rounded-lg bg-[#f5f7f4] px-3 py-2 text-xs font-bold text-[#143d1a]">Workflow: {status === "Completed" || status === "Proposal Ready" ? "COMPLETED — PRICING REVIEW" : date&&time?"SCHEDULED":"QUALIFICATION"}</div>
          <label className="mt-4 block"><Label text="Internal Assessment Notes" /><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={inputClass} /></label>
        </div>
        <div className="mt-5 border-t border-neutral-200 pt-5">
          <Assessment division={division} value={measurements} set={setMeasurements} />
        </div>
      </Panel>
      {selectedEstimate&&<Panel title="Inherited Estimate Pricing"><div className="grid gap-4 text-sm sm:grid-cols-3"><Info label="Base Service Price" value={currency(selectedEstimate.result.basePrice)}/><Info label="Subtotal" value={currency(selectedEstimate.result.oneTimePrice)}/><Info label="Frequency" value={selectedEstimate.frequency}/><Info label="Recurring Discount" value={`${selectedEstimate.result.recurringDiscountPercent}% · -${currency(selectedEstimate.result.recurringDiscount)}`}/><Info label="Manual Discount" value={`-${currency(selectedEstimate.result.manualDiscount)}`}/>{selectedEstimate.result.taxes>0&&<Info label="Taxes" value={currency(selectedEstimate.result.taxes)}/>}<Info label="Final Per Visit" value={currency(selectedEstimate.result.finalPrice)}/><Info label="Estimated Monthly" value={selectedEstimate.result.monthlyPrice===null?"Not applicable":currency(selectedEstimate.result.monthlyPrice)}/></div><p className="mt-3 text-xs text-neutral-500">Saved Estimate pricing is carried forward for reference and is not recalculated by the Walkthrough.</p></Panel>}
      {walkthrough&&measurements.assessmentMethod==="Customer Photo Submission"&&<PhotoSubmissionAccessCard walkthroughId={walkthrough.id} phone={selectedEstimate?.customer_phone??selectedClient?.phone??walkthrough.phone??null} email={selectedEstimate?.customer_email??selectedClient?.email??walkthrough.email??null} status={measurements.photoSubmissionStatus} submittedAt={measurements.photoSubmittedAt}/>}
      {walkthrough&&measurements.customerPhotoAssessment&&<CustomerPhotoSubmissionReview submission={measurements.customerPhotoAssessment} busy={saving} review={reviewCustomerSubmission}/>}
      <Panel title="Service"><div className="grid gap-4 sm:grid-cols-2"><Select label="Service Type" value={services.find(item=>item.service_name===measurements.serviceType)?.id??""} set={chooseService} options={services.filter(item=>item.division===division||item.division==="Both").map(item=>({value:item.id,label:item.service_name}))} placeholder={measurements.serviceType||"Select service"}/><div><Label text="Service Description"/><div className="min-h-24 whitespace-pre-line rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-3 text-sm text-neutral-700">{measurements.serviceDescription||"No service description available."}</div></div></div></Panel>
      {walkthrough && /post[- ]construction/i.test(measurements.serviceType) && (
  <Panel title="Post-Construction Field Walkthrough">
    <PostConstructionFieldWalkthrough
      measurements={measurements}
      onChange={setMeasurements}
    />
  </Panel>
)}
      <PricingMeasurements division={division} value={measurements} set={setMeasurements} />
      <Panel title="Catalog Add-Ons"><CatalogAddonPicker addons={availableAddons} selected={(measurements.catalogAddons??[]).map(item=>item.name)} setSelected={names=>setMeasurements(current=>({...current,catalogAddons:(current.catalogAddons??[]).filter(item=>names.includes(item.name))}))} snapshots={measurements.catalogAddons} setSnapshots={catalogAddons=>setMeasurements(current=>({...current,catalogAddons}))}/></Panel>
      {walkthrough && <ListEditor title="Scope" presets={scopeOptions} items={scope.map((item) => ({ id: item.id, text: item.label }))} custom={customScope} setCustom={setCustomScope} add={addScope} remove={(id) => setScope(scope.filter((item) => item.id !== id))} />}
      {walkthrough && <ListEditor title="Recommendations" presets={recommendationOptions} items={recommendations} custom={customRecommendation} setCustom={setCustomRecommendation} add={addRecommendation} remove={(id) => setRecommendations(recommendations.filter((item) => item.id !== id))} />}
      {walkthrough && <PhotoUploader recordType="walkthroughs" recordId={walkthrough.id} categories={photoCategories} title="Assessment Photos" readonly={!canWritePhotos} canDelete={canWritePhotos} />}
      {walkthrough&&/post[- ]construction/i.test(measurements.serviceType)&&<AssessmentHistory walkthroughId={walkthrough.id}/>}
      <footer className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">{walkthrough && canPermanentlyDelete && <button type="button" onClick={() => void removePermanently()} disabled={saving || loading} className="rounded-lg border border-red-700 bg-red-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Delete Permanently</button>}{walkthrough && !walkthrough.archived_at && walkthrough.status !== "Archived" && canArchive && <button type="button" onClick={() => void archive()} disabled={saving || loading} className="rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-bold text-red-700 disabled:opacity-50">Archive Assessment</button>}<button type="button" onClick={onClose} disabled={saving} className={secondaryClass}>Cancel</button><button type="button" onClick={() => void save()} disabled={saving || loading} className={secondaryClass}>{saving ? "Saving…" : walkthrough ? "Save Assessment" : "Create Walkthrough"}</button>{walkthrough && (status === "New" || status === "Scheduled") && onSiteMethod && <button type="button" onClick={() => void save("Completed")} disabled={saving || loading} className="rounded-lg bg-[#143d1a] px-5 py-3 text-sm font-bold text-white disabled:opacity-60">Complete Assessment & Review Pricing</button>}</footer>
    </div></section></div>;
}

function Qualification({value,set,customerNotes,setCustomerNotes,division}:{value:WalkthroughMeasurements;set:(value:WalkthroughMeasurements)=>void;customerNotes:string;setCustomerNotes:(value:string)=>void;division:"Residential"|"Commercial"}){const update=<K extends keyof WalkthroughMeasurements>(key:K,item:WalkthroughMeasurements[K])=>set({...value,[key]:item});return <><p className="mb-4 text-sm text-neutral-500">Estimate and property-owned fields are synchronized back to those records when saved.</p><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><Text label="Desired Start / Service Date" type="date" value={value.desiredServiceDate??""} set={item=>update("desiredServiceDate",item||null)}/><Select label="Current Cleaner / Vendor" value={value.currentCleaningSituation??""} set={item=>update("currentCleaningSituation",item)} options={["Yes","No"].map(item=>({value:item,label:item}))} placeholder="Select Yes or No" required/><Text label="Major Concerns / Problem Areas" value={value.majorServiceConcerns??""} set={item=>update("majorServiceConcerns",item)}/><Text label={`${division} / Property Context`} value={value.propertyContext??""} set={item=>update("propertyContext",item)}/>{division==="Residential"&&<Select label="Pets" value={value.pets} set={item=>update("pets",item)} options={["Yes","No"].map(item=>({value:item,label:item}))} placeholder="Select Yes or No"/>}<Text label="Access Considerations" value={value.accessRestrictions} set={item=>update("accessRestrictions",item)}/><Text label="Customer Notes" value={customerNotes} set={setCustomerNotes}/></div><label className="mt-4 block"><Label text="Sales / Internal Notes"/><textarea rows={3} value={value.salesNotes??""} onChange={event=>update("salesNotes",event.target.value)} className={inputClass}/></label></>}

function WalkthroughMethod({value,set}:{value:WalkthroughMeasurements;set:(value:WalkthroughMeasurements)=>void}){return <><p className="mb-3 mt-2 text-sm text-neutral-600">Select how this property will be evaluated for pricing and proposal generation.</p><div className="grid gap-4 sm:grid-cols-2">{[{value:"On-Site Walkthrough",title:"On-Site Walkthrough",description:"Schedule an on-site visit to inspect the property, record measurements, and verify service scope with the customer."},{value:"Customer Photo Submission",title:"Customer Photo Submission",description:"Send a secure digital submission link allowing the customer to upload photos and notes of their service areas."}].map(option=>{const selected=option.value==="On-Site Walkthrough"?(value.assessmentMethod==="On-Site Walkthrough"||value.assessmentMethod==="In-Person Walkthrough"):value.assessmentMethod===option.value;return <button key={option.value} type="button" onClick={()=>set({...value,assessmentMethod:option.value as WalkthroughMeasurements["assessmentMethod"]})} className={`rounded-xl border p-4 text-left transition ${selected?"border-2 border-[#143d1a] bg-[#edf4ec]/60 shadow-sm":"border-neutral-200 bg-white hover:border-[#143d1a]/30 hover:bg-[#f8faf7]"}`}><div className="flex items-center justify-between"><span className="font-extrabold text-[#143d1a]">{option.title}</span><span className={`flex size-4 items-center justify-center rounded-full border ${selected?"border-[#143d1a] bg-[#143d1a]":"border-neutral-300 bg-white"}`}>{selected&&<span className="size-1.5 rounded-full bg-white"/>}</span></div><p className="mt-2 text-xs leading-5 text-neutral-600">{option.description}</p></button>})}</div></>}

function Assessment({ division, value, set }: { division: "Residential" | "Commercial"; value: WalkthroughMeasurements; set: (value: WalkthroughMeasurements) => void }) { const update = <K extends keyof WalkthroughMeasurements>(key: K, item: WalkthroughMeasurements[K]) => set({ ...value, [key]: item }); return <><h4 className="font-extrabold text-[#143d1a]">Property Assessment</h4><div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><Select label="Overall Condition" value={value.overallCondition} set={(v) => update("overallCondition", v as WalkthroughMeasurements["overallCondition"])} options={["Light", "Average", "Heavy", "Extreme"].map((item) => ({ value: item, label: item }))} placeholder="Select condition" /><NumberInput label="Square Footage Verification" value={value.squareFeet} set={(v) => update("squareFeet", v)} /><NumberInput label="Floors" value={value.floors} set={(v) => update("floors", v)} />{division === "Residential" ? <><NumberInput label="Bedrooms" value={value.bedrooms} set={(v) => update("bedrooms", v)} /><NumberInput label="Bathrooms" value={value.bathrooms} set={(v) => update("bathrooms", v)} />{/post[- ]construction/i.test(value.serviceType) && <NumberInput label="Kitchens" value={value.kitchenAreas} set={(v) => update("kitchenAreas", v)} />}</> : <><NumberInput label="Restrooms" value={value.restrooms} set={(v) => update("restrooms", v)} /><NumberInput label="Kitchen / Breakroom Areas" value={value.kitchenAreas} set={(v) => update("kitchenAreas", v)} /><Text label="Specialty Areas" value={value.specialtyAreas} set={(v) => update("specialtyAreas", v)} /></>}</div></>; }
function PricingMeasurements({division,value,set}:{division:"Residential"|"Commercial";value:WalkthroughMeasurements;set:(value:WalkthroughMeasurements)=>void}){const update=<K extends keyof WalkthroughMeasurements>(key:K,item:WalkthroughMeasurements[K])=>set({...value,[key]:item});return <Panel title="Confirmed Pricing Details"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><Select label="Frequency" value={value.frequency??""} set={v=>update("frequency",v as WalkthroughMeasurements["frequency"])} options={["One-Time","Daily","Weekly","Biweekly","Twice Monthly","Monthly"].map(item=>({value:item,label:serviceFrequencyLabel(item)}))} placeholder="Select frequency"/>{division==="Residential"?<Select label="Occupied / Vacant" value={value.occupied===null||value.occupied===undefined?"":value.occupied?"Occupied":"Vacant"} set={v=>update("occupied",v==="Occupied")} options={["Occupied","Vacant"].map(item=>({value:item,label:item}))} placeholder="Select occupancy"/>:<><NumberInput label="Stations / Booths" value={value.stations??null} set={v=>update("stations",v)}/><NumberInput label="Units" value={value.units??null} set={v=>update("units",v)}/></>}</div><p className="mt-3 text-xs text-neutral-500">These confirmed values take precedence over preliminary Estimate inputs during pricing review.</p></Panel>}
function ListEditor({ title, presets, items, custom, setCustom, add, remove }: { title: string; presets: string[]; items: { id: string; text: string }[]; custom: string; setCustom: (value: string) => void; add: (value: string) => void; remove: (id: string) => void }) { return <Panel title={title}><div className="flex flex-wrap gap-2">{presets.map((item) => <button key={item} type="button" onClick={() => add(item)} className="rounded-full border border-[#143d1a]/15 bg-white px-3 py-1.5 text-xs font-bold text-[#143d1a] hover:bg-[#edf4ec]">+ {item}</button>)}</div><div className="mt-4 flex gap-2"><input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={`Add custom ${title.toLocaleLowerCase()} item`} className={inputClass} /><button type="button" onClick={() => add(custom)} className={secondaryClass}>Add</button></div><ul className="mt-4 grid gap-2 sm:grid-cols-2">{items.map((item) => <li key={item.id} className="flex items-center justify-between rounded-lg bg-[#f3f6f2] px-3 py-2 text-sm text-neutral-700"><span>{item.text}</span><button type="button" onClick={() => remove(item.id)} aria-label={`Remove ${item.text}`} className="text-lg text-neutral-400">×</button></li>)}</ul></Panel>; }
function DuplicatePanel({ walkthrough, cancel, view }: { walkthrough: WalkthroughWithRelations; cancel: () => void; view: () => void }) { return <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="font-extrabold text-amber-800">A walkthrough is already linked to this estimate.</p><p className="mt-1 text-sm text-amber-700">{walkthrough.walkthrough_date ? `Scheduled for ${walkthrough.walkthrough_date}.` : "Open the existing walkthrough to continue."}</p><div className="mt-3 flex gap-2"><button type="button" onClick={cancel} className={secondaryClass}>Cancel</button><button type="button" onClick={view} className="rounded-lg bg-[#143d1a] px-4 py-2 text-sm font-bold text-white">View Walkthrough</button></div></div>; }
function Panel({ title, children }: { title: string; children: React.ReactNode }) { return <section className="rounded-2xl border border-[#143d1a]/10 bg-white p-5 shadow-[0_8px_25px_rgba(20,61,26,.04)] sm:p-6"><h3 className="text-base font-extrabold text-[#143d1a]">{title}</h3><div className="mt-4">{children}</div></section>; }
function ModeButton({ active, text, click }: { active: boolean; text: string; click: () => void }) { return <button type="button" onClick={click} className={`rounded-lg px-3 py-2.5 text-sm font-bold ${active ? "bg-white text-[#143d1a] shadow-sm" : "text-neutral-500"}`}>{text}</button>; }
function Text({ label, value, set, type = "text", required }: { label: string; value: string; set: (value: string) => void; type?: string; required?: boolean }) { return <label><Label text={label} required={required} /><input type={type} value={value} onChange={(e) => set(e.target.value)} className={inputClass} /></label>; }
function NumberInput({ label, value, set }: { label: string; value: number | null; set: (value: number | null) => void }) { return <label><Label text={label} /><input type="number" min="0" value={value ?? ""} onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))} className={inputClass} /></label>; }
function Select({ label, value, set, options, placeholder, disabled, required }: { label: string; value: string; set: (value: string) => void; options: { value: string; label: string }[]; placeholder: string; disabled?: boolean; required?: boolean }) { return <label><Label text={label} required={required}/><select value={value} onChange={(e) => set(e.target.value)} className={inputClass} disabled={disabled} required={required}><option value="">{placeholder}</option>{options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>; }
function Label({ text, required }: { text: string; required?: boolean }) { return <span className="mb-2 block text-xs font-bold text-neutral-700">{text}{required && <span className="ml-1 text-[#9a7a17]">*</span>}</span>; }
function Info({ label, value }: { label: string; value: string }) { return <div><p className="text-[10px] font-extrabold uppercase tracking-[.1em] text-neutral-400">{label}</p><p className="mt-1 font-semibold text-neutral-700">{value}</p></div>; }
function Alert({ text }: { text: string }) { return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{text}</div>; }
export function displayClient(client: Client | null): string { if (!client) return "Deleted Client"; const name = [client.first_name, client.last_name].filter(Boolean).join(" "); return client.client_type !== "Residential" ? client.company_name || name || "Unnamed client" : name || client.company_name || "Unnamed client"; }
function customerName(estimate: AvailableEstimate): string { return [estimate.customer_first_name, estimate.customer_last_name].filter(Boolean).join(" ") || estimate.client?.company_name || displayClient(estimate.client); }
function mergeById<T extends { id: string }>(primary: T[], extra: T[]): T[] { return [...new Map([...primary, ...extra].map((item) => [item.id, item])).values()]; }
function clean(value: string): string | null { return value.trim() || null; }
function nextAssessmentAction(stage:string):string{return ({New:"Begin qualification",Qualification:"Confirm contact and assessment method",Contacting:"Complete the next contact attempt","Assessment Method Required":"Select on-site walkthrough or secure customer photos","Walkthrough Scheduled":"Perform the scheduled walkthrough","Awaiting Customer Photos":"Receive the token-scoped customer photos","Assessment In Progress":"Complete the structured scope","Pricing Review":"Review and approve calculator pricing","Proposal Ready":"Create the Proposal","Proposal Created":"Continue the existing Proposal workflow","Closed / Not Proceeding":"No action required"} as Record<string,string>)[stage]??"Review the Assessment";}
function currency(value: number): string { return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value); }
function message(error: unknown, fallback: string): string { return error instanceof Error && error.message ? error.message : fallback; }
const inputClass = "w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-800 outline-none transition focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/15 disabled:bg-neutral-100";
const secondaryClass = "rounded-lg border border-neutral-200 bg-white px-4 py-2.5 text-sm font-bold text-neutral-600 hover:bg-neutral-50 disabled:opacity-50";

function CustomerPhotoSubmissionReview({submission,busy,review}:{submission:CustomerPhotoAssessmentSubmission;busy:boolean;review:(action:"approve"|"more"|"onsite")=>Promise<void>}){return <Panel title="Customer Photo Assessment"><div className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-3"><Info label="Submission Method" value="Customer Photo Assessment"/><Info label="Review Status" value={submission.reviewStatus}/><Info label="Customer Certified" value={new Date(submission.certifiedAt).toLocaleString()}/><Info label="Property Type" value={submission.propertyType||"—"}/><Info label="Areas in Scope" value={submission.areasInScope.join(", ")||"—"}/><Info label="Areas Excluded" value={submission.areasExcluded||"None stated"}/><Info label="Condition Concerns" value={submission.conditionConcerns.join(", ")||"None stated"}/><Info label="Access" value={[submission.stairs,submission.elevator,submission.parkingAccess,submission.gateAccessInstructions].filter(Boolean).join(" · ")||"None stated"}/><Info label="Special Items" value={submission.specialItems.join(", ")||"None selected"}/></div>{submission.problemAreas&&<p className="mt-4 rounded-lg bg-[#f5f7f4] p-3 text-sm"><strong>Problem areas:</strong> {submission.problemAreas}</p>}{submission.reviewNote&&<p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm"><strong>Review note:</strong> {submission.reviewNote}</p>}{(submission.reviewStatus==="Pending Review"||submission.reviewStatus==="More Information Requested")&&<div className="mt-5 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>void review("approve")} className="rounded-lg bg-[#143d1a] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Approve for Pricing</button><button type="button" disabled={busy} onClick={()=>void review("more")} className={secondaryClass}>Request More Information</button><button type="button" disabled={busy} onClick={()=>void review("onsite")} className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900 disabled:opacity-50">Require On-Site Assessment</button></div>}</Panel>}

function CustomerRequestContext({estimate}:{estimate:AvailableEstimate}){const submission=estimate.result.submission;return <Panel title="Customer Contact Context"><div className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4"><Info label="Preferred Service Date" value={submission?.preferredServiceDate??"—"}/><Info label="Preferred Contact" value={submission?.preferredContactMethod??"—"}/><Info label="Best Time to Contact" value={submission?.preferredContactTime??"—"}/><Info label="Special Requests" value={estimate.notes??"—"}/></div><p className="mt-3 text-xs text-neutral-500">Preferred Service Date is customer context only. Select the actual Walkthrough date and time above.</p></Panel>}

function initialMeasurements(walkthrough:WalkthroughWithRelations|undefined,estimate:AvailableEstimate|undefined):WalkthroughMeasurements{const source=estimate??walkthrough?.estimate,input=source?.result.calculatorInput,submission=source?.result.submission,property=estimate?.property??walkthrough?.property;const postInput=input&&"calculatorType" in input&&input.calculatorType==="Post-Construction"?input:null;const residentialInput=input?.division==="Residential"&&!("calculatorType" in input)?input:null;const commercialInput=input?.division==="Commercial"&&!("calculatorType" in input)?input:null;const postConstructionAssessment=postInput?{projectType:"" as const,propertyUse:source?.division==="Commercial"?"Commercial" as const:"Residential" as const,projectPhase:"" as const,expectedConstructionCompletionDate:null,desiredReadinessDate:submission?.preferredServiceDate??null,occupancyStatus:"" as const,dustLevel:postInput.dustSeverity,debrisCondition:postInput.debrisSeverity==="Average"?"Moderate" as const:postInput.debrisSeverity==="Extreme"?"Heavy" as const:postInput.debrisSeverity,utilities:{water:false,electricity:false,restroom:false},decisionMakerStatus:"" as const,contactStatus:"Not Contacted" as const,nextFollowUpAt:null,roomsAreas:[],detailedScope:source?.result.scope??[],surfaceMaterials:[],residues:[],lightDebrisInScope:false,exclusions:["Heavy debris removal","Hazardous materials","Mold or asbestos remediation","Repairs or trade work"],applianceInteriors:postInput.applianceInteriorCount>0,interiorCabinets:postInput.cabinetOrDrawerCount>0,workingHourRestrictions:"",readinessBlockers:"",siteSafetyConcerns:"",customerPriorities:source?.notes??"",internalObservations:"",recommendedExclusions:[],proposalNotes:""}:undefined;const inherited:WalkthroughMeasurements={...EMPTY_MEASUREMENTS,serviceType:source?.service_name||source?.result.serviceName||"",serviceDescription:source?.result.serviceDescription||"",catalogAddons:source?.result.catalogAddons??[],requestSource:submission?.source==="Customer Self-Service"?"Public Estimate":null,requestedAt:submission?.submittedAt??null,preferredContactMethod:submission?.preferredContactMethod==="Call"?"Phone":submission?.preferredContactMethod??null,desiredServiceDate:submission?.preferredServiceDate??null,estimateNumber:source?.estimate_number??null,overallCondition:input?.condition??"",squareFeet:postInput?.squareFeet??property?.square_feet??input?.squareFeet??null,bedrooms:postInput?.rooms??property?.bedrooms??residentialInput?.bedrooms??null,bathrooms:postInput?.bathrooms??property?.bathrooms??residentialInput?.bathrooms??null,floors:postInput?.floors??property?.floors??commercialInput?.floors??1,restrooms:commercialInput?.restrooms??null,kitchenAreas:postInput?.kitchens??commercialInput?.kitchens??null,specialtyAreas:commercialInput?[commercialInput.stations?`${commercialInput.stations} stations`:"",commercialInput.units?`${commercialInput.units} units`:""].filter(Boolean).join(" · "):"",pets:residentialInput?(residentialInput.pets?"Yes":"No"):"",accessRestrictions:property?.access_instructions??"",parkingLoading:"",waterAccess:"",powerAccess:"",securityAlarm:"",heavySoilBuildup:false,damageObserved:"",hazardsObserved:"",...(postConstructionAssessment?{postConstructionAssessment}:{})};return{...inherited,...walkthrough?.measurements}}

function fullAddress(property:Property){return[property.address,property.address_line_2,property.city,property.state,property.zip].filter(Boolean).join(", ")}
function withCatalogServiceDescription(measurements:WalkthroughMeasurements,catalog:ServiceCatalogBundle|null,estimate:AvailableEstimate|WalkthroughWithRelations["estimate"]|undefined){if(measurements.serviceDescription.trim()||!catalog||!estimate)return measurements;const service=findCatalogService(catalog.services,estimate.division,estimate.service_name||estimate.result.serviceName);return{...measurements,serviceDescription:service?.description?.trim()??""}}







