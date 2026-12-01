"use client";
import { PageHeader } from "@/components/layout/PageHeader";


import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasPermission } from "@/lib/auth/permissions";
import { getJobApplications, updateJobApplication } from "@/lib/services/jobApplications";
import { JOB_APPLICATION_STATUSES, type JobApplication, type JobApplicationStatus } from "@/types/jobApplication";

const field = "rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";
const applicationTypes = ["All Applications", "Lead/Sales", "Scrub Tech", "Administration"] as const;
type ApplicationType = (typeof applicationTypes)[number];
type Opening = { type: Exclude<ApplicationType, "All Applications">; subtitle: string };

const openingDetails: Record<string, Opening> = {
  "lead-generator": {
    type: "Lead/Sales",
    subtitle: "Lead generation and appointment setting — StudioScrubz management handles final estimates and closing.",
  },
  "scrub-tech": { type: "Scrub Tech", subtitle: "Scrub Technician application." },
  administration: { type: "Administration", subtitle: "Administration application." },
};

export function JobApplicationsPage() {
  const { profile } = useAuth();
  const allowed = hasPermission(profile, "jobApplications.manage");
  const [rows, setRows] = useState<JobApplication[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");
  const [applicationType, setApplicationType] = useState<ApplicationType>("All Applications");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() { setRows(await getJobApplications()); }

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    void getJobApplications()
      .then((applications) => {
        if (!cancelled) setRows(applications);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Applications could not be loaded.");
      });
    return () => { cancelled = true; };
  }, [allowed]);

  const visible = useMemo(() => rows.filter((application) => {
    const query = search.toLowerCase();
    const opening = openingDetails[application.opening_identifier];
    return (!query || [application.full_name, application.email, application.phone, application.city, application.status, opening?.type].join(" ").toLowerCase().includes(query))
      && (status === "All" || application.status === status)
      && (applicationType === "All Applications" || opening?.type === applicationType)
      && (!date || application.created_at.slice(0, 10) === date);
  }), [applicationType, date, rows, search, status]);

  async function save(application: JobApplication, next: JobApplicationStatus, notes: string) {
    setBusy(true); setError("");
    try { await updateJobApplication(application.id, next, notes); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Application could not be updated."); }
    finally { setBusy(false); }
  }

  if (!allowed) return <p>Applications are restricted to management.</p>;
  return <section>
    <PageHeader eyebrow="Human Resources" title="Applications" description="Review and manage employment and independent-contractor applications." />
    <div className="grid grid-cols-3 divide-x divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2">{[["All",rows.length],["Lead Generator",rows.filter(a=>a.opening_identifier==="lead-generator").length],["Scrub Tech",rows.filter(a=>a.opening_identifier==="scrub-tech").length]].map(([label,count])=><div key={label} className="min-w-0 px-1 text-center"><p className="text-lg font-bold text-[var(--brand-green)]">{count}</p><p className="text-[11px] leading-tight text-[var(--muted)]">{label}</p></div>)}</div>
    {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    <div className="mt-6 flex flex-wrap gap-3">
      <select aria-label="Filter by application type" className={field} value={applicationType} onChange={(event) => setApplicationType(event.target.value as ApplicationType)}>
        {applicationTypes.map((value) => <option key={value}>{value}</option>)}
      </select>
      <input aria-label="Search applications" className={`${field} min-w-0 w-full sm:min-w-64 sm:w-auto flex-1`} placeholder="Search applicants" value={search} onChange={(event) => setSearch(event.target.value)} />
      <select aria-label="Filter by status" className={field} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option>All</option>{JOB_APPLICATION_STATUSES.map((value) => <option key={value}>{value}</option>)}
      </select>
      <input aria-label="Filter by submission date" type="date" className={field} value={date} onChange={(event) => setDate(event.target.value)} />
    </div>
    <div className="mt-4 space-y-2">
      {visible.map((application) => <ApplicationCard key={application.id} application={application} busy={busy} save={save} />)}
      {!visible.length && <p className="rounded-xl border bg-[var(--surface)] p-6 text-[var(--muted)]">No applications match these filters.</p>}
    </div>
  </section>;
}

function ApplicationCard({ application, busy, save }: { application: JobApplication; busy: boolean; save: (application: JobApplication, status: JobApplicationStatus, notes: string) => Promise<void> }) {
  const [next, setNext] = useState(application.status);
  const [notes, setNotes] = useState(application.internal_notes ?? "");
  const isCurrent = application.submission_version >= 2;
  const opening = openingDetails[application.opening_identifier];
  return <details name="job-applications" className="group rounded-lg border border-[var(--border)] bg-[var(--surface)]">
    <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-green)] [&::-webkit-details-marker]:hidden">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-bold text-[var(--brand-green)]">{application.full_name}</span>
        <span className="block text-xs text-[var(--muted)]">{opening?.type ?? application.opening_identifier} · {application.city}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-xs font-bold text-[var(--brand-green)]">{application.status}</span>
        <time className="block text-xs text-[var(--muted)]" dateTime={application.created_at}>
          {new Date(application.created_at).toLocaleDateString()}
        </time>
      </span>
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 text-[var(--muted)] group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="m4 6 4 4 4-4"/>
      </svg>
    </summary>
    <div className="space-y-3 border-t border-[var(--border)] px-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {opening?.subtitle && <p className="mt-1 max-w-3xl text-sm text-[var(--muted)]">{opening.subtitle}</p>}
          <p className="text-sm text-[var(--muted)]">Prefers {application.preferred_contact_method} · Submitted {new Date(application.created_at).toLocaleString()}</p>
          <div className="mt-2 flex flex-wrap gap-3 text-sm font-bold"><a className="text-[var(--brand-green)] underline" href={`mailto:${application.email}`}>Email</a><a className="text-[var(--brand-green)] underline" href={`tel:${application.phone}`}>Call</a>{application.has_resume&&<a className="text-[var(--brand-green)] underline" href={`/api/applications/${application.id}/resume`}>Download résumé</a>}</div>
        </div>
        <div className="w-full sm:w-44"><label className="text-sm font-bold">Status<select className={`${field} mt-1 w-full`} value={next} onChange={(event) => setNext(event.target.value as JobApplicationStatus)}>{JOB_APPLICATION_STATUSES.map((value) => <option key={value}>{value}</option>)}</select></label></div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {isCurrent ? <><Detail title="Relevant experience" text={application.relevant_experience_boolean ? "Yes" : "No"}/>{application.opening_identifier!=="scrub-tech"&&<Detail title="Contact interests" text={(application.contact_interests ?? []).join("\n")}/>}</> : <><Detail title="Experience" text={application.relevant_experience ?? "Not provided"}/><Detail title="Networks" text={application.reachable_networks ?? "Not provided"}/>{application.weekly_availability && <Detail title="Weekly availability" text={application.weekly_availability}/>}</>}
        <Detail title="Why they’re a fit" text={application.fit_reason}/>
      </div>
      <details className="rounded-lg border p-2.5 text-sm">
        <summary className="cursor-pointer font-bold text-[var(--brand-green)]">Mailing address and references</summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <Detail title="Mailing address" text={application.mailing_address ? [
            [application.mailing_address.street, application.mailing_address.unit].filter(Boolean).join(", "),
            `${application.city}, ${application.mailing_address.state} ${application.mailing_address.postalCode}`,
          ].join("\n") : "Not provided"}/>
          <div className="space-y-3">
            {application.applicant_references?.length ? application.applicant_references.map((reference, index) =>
              <Detail key={index} title={`Reference ${index + 1} · ${reference.type}`}
                text={[reference.name, reference.relationship, reference.phone, reference.email].filter(Boolean).join("\n")}/>
            ) : <Detail title="References" text="Not provided"/>}
          </div>
        </div>
      </details>
      {application.status==="Selected"&&application.opening_identifier==="scrub-tech"&&(
        <a className="mt-4 inline-block rounded-lg border border-[#143d1a] px-4 py-2 text-sm font-semibold text-[var(--brand-green)]" href={`/employees/onboarding?application=${encodeURIComponent(application.id)}`}>
          Start Employee Onboarding
        </a>
      )}
      <label className="block text-sm font-bold">Internal notes<textarea className={`${field} mt-1 min-h-16 w-full`} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)}/></label>
      <button disabled={busy} className="rounded-lg bg-[var(--brand-green)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60" onClick={() => void save(application, next, notes)}>Save status and notes</button>
      <details className="mt-4 text-sm"><summary className="cursor-pointer font-bold text-[var(--brand-green)]">Audit history ({application.events.length})</summary><ul className="mt-2 space-y-1 text-[var(--muted)]">{application.events.map((event) => <li key={event.id}>{new Date(event.created_at).toLocaleString()} — {event.event_type}{event.from_status !== event.to_status ? ` (${event.from_status ?? "None"} → ${event.to_status})` : ""}</li>)}</ul></details>
    </div>
  </details>;
}

function Detail({ title, text }: { title: string; text: string }) { return <div><h3 className="text-sm font-extrabold text-[var(--brand-green)]">{title}</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-neutral-700">{text}</p></div>; }
