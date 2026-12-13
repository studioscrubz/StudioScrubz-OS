"use client";

import type {
  EligibleJobTech,
  JobAssignmentKind,
  JobWithRelations,
} from "@/types/job";

import Link from "next/link";
import { lululemonWorkOrder } from "@/lib/contractors/ljStorefront";
import { LjWorkOrderFields } from "@/components/jobs/LjWorkOrderFields";
import { isLjContractor } from "@/lib/email/ljDeliveryPolicy";
import type { LjWorkOrder } from "@/lib/jobs/ljWorkOrder";
import { useEffect, useMemo, useState } from "react";
import { CatalogAddonPicker } from "@/components/serviceCatalog/CatalogAddonPicker";
import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";
import { getClients } from "@/lib/services/clients";
import { getProperties } from "@/lib/services/properties";
import {
  getServiceCatalog,
  getAvailableServiceAddons,
} from "@/lib/services/serviceCatalog";
import { getActiveCrews } from "@/lib/services/crews";
import {
  createDirectJob,
  getEligibleJobTechs,
} from "@/lib/services/jobs";
import {
  calculateAddons,
  calculateDirectJobServicePrice,
} from "@/lib/pricing/pricingEngine";
import { formatTime12Hour } from "@/lib/formatTime";
import { useAuth } from "@/components/auth/AuthProvider";
import { isMasterAdmin } from "@/lib/auth/permissions";
import type { Client } from "@/types/client";
import type { PropertyWithClient } from "@/types/property";
import type { CrewWithRelations } from "@/types/crew";
import type {
  CatalogAddonSnapshot,
  ServiceCatalogBundle,
} from "@/types/serviceCatalog";

export function DirectJobModal({
  close,
  created,
}: {
  close: () => void;
  created: (job: JobWithRelations) => Promise<void>;
}) {
  const { profile } = useAuth();
  const canOverridePrice = isMasterAdmin(profile);

  const [clients, setClients] = useState<Client[]>([]);
  const [properties, setProperties] = useState<PropertyWithClient[]>([]);
  const [catalog, setCatalog] = useState<ServiceCatalogBundle | null>(null);
  const [crews, setCrews] = useState<CrewWithRelations[]>([]);
  const [techs, setTechs] = useState<EligibleJobTech[]>([]);

  const [clientSearch, setClientSearch] = useState("");
  const [clientId, setClientId] = useState("");
  const [propertyId, setPropertyId] = useState("");

  const [serviceId, setServiceId] = useState("");
  const [addonNames, setAddonNames] = useState<string[]>([]);
  const [addonSelections, setAddonSelections] =
    useState<CatalogAddonSnapshot[]>([]);

  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState(0);
  const [laborHours, setLaborHours] = useState(0);

  const [assignmentKind, setAssignmentKind] =
    useState<JobAssignmentKind>("unassigned");
  const [employeeId, setEmployeeId] = useState("");
  const [crewId, setCrewId] = useState("");

  const [access, setAccess] = useState("");
  const [notes, setNotes] = useState("");
  const [reviewedOrder, setReviewedOrder] = useState<LjWorkOrder | null>(null);
  const client = clients.find((row) => row.id === clientId);
  const requiresWorkOrder = Boolean(client && isLjContractor(clientName(client), client.email));
  const [otherCleaningScope, setOtherCleaningScope] = useState("");

  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [overridePrice, setOverridePrice] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refreshOptions() {
    const [c, p, s, r, t] = await Promise.all([
      getClients(),
      getProperties(),
      getServiceCatalog(),
      getActiveCrews(),
      getEligibleJobTechs(),
    ]);

    setClients(c.filter((row) => !row.archived_at));
    setProperties(p.filter((row) => !row.archived_at));
    setCatalog(s);
    setCrews(r);
    setTechs(t);
  }

  useOperationalRealtime(
    [
      "clients",
      "properties",
      "crews",
      "employees",
      "services",
      "service_addons",
      "service_addon_links",
      "service_price_tiers",
      "recurring_pricing_rules",
    ],
    refreshOptions,
  );

  useEffect(() => {
    let active = true;

    void Promise.all([
      getClients(),
      getProperties(),
      getServiceCatalog(),
      getActiveCrews(),
      getEligibleJobTechs(),
    ])
      .then(([c, p, s, r, t]) => {
        if (!active) return;

        setClients(c.filter((row) => !row.archived_at));
        setProperties(p.filter((row) => !row.archived_at));
        setCatalog(s);
        setCrews(r);
        setTechs(t);
      })
      .catch((cause) => {
        if (active) {
          setError(message(cause, "Job form data could not be loaded."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const matchedClients = useMemo(() => {
    const term = clientSearch.trim().toLowerCase();

    return clients
      .filter(
        (row) =>
          !term ||
          [clientName(row), row.company_name, row.phone, row.email]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(term),
      )
      .slice(0, 100);
  }, [clientSearch, clients]);

  const clientProperties = useMemo(
    () => properties.filter((row) => row.client_id === clientId),
    [clientId, properties],
  );

  const property =
    clientProperties.find((row) => row.id === propertyId) ?? null;

  const services = useMemo(
    () =>
      catalog?.services.filter(
        (row) =>
          !property ||
          row.division === "Both" ||
          row.division === property.property_type,
      ) ?? [],
    [catalog, property],
  );

  const service = services.find((row) => row.id === serviceId) ?? null;
  const matchedWorkOrder = requiresWorkOrder && service ? lululemonWorkOrder(property, service.service_name, date) : null;
  const isOtherCleaning = service?.service_code === "COM-OTHER" || service?.service_name === "Other Cleaning";

  const addons = useMemo(
    () =>
      service && catalog
        ? getAvailableServiceAddons(
            catalog,
            service.id,
            property?.property_type,
          )
        : [],
    [catalog, property?.property_type, service],
  );

  const selectedAddonIds = addonNames
    .map((name) => addons.find((row) => row.addon_name === name)?.id)
    .filter((id): id is string => Boolean(id));

  /*
   * The selected service is the authoritative source for the direct Job
   * amount. Flat Rate / Per Visit services use their configured catalog
   * price. Size Tier services resolve against the property's square footage.
   * Custom services continue to require a Master Admin override.
   */
  const basePrice =
    service && catalog
      ? calculateDirectJobServicePrice(service, property, catalog.tiers)
      : null;

  const needsResidentialTierDetails = Boolean(service && catalog && service.pricing_model === "Size Tier" && catalog.tiers.some(tier => tier.service_id === service.id && tier.is_active && tier.unit_label === "Bedrooms") && (property?.bedrooms == null || property?.bathrooms == null));

  const addonPricing = useMemo(() => {
    try {
      return {
        rows: service
          ? calculateAddons(addonNames, addons, 0, addonSelections)
          : [],
        error: null,
      };
    } catch (cause) {
      return {
        rows: [],
        error: message(cause, "Enter valid Add-On quantities."),
      };
    }
  }, [addonNames, addonSelections, addons, service]);

  const addonTotal = addonPricing.rows.reduce(
    (sum, row) => sum + row.amount,
    0,
  );

  const calculatedAmount =
    basePrice == null
      ? null
      : Math.round((basePrice + addonTotal) * 100) / 100;

  const overrideAmount = Number(overridePrice);

  const jobAmount =
    overrideEnabled &&
    overridePrice.trim() !== "" &&
    Number.isFinite(overrideAmount)
      ? overrideAmount
      : calculatedAmount;

  function selectClient(value: string) {
    setClientId(value);
    setReviewedOrder(null);

    const matches = properties.filter((row) => row.client_id === value);

    setPropertyId(matches.length === 1 ? matches[0].id : "");
    setServiceId("");
    setAddonNames([]);
    setAddonSelections([]);
    setOverrideEnabled(false);
    setOverridePrice("");
  }

  function selectProperty(value: string) {
    setPropertyId(value);
    setReviewedOrder(null);
    setServiceId("");
    setAddonNames([]);
    setAddonSelections([]);
    setOverrideEnabled(false);
    setOverridePrice("");

    const found = properties.find((row) => row.id === value);
    setAccess(found?.access_instructions ?? "");
  }

  function applyWorkOrder(order: LjWorkOrder | null) {
    if (!order) { setReviewedOrder(null); return; }
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
    const site = normalize(order.site);
    const address = normalize(order.address ?? "");
    const matchingSites = clientProperties.filter(candidate => {
      const name = normalize(candidate.property_name ?? "");
      const street = normalize(candidate.address);
      return (site.length > 5 && name === site) || (street.length > 8 && address.startsWith(street));
    });
    const matchedProperty = matchingSites.length === 1 ? matchingSites[0] : null;
    if (matchedProperty && matchedProperty.id !== propertyId) selectProperty(matchedProperty.id);
    const targetProperty = matchedProperty ?? property;
    const requestedService = order.service ?? "";
    const serviceName = /high[ -]?dust/i.test(requestedService) ? "High-Dusting"
      : /retail janitorial/i.test(requestedService) ? "Retail Cleaning" : requestedService;
    const matchingServices = catalog?.services.filter(row =>
      normalize(row.service_name) === normalize(serviceName) &&
      (!targetProperty || row.division === "Both" || row.division === targetProperty.property_type)) ?? [];
    if (matchingServices.length === 1) {
      setServiceId(matchingServices[0].id);
      setAddonNames([]);
      setAddonSelections([]);
    }
    if (order.date) {
      setDate(order.date);
      if (order.startTime) setTime(order.startTime);
      if (order.duration) setDuration(order.duration);
    }
    if (canOverridePrice && order.rate !== undefined && Number.isFinite(order.rate)) {
      setOverrideEnabled(true);
      setOverridePrice(order.rate.toFixed(2));
    }
    setReviewedOrder(order);
  }

  async function submit() {
    if (!clientId) {
      return setError("Select an existing Client.");
    }

    if (!propertyId) {
      return setError("Select a Property / Service Location.");
    }

    if (!serviceId) {
      return setError("Select a Service.");
    }

    if (!property || property.client_id !== clientId) {
      return setError(
        "The selected Property does not belong to the selected Client.",
      );
    }

    if (requiresWorkOrder && !matchedWorkOrder && !reviewedOrder) {
      return setError("Attach and review the LJ work order before creating the job.");
    }

    if (isOtherCleaning && !otherCleaningScope.trim()) {
      return setError("Enter the Service Description / Scope of Work for Other Cleaning.");
    }

    if (addonPricing.error) {
      return setError(addonPricing.error);
    }

    if (
      overrideEnabled &&
      (overridePrice.trim() === "" ||
        !Number.isFinite(overrideAmount) ||
        overrideAmount < 0)
    ) {
      return setError(
        "Override Job Price must be a number greater than or equal to zero.",
      );
    }

    if (calculatedAmount == null && !overrideEnabled) {
      return setError(
        canOverridePrice
          ? "Enter an Override Job Price for this custom-priced Service."
          : "This service needs a matching property bedroom/bathroom tier or configured pricing before a direct Job can be created.",
      );
    }

    if (!Number.isFinite(laborHours) || laborHours <= 0) {
      return setError("Enter planned total person-hours greater than zero before creating this Job.");
    }

    setSaving(true);
    setError(null);

    try {
      const worker_target =
        assignmentKind === "individual"
          ? {
              kind: "individual" as const,
              employeeId,
            }
          : assignmentKind === "crew"
            ? {
                kind: "crew" as const,
                crewId,
              }
            : {
                kind: "unassigned" as const,
              };

      const job = await createDirectJob({
        client_id: clientId,
        property_id: propertyId,
        service_id: serviceId,
        addon_ids: selectedAddonIds,
        addon_quantities: addonSelections
          .filter((item) => item.pricingType === "Per Unit")
          .map((item) => ({
            addonId: item.catalogAddonId,
            quantity: item.quantity ?? 0,
          })),
        scheduled_date: date || null,
        start_time: date && time ? time : null,
        estimated_duration: duration > 0 ? duration : null,
        worker_target,
        labor_hours: Math.max(0, laborHours),
        access_instructions: access.trim() || null,
        internal_notes: [
          requiresWorkOrder && (reviewedOrder
            ? [`LJ work order number: ${reviewedOrder.number}`, reviewedOrder.notes].filter(Boolean).join("\n\n")
            : matchedWorkOrder && `LJ work order number: ${matchedWorkOrder}`),
          notes.trim(),
        ].filter(Boolean).join("\n\n") || null,
        custom_scope_description: isOtherCleaning ? otherCleaningScope.trim() : null,
        price_override: overrideEnabled ? overrideAmount : null,
      });

      await created({
        ...job,
        client: clients.find((row) => row.id === clientId) ?? null,
        property,
      });
    } catch (cause) {
      setError(message(cause, "Job could not be created."));
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-[#07190a]/65 p-4 backdrop-blur-[2px]">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="direct-job-title"
        className="mx-auto my-4 w-full max-w-4xl rounded-2xl bg-white shadow-2xl"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-5">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#9a7a17]">
              Direct workflow
            </p>
            <h2
              id="direct-job-title"
              className="mt-1 text-xl font-extrabold text-[#143d1a]"
            >
              Create Job
            </h2>
          </div>

          <button
            type="button"
            onClick={close}
            aria-label="Close Create Job"
            className="grid size-9 place-items-center rounded-lg border text-xl text-neutral-500"
          >
            X
          </button>
        </header>

        <div className="space-y-6 p-6">
          {loading ? (
            <div className="h-64 animate-pulse rounded-xl bg-neutral-100" />
          ) : (
            <>
              <Section title="Client and Service Location">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Search Clients">
                    <input
                      className={input}
                      value={clientSearch}
                      onChange={(event) =>
                        setClientSearch(event.target.value)
                      }
                      placeholder="Name, company, phone, or email"
                    />
                  </Field>

                  <Field label="Client" required>
                    <select
                      className={input}
                      value={clientId}
                      onChange={(event) =>
                        selectClient(event.target.value)
                      }
                    >
                      <option value="">Select existing Client</option>

                      {matchedClients.map((row) => (
                        <option key={row.id} value={row.id}>
                          {clientName(row)}
                          {row.email ? ` - ${row.email}` : ""}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Property / Service Location" required>
                    <select
                      className={input}
                      disabled={!clientId}
                      value={propertyId}
                      onChange={(event) =>
                        selectProperty(event.target.value)
                      }
                    >
                      <option value="">
                        {clientId && !clientProperties.length
                          ? "No active properties for this Client"
                          : "Select Property"}
                      </option>

                      {clientProperties.map((row) => (
                        <option key={row.id} value={row.id}>
                          {propertyLabel(row)}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <div className="self-end rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">
                    Need another location?{" "}
                    <Link
                      href="/properties"
                      className="font-bold text-[#143d1a] underline"
                    >
                      Add it through Properties
                    </Link>
                    , then reopen Create Job.
                  </div>
                </div>
              </Section>

              {matchedWorkOrder && <Section title="LJ Work Order">
                <p className="text-sm">Work order matched to this location, service, and date.</p>
                <p className="mt-1 font-semibold">{matchedWorkOrder}</p>
              </Section>}
              {requiresWorkOrder && <LjWorkOrderFields
                key={clientId}
                onReview={applyWorkOrder}
                reviewed={Boolean(reviewedOrder)}
              />}

              <Section title="Service and Add-Ons">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Service" required>
                    <select
                      className={input}
                      disabled={!property}
                      value={serviceId}
                      onChange={(event) => {
                        const next = services.find(
                          (row) => row.id === event.target.value,
                        );

                        setServiceId(event.target.value);
                        setReviewedOrder(null);
                        setOtherCleaningScope("");
                        setAddonNames([]);
                        setAddonSelections([]);

                        setOverrideEnabled(false);
                        setOverridePrice("");
                      }}
                    >
                      <option value="">Select active Service</option>

                      {services.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.service_name} - {catalog ? (() => { const price = calculateDirectJobServicePrice(row, property, catalog.tiers); return price === null ? "Price requires property details / quote" : money(price); })() : "Pricing unavailable"}
                        </option>
                      ))}
                    </select>
                  </Field>

                  {service && (
                    <div className="rounded-lg bg-neutral-50 p-3 text-sm">
                      <b className="text-[#143d1a]">
                        {service.service_name}
                      </b>

                      <p className="mt-1 text-neutral-600">
                        {service.description ||
                          "No catalog description."}
                      </p>

                      <p className="mt-1 text-xs text-neutral-500">
                        {service.division} | {service.pricing_model}
                      </p>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <CatalogAddonPicker
                      addons={addons}
                      selected={addonNames}
                      setSelected={setAddonNames}
                      snapshots={addonSelections}
                      setSnapshots={setAddonSelections}
                    />
                  </div>
                </div>
              </Section>

              {needsResidentialTierDetails && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">This service is priced by bedrooms and bathrooms. Add both values to the selected Property before creating the Job.</p>}

              <Section title="Schedule and Worker Assignment">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Service Date">
                    <input
                      type="date"
                      className={input}
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                    />
                  </Field>

                  <Field label="Service Time">
                    <input
                      type="time"
                      className={input}
                      disabled={!date}
                      value={time}
                      onChange={(event) => setTime(event.target.value)}
                    />

                    {time && (
                      <span className="mt-1 block text-xs text-neutral-500">
                        {formatTime12Hour(time)}
                      </span>
                    )}
                  </Field>

                  <Field label="Estimated Duration (hours)">
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      className={input}
                      value={duration || ""}
                      onChange={(event) =>
                        setDuration(Number(event.target.value))
                      }
                    />
                  </Field>

                  <Field label="Worker Target">
                    <select
                      className={input}
                      value={assignmentKind}
                      onChange={(event) => {
                        const kind =
                          event.target.value as JobAssignmentKind;

                        setAssignmentKind(kind);
                        setEmployeeId("");
                        setCrewId("");
                      }}
                    >
                      <option value="unassigned">Unassigned</option>
                      <option value="individual">Individual Tech</option>
                      <option value="crew">Crew</option>
                    </select>
                  </Field>

                  {assignmentKind === "individual" && (
                    <Field label="Individual Tech">
                      <select
                        required
                        className={input}
                        value={employeeId}
                        onChange={(event) =>
                          setEmployeeId(event.target.value)
                        }
                      >
                        <option value="">
                          Select active Tech
                        </option>

                        {techs.map((row) => (
                          <option
                            key={row.employee_id}
                            value={row.employee_id}
                          >
                            {row.display_name} - {row.operational_role}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}

                  {assignmentKind === "crew" && (
                    <Field label="Crew">
                      <select
                        required
                        className={input}
                        value={crewId}
                        onChange={(event) =>
                          setCrewId(event.target.value)
                        }
                      >
                        <option value="">Select active Crew</option>

                        {crews.map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.crew_name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                </div>
              </Section>

              <Section title="Pricing">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Price
                    label="Catalog / Base"
                    value={basePrice}
                  />

                  <Price
                    label="Add-Ons"
                    value={addonTotal}
                  />

                  <Price
                    label="Job Amount"
                    value={jobAmount}
                    strong
                  />
                </div>

                {service && calculatedAmount !== null && (
                  <p className="mt-3 text-xs text-neutral-500">
                    Job Amount automatically follows the selected
                    Service and Add-Ons.
                  </p>
                )}

                {canOverridePrice && (
                  <div className="mt-4 rounded-xl border border-[#d4af37]/50 bg-[#fffdf4] p-4">
                    <label className="flex items-center gap-2 text-sm font-bold text-[#143d1a]">
                      <input
                        type="checkbox"
                        checked={overrideEnabled}
                        onChange={(event) => {
                          setOverrideEnabled(event.target.checked);

                          if (!event.target.checked) {
                            setOverridePrice("");
                          }
                        }}
                      />

                      Override Job Amount
                    </label>

                    {overrideEnabled && (
                      <Field label="Final Job Amount">
                        <div className="relative max-w-xs">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500">
                            $
                          </span>

                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            className={`${input} pl-7`}
                            value={overridePrice}
                            onChange={(event) =>
                              setOverridePrice(event.target.value)
                            }
                            placeholder={
                              calculatedAmount !== null
                                ? calculatedAmount.toFixed(2)
                                : "0.00"
                            }
                          />
                        </div>
                      </Field>
                    )}

                    <p className="mt-2 text-xs text-neutral-600">
                      The override replaces the automatically
                      calculated Job Amount for this Job only. It does
                      not change Service Catalog or Add-On pricing.
                    </p>
                  </div>
                )}

                <Field label="Planned Total Person-Hours" required>
                  <input
                    type="number"
                    min="0.25"
                    step="0.25"
                    className={`${input} mt-2 max-w-xs`}
                    value={laborHours || ""}
                    onChange={(event) =>
                      setLaborHours(Number(event.target.value))
                    }
                  />
                </Field>

                <p className="mt-2 text-xs text-neutral-500">
                  Total person-hours are required operational planning data (e.g., two cleaners × four hours = eight person-hours). The
                  selected Service and Add-Ons automatically determine
                  the Job Amount unless a Master Admin override is
                  used.
                </p>
              </Section>

              {isOtherCleaning && (
                <Section title="Custom Service Scope">
                  <Field label="Service Description / Scope of Work" required>
                    <textarea
                      required
                      className={`${input} min-h-36 py-3`}
                      value={otherCleaningScope}
                      onChange={(event) => setOtherCleaningScope(event.target.value)}
                      placeholder="Describe the exact areas and cleaning tasks included in this job, along with any exclusions or special requirements."
                    />
                    <span className="mt-1 block text-xs text-neutral-500">Saved to this Job’s operational scope and visible to assigned technicians. Does not change pricing.</span>
                  </Field>
                </Section>
              )}

              <Section title="Instructions and Notes">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Access / Client Service Instructions">
                    <textarea
                      className={`${input} h-28 py-3`}
                      value={access}
                      onChange={(event) =>
                        setAccess(event.target.value)
                      }
                    />
                  </Field>

                  <Field label="Internal Notes">
                    <textarea
                      className={`${input} h-28 py-3`}
                      value={notes}
                      onChange={(event) =>
                        setNotes(event.target.value)
                      }
                    />

                    <span className="mt-1 block text-xs text-neutral-500">
                      Internal notes are not presented as client
                      instructions.
                    </span>
                  </Field>
                </div>
              </Section>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 border-t pt-5">
            <button
              type="button"
              onClick={close}
              className={secondary}
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={loading || saving || (requiresWorkOrder && !matchedWorkOrder && !reviewedOrder)}
              onClick={() => void submit()}
              className={primary}
            >
              {saving ? "Creating..." : "Create Job"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border p-5">
      <h3 className="font-extrabold text-[#143d1a]">
        {title}
      </h3>

      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-xs font-bold text-neutral-700">
      {label}

      {required && (
        <span className="ml-1 text-[#9a7a17]">*</span>
      )}

      <span className="mt-2 block">{children}</span>
    </label>
  );
}

function Price({
  label,
  value,
  strong,
}: {
  label: string;
  value: number | null;
  strong?: boolean;
}) {
  return (
    <div
      className={`rounded-xl p-4 ${
        strong
          ? "bg-[#143d1a] text-white"
          : "bg-neutral-50"
      }`}
    >
      <p className="text-xs font-bold uppercase opacity-65">
        {label}
      </p>

      <p
        className={`mt-2 text-2xl font-extrabold ${
          strong ? "text-[#d4af37]" : "text-[#143d1a]"
        }`}
      >
        {value == null ? "-" : money(value)}
      </p>
    </div>
  );
}

function clientName(row: Client) {
  return (
    row.company_name ||
    [row.first_name, row.last_name].filter(Boolean).join(" ") ||
    "Unnamed Client"
  );
}

function propertyLabel(row: PropertyWithClient) {
  return [row.property_name, row.address, row.city]
    .filter(Boolean)
    .join(" | ");
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

function message(cause: unknown, fallback: string) {
  if (cause instanceof Error && cause.message.trim()) {
    return cause.message;
  }

  if (
    cause &&
    typeof cause === "object" &&
    "message" in cause &&
    typeof cause.message === "string" &&
    cause.message.trim()
  ) {
    return cause.message;
  }

  return fallback;
}

const input =
  "h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm outline-none focus:border-[#d4af37] disabled:bg-neutral-100";

const primary =
  "rounded-lg bg-[#143d1a] px-5 py-3 text-sm font-bold text-white disabled:opacity-50";

const secondary =
  "rounded-lg border border-neutral-200 px-5 py-3 text-sm font-bold text-[#143d1a]";
