"use client";
import { MetricCard } from "@/components/ui/MetricCard";

import { useEffect, useMemo, useState } from "react";
import { PropertyFormModal, clientDisplayName } from "./PropertyFormModal";
import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasPermission } from "@/lib/auth/permissions";
import {
  archiveProperty,
  createProperty,
  findPotentialDuplicateProperties,
  getProperties,
  getPropertyClients,
  updateProperty,
} from "@/lib/services/properties";
import type { Client } from "@/types/client";
import {
  PROPERTY_TYPES,
  type PropertyInput,
  type PropertyType,
  type PropertyWithClient,
} from "@/types/property";

type TypeFilter = "All" | PropertyType;
type ArchiveFilter = "Active Records" | "Archived Records" | "All Records";

export function PropertiesPage() {
  const { profile } = useAuth();
  const canCreate = hasPermission(profile, "properties.create");
  const canEdit = hasPermission(profile, "properties.edit");
  const canArchive = hasPermission(profile, "properties.archive");
  const [properties, setProperties] = useState<PropertyWithClient[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("All");
  const [archiveFilter, setArchiveFilter] =
    useState<ArchiveFilter>("Active Records");
  const [formProperty, setFormProperty] = useState<
    PropertyWithClient | null | undefined
  >(undefined);
  const [saving, setSaving] = useState(false);
  const [duplicateInput, setDuplicateInput] = useState<PropertyInput | null>(
    null
  );
  const [archivingId, setArchivingId] = useState<string | null>(null);

  async function refreshRealtime() {
    const [propertyRecords, clientRecords] = await Promise.all([
      getProperties(),
      getPropertyClients(),
    ]);
    setProperties(propertyRecords);
    setClients(clientRecords);
  }

  useOperationalRealtime(["properties", "clients"], refreshRealtime);

  useEffect(() => {
    let active = true;

    void Promise.all([getProperties(), getPropertyClients()])
      .then(([propertyRecords, clientRecords]) => {
        if (active) {
          setProperties(propertyRecords);
          setClients(clientRecords);
        }
      })
      .catch((caught: unknown) => {
        console.error("Failed to load properties from Supabase", caught);
        if (active) {
          setError(
            toMessage(
              caught,
              "Properties could not be loaded. Check the Supabase connection and try again."
            )
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const summary = useMemo(
    () => ({
      total: properties.filter((item) => !item.archived_at).length,
      residential: properties.filter(
        (item) =>
          !item.archived_at && item.property_type === "Residential"
      ).length,
      commercial: properties.filter(
        (item) =>
          !item.archived_at && item.property_type === "Commercial"
      ).length,
      archived: properties.filter((item) => item.archived_at).length,
    }),
    [properties]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();

    return properties.filter((property) => {
      const searchable = [
        property.property_name,
        property.address,
        property.address_line_2,
        property.city,
        property.zip,
        clientDisplayName(property.client),
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();

      const archiveMatch =
        archiveFilter === "All Records" ||
        (archiveFilter === "Archived Records"
          ? Boolean(property.archived_at)
          : !property.archived_at);

      return (
        (!term || searchable.includes(term)) &&
        (typeFilter === "All" || property.property_type === typeFilter) &&
        archiveMatch
      );
    });
  }, [archiveFilter, properties, search, typeFilter]);

  async function submit(input: PropertyInput) {
    setSaving(true);
    setError(null);

    try {
      if (formProperty) {
        await updateProperty(formProperty.id, input);
        await refresh("Property updated successfully.");
        setFormProperty(undefined);
      } else {
        const matches = await findPotentialDuplicateProperties(input);

        if (matches.length) {
          setDuplicateInput(input);
          return;
        }

        await finishCreate(input);
      }
    } catch (caught) {
      console.error("Failed to save property to Supabase", caught);
      setError(
        toMessage(
          caught,
          "The property could not be saved. Please try again."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  async function finishCreate(input: PropertyInput) {
    await createProperty(input);
    await refresh("Property created successfully.");
    setDuplicateInput(null);
    setFormProperty(undefined);
  }

  async function continueDuplicate() {
    if (!duplicateInput) return;

    setSaving(true);

    try {
      await finishCreate(duplicateInput);
    } catch (caught) {
      console.error("Failed to create duplicate-confirmed property", caught);
      setError(
        toMessage(
          caught,
          "The property could not be created. Please try again."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(property: PropertyWithClient) {
    if (!window.confirm(`Archive ${propertyDisplayName(property)}?`)) return;

    setArchivingId(property.id);
    setError(null);

    try {
      await archiveProperty(property.id);
      await refresh("Property archived successfully.");
    } catch (caught) {
      console.error("Failed to archive property in Supabase", caught);
      setError(
        toMessage(
          caught,
          "The property could not be archived. Please try again."
        )
      );
    } finally {
      setArchivingId(null);
    }
  }

  async function refresh(message: string) {
    setProperties(await getProperties());
    setNotice(message);
  }

  return (
    <>
      <div className="flex flex-col gap-5 border-b border-[#143d1a]/10 pb-7 sm:flex-row sm:items-end sm:justify-between sm:pb-8">
        <Header />

        {canCreate && <button
          type="button"
          onClick={() => {
            setNotice(null);
            setFormProperty(null);
          }}
          disabled={!loading && clients.length === 0}
          className="shrink-0 rounded-lg bg-[#143d1a] px-5 py-3 text-sm font-bold text-white shadow-[0_8px_20px_rgba(20,61,26,.18)] hover:bg-[#0d2b12] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add Property
        </button>}
      </div>

      {notice && (
        <Message
          kind="success"
          text={notice}
          dismiss={() => setNotice(null)}
        />
      )}

      {error && <Message kind="error" text={error} />}

      {canCreate && !loading && clients.length === 0 && !error && (
        <Message
          kind="error"
          text="Add a client before creating a property. Properties must be linked to an existing client."
        />
      )}

      <section
        aria-label="Property summary"
        className="mt-3 grid grid-cols-2 gap-1 sm:grid-cols-4"
      >
        <Summary
          label="Total Properties"
          value={loading ? "—" : summary.total}
        />
        <Summary
          label="Residential"
          value={loading ? "—" : summary.residential}
        />
        <Summary
          label="Commercial"
          value={loading ? "—" : summary.commercial}
        />
        <Summary
          label="Archived"
          value={loading ? "—" : summary.archived}
        />
      </section>

      <section className="mt-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--border)] p-2 md:grid-cols-[minmax(0,1fr)_180px_180px]">
          <label className="col-span-2 md:col-span-1">
            <span className="sr-only">Search properties</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search property, address, or client"
              className={filterClass}
            />
          </label>

          <Filter
            label="Property type"
            value={typeFilter}
            onChange={(value) => setTypeFilter(value as TypeFilter)}
            options={["All", ...PROPERTY_TYPES]}
          />

          <Filter
            label="Archived records"
            value={archiveFilter}
            onChange={(value) =>
              setArchiveFilter(value as ArchiveFilter)
            }
            options={[
              "Active Records",
              "Archived Records",
              "All Records",
            ]}
          />
        </div>

        {loading ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty
            hasRecords={properties.length > 0}
            canAdd={canCreate && clients.length > 0}
            add={() => setFormProperty(null)}
          />
        ) : (
          <PropertyTable
            properties={filtered}
            archivingId={archivingId}
            edit={canEdit ? setFormProperty : undefined}
            archive={canArchive ? handleArchive : undefined}
          />
        )}
      </section>

      {formProperty !== undefined && (
        <PropertyFormModal
          key={formProperty?.id ?? "new"}
          property={formProperty}
          clients={clients}
          saving={saving}
          onClose={() => {
            if (!saving) setFormProperty(undefined);
          }}
          onSubmit={submit}
        />
      )}

      {duplicateInput && (
        <DuplicateWarning
          saving={saving}
          cancel={() => setDuplicateInput(null)}
          proceed={continueDuplicate}
        />
      )}
    </>
  );
}

function Header() {
  return (
    <div>
      <p className="mb-3 text-[11px] font-extrabold uppercase tracking-[.2em] text-[#9a7a17]">
        Operations workspace
      </p>

      <h1 className="text-3xl font-extrabold tracking-[-.04em] text-[#143d1a] sm:text-4xl">
        Properties
      </h1>

      <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600 sm:text-base">
        Manage service locations connected to StudioScrubz clients.
      </p>
    </div>
  );
}

function Summary({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return <MetricCard label={label} value={value}/>;
}

function Message({
  kind,
  text,
  dismiss,
}: {
  kind: "success" | "error";
  text: string;
  dismiss?: () => void;
}) {
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`mt-6 flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold ${
        kind === "error"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-[#143d1a]/15 bg-[#edf4ec] text-[#143d1a]"
      }`}
    >
      <span>{text}</span>

      {dismiss && (
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss message"
          className="text-lg opacity-50"
        >
          ×
        </button>
      )}
    </div>
  );
}

function Filter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
}) {
  return (
    <label>
      <span className="sr-only">{label}</span>

      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={filterClass}
      >
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function PropertyTable({
  properties,
  archivingId,
  edit,
  archive,
}: {
  properties: PropertyWithClient[];
  archivingId: string | null;
  edit?: (property: PropertyWithClient) => void;
  archive?: (property: PropertyWithClient) => Promise<void>;
}) {
  const groups = new Map<string, {name:string; archived:boolean; rows:PropertyWithClient[]}>();
  for (const property of properties) {
    const key = property.client_id ?? "unassigned";
    const group = groups.get(key);
    if (group) group.rows.push(property);
    else groups.set(key, {name:property.client_id ? clientDisplayName(property.client) : "Unassigned client", archived:!!property.client?.archived_at, rows:[property]});
  }
  return (
    <div className="space-y-2 p-2">
      {[...groups.entries()].sort(([,a],[,b])=>a.name.localeCompare(b.name)).map(([key,group])=>(
        <details key={key} open className="rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <summary className="cursor-pointer px-3 py-2 text-sm font-bold text-[var(--brand-green)]">
            {group.name} <span className="ml-1 text-xs font-medium text-[var(--muted)]">({group.rows.length} {group.rows.length===1?"property":"properties"}){group.archived?" · Archived client":""}</span>
          </summary>
          <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {[...group.rows].sort((a,b)=>[a.city,a.address,a.address_line_2,a.property_name].join(" ").localeCompare([b.city,b.address,b.address_line_2,b.property_name].join(" "),undefined,{numeric:true})).map(property=>(
              <article key={property.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="break-words text-xs font-bold text-[var(--brand-green)]">{propertyDisplayName(property)} {property.archived_at&&<span className="rounded bg-[var(--surface-elevated)] px-1 text-[10px] text-[var(--muted)]">Archived</span>}</p>
                  <p className="break-words text-xs">{property.address}{property.address_line_2?", "+property.address_line_2:""}</p>
                  <p className="text-[11px] text-[var(--muted)]">{[property.city,property.state,property.zip].filter(Boolean).join(", ")||"—"} · {property.property_type}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {edit&&<button type="button" onClick={()=>edit(property)} className={actionClass}>Edit</button>}
                  {archive&&!property.archived_at&&<button type="button" disabled={archivingId===property.id} onClick={()=>void archive(property)} className={`${actionClass} hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50`}>{archivingId===property.id?"Archiving…":"Archive"}</button>}
                </div>
              </article>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}

function Loading() {
  return (
    <div
      className="space-y-3 p-5"
      aria-label="Loading properties"
    >
      <div className="h-16 animate-pulse rounded-xl bg-neutral-100" />
      <div className="h-16 animate-pulse rounded-xl bg-neutral-100" />
      <div className="h-16 animate-pulse rounded-xl bg-neutral-100" />
    </div>
  );
}

function Empty({
  hasRecords,
  canAdd,
  add,
}: {
  hasRecords: boolean;
  canAdd: boolean;
  add: () => void;
}) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
      <span className="mb-5 h-1 w-10 rounded-full bg-[#d4af37]" />

      <h2 className="font-extrabold text-[#143d1a]">
        {hasRecords
          ? "No properties match these filters"
          : "No properties yet"}
      </h2>

      <p className="mt-2 text-sm text-neutral-500">
        {hasRecords
          ? "Adjust the search or filters to see other records."
          : canAdd
            ? "Add the first service location to get started."
            : "Add a client before creating a property."}
      </p>

      {!hasRecords && canAdd && (
        <button
          type="button"
          onClick={add}
          className="mt-5 rounded-lg border border-[#143d1a]/20 px-4 py-2 text-sm font-bold text-[#143d1a]"
        >
          Add Property
        </button>
      )}
    </div>
  );
}

function DuplicateWarning({
  saving,
  cancel,
  proceed,
}: {
  saving: boolean;
  cancel: () => void;
  proceed: () => Promise<void>;
}) {
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-[#07190a]/60 p-5 backdrop-blur-[2px]">
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="duplicate-property-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="mb-4 grid size-10 place-items-center rounded-full bg-amber-50 font-extrabold text-amber-700">
          !
        </div>

        <h2
          id="duplicate-property-title"
          className="text-xl font-extrabold text-[#143d1a]"
        >
          A similar property already exists for this client.
        </h2>

        <p className="mt-2 text-sm leading-6 text-neutral-600">
          Review the existing property before creating another record at
          this location.
        </p>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={cancel}
            className={actionClass}
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void proceed()}
            className="rounded-lg bg-[#143d1a] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
          >
            {saving ? "Saving…" : "Continue Anyway"}
          </button>
        </div>
      </section>
    </div>
  );
}

function propertyDisplayName(
  property: PropertyWithClient
): string {
  return property.property_name || property.address;
}

function toMessage(
  error: unknown,
  fallback: string
): string {
  return error instanceof Error && error.message
    ? error.message
    : fallback;
}

const filterClass =
  "min-h-9 min-w-0 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-neutral-700 outline-none transition focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/15";

const actionClass =
  "rounded-md border border-[var(--border)] px-2 py-1.5 text-xs font-bold text-[#143d1a] hover:bg-[#f3f6f2]";
