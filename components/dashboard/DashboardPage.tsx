"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { jobTravelLabel } from "@/lib/jobs/progress";
import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";
import { getDashboardAttention, getDashboardData } from "@/lib/services/dashboard";
import type { DashboardData } from "@/types/dashboard";
import type { JobWithRelations } from "@/types/job";
import { DashboardRecurringServices } from "@/components/agreements/DashboardRecurringServices";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasPermission, permissionForPath, type Permission } from "@/lib/auth/permissions";
import { AttentionSummaryWidget } from "@/components/attention/AttentionSummaryWidget";
import { useAttentionRefresh } from "@/components/attention/useAttentionRefresh";
import { DailyEquipmentPreparation } from "@/components/inventory/DailyEquipmentPreparation";
import { DashboardTimeClockControl } from "@/components/time/DashboardTimeClockControl";
import { DashboardActiveEmployeesMonitor } from "@/components/time/DashboardActiveEmployeesMonitor";
import { dismissAttentionItem } from "@/lib/services/attention";
import { PageHeader } from "@/components/layout/PageHeader";
import { MetricCard } from "@/components/ui/MetricCard";
export function DashboardPage() {
  const { profile } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canViewAttention = hasPermission(profile, "attention.view");
  const [attention, setAttention] = useState<Awaited<ReturnType<typeof getDashboardAttention>> | null>(null);
  const [attentionError, setAttentionError] = useState<string | null>(null);
  const [dismissingAttention, setDismissingAttention] = useState<string | null>(null);
  async function load() {
    setError(null);
    try {
      setData(await getDashboardData({ includeAttention: false }));
    } catch (x) {
      console.error("Dashboard load failed", x);
      setError(
        x instanceof Error ? x.message : "Dashboard data could not be loaded.",
      );
    }
  }
  async function dismissAttention(attentionKey: string) {
    setDismissingAttention(attentionKey);
    setAttentionError(null);
    try {
      await dismissAttentionItem(attentionKey);
      await loadAttention();
    } catch (cause) {
      console.error("Dashboard Attention dismissal failed", cause);
      setAttentionError("The message could not be dismissed. Please try again.");
    } finally {
      setDismissingAttention(null);
    }
  }
  const canLoadAttention = canViewAttention && Boolean(data || error);
  async function loadAttention() {
    if (!canLoadAttention) return;
    setAttention(await getDashboardAttention());
    setAttentionError(null);
  }
  useOperationalRealtime(["jobs", "estimates", "walkthroughs", "proposals", "service_agreements", "invoices", "crews"], load);
  useAttentionRefresh(loadAttention);
  useEffect(() => {
    if (!canLoadAttention) return;
    let active = true;
    void getDashboardAttention().then(value => { if (active) setAttention(value); })
      .catch(() => { if (active) setAttentionError("Attention items could not be loaded."); });
    return () => { active = false; };
  }, [canLoadAttention]);
  useEffect(() => {
    let active = true;
    void getDashboardData({ includeAttention: false })
      .then((value) => {
        if (active) setData(value);
      })
      .catch((x: unknown) => {
        console.error("Dashboard load failed", x);
        if (active)
          setError(
            x instanceof Error
              ? x.message
              : "Dashboard data could not be loaded.",
          );
      });
    return () => {
      active = false;
    };
  }, []);

  const kpis: Array<{ label: string; value: number; permission: Permission }> = data ? [
    { label: "Jobs Today", value: data.metrics.jobsToday, permission: "jobs.view" },
    { label: "Upcoming Walkthroughs", value: data.metrics.upcomingWalkthroughs, permission: "walkthroughs.view" },
    { label: "Open Estimates", value: data.metrics.openEstimates, permission: "estimates.view" },
    { label: "Pending Proposals", value: data.metrics.pendingProposals, permission: "proposals.view" },
    { label: "Past Due Invoices", value: data.metrics.pastDueInvoices, permission: "invoices.view" },
  ] : [];
  return (
    <>
      <Header />
      {profile?.employee_id && ["Crew Lead", "Manager", "Master Admin"].includes(profile.role) && <DailyEquipmentPreparation />}
      {error && (
        <div className="mt-5 flex items-center justify-between rounded-xl bg-red-50 p-4 text-sm font-bold text-red-700">
          <span>{error}</span>
          <button
            onClick={() => void load()}
            className="rounded border px-3 py-1"
          >
            Retry
          </button>
        </div>
      )}
      {!data && !error && <Skeleton />}
      {profile?.role !== "Sales" && <DashboardTimeClockControl employeeId={profile?.employee_id ?? null} />}
      {data && (
        <>
          {hasPermission(profile, "jobs.view") && <Panel title="Today's Operations" className="mt-6">
            {data.todaysJobs.length ? (
              <div className="grid gap-3 lg:grid-cols-2">
                {data.todaysJobs.map((j) => (
                  <OperationCard key={j.id} job={j} />
                ))}
              </div>
            ) : (
              <Empty text="No jobs scheduled today." />
            )}
          </Panel>}
          <section aria-label="Operations summary" className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 sm:grid-cols-4 xl:grid-cols-5 mt-3">
            {kpis.filter((kpi) => hasPermission(profile, kpi.permission)).map((kpi) => (
              <MetricCard key={kpi.label} label={kpi.label} value={kpi.value} tone="brand" />
            ))}
          </section>
        </>
      )}
      <DashboardActiveEmployeesMonitor />
      {data && (
        <>
          {hasPermission(profile, "attention.view") && <AttentionSummaryWidget summary={attention?.summary ?? null} />}
          {hasPermission(profile, "agreements.view") && <DashboardRecurringServices />}
          <section className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_.8fr]">
            <Panel title="Attention Required">
              {attentionError && <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">{attentionError}</p>}
              {attention?.items.length ? (
                <div className="space-y-3">
                  {attention.items.filter((item) => hasPermission(profile, permissionForPath(item.href))).map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4"
                    >
                      <div>
                        <p className="text-xs font-extrabold uppercase text-amber-800">{a.type}</p>
                        <p className="font-bold text-[#143d1a]">{a.record}</p>
                        <p className="text-sm text-neutral-600">{a.description}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={dismissingAttention === a.id} onClick={() => void dismissAttention(a.id)} aria-label={`Dismiss ${a.description}`} className={`${secondary} min-h-11 disabled:opacity-50`}>{dismissingAttention === a.id ? "Dismissing…" : "Dismiss"}</button>
                        <Link className={`${secondary} inline-flex min-h-11 items-center`} href={a.href}>{a.action}</Link>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text={canViewAttention && !attention && !attentionError ? "Loading attention items…" : "No items currently require attention."} />
              )}
            </Panel>
            <QuickActions />
          </section>
          <section className="mt-6 grid gap-6 xl:grid-cols-2">
            {hasPermission(profile, "walkthroughs.view") && <Upcoming rows={data.upcomingWalkthroughs} />}
            {hasPermission(profile, "proposals.view") && <ProposalPipeline data={data} />}
            {hasPermission(profile, "estimates.view") && <EstimateActivity data={data} />}
            {hasPermission(profile, "jobs.view") && <JobPipeline data={data} />}
            {hasPermission(profile, "crews.view") && <CrewStatus data={data} />}
            {hasPermission(profile, "jobs.view") && <IndividualJobStatus data={data} />}
            {hasPermission(profile, "schedule.view") && <SchedulePreview data={data} />}
          </section>
        </>
      )}
    </>
  );
}

function Header() {
  return <PageHeader eyebrow="Operations Command Center" title="StudioScrubz OS" description="Live operational priorities, schedules, sales activity, and crew status." />;
}
function OperationCard({
  job,
}: {
  job: JobWithRelations;
}) {
  return (
    <article className="rounded-xl border p-4">
      <div className="flex justify-between gap-3">
        <p className="text-lg font-extrabold text-[#143d1a]">
          {time(job.start_time)}
        </p>
        <Badge text={jobTravelLabel(job) ?? job.status} />
      </div>
      <h3 className="mt-2 text-lg font-extrabold leading-tight text-[#143d1a]">{job.client_name || "Unnamed client"}</h3>
      <p className="text-[10px] font-medium tracking-wide text-neutral-500">{job.job_number}</p>
      <p className="text-sm text-neutral-500">{job.property_name}</p>
      <p className="mt-2 text-sm">
        {job.service_name} · {job.estimated_duration ?? 0} hours
      </p>
      <p className="text-sm">
        Crew: {job.assigned_crew_name || "Unassigned"} · Lead:{" "}
        {job.crew_lead_name || "Unassigned"}
      </p>
      <div className="mt-3 flex gap-2">
        <Link href={`/jobs?jobId=${job.id}`} className={secondary}>
          Manage Job
        </Link>
      </div>
    </article>
  );
}
function Upcoming({ rows }: { rows: DashboardData["upcomingWalkthroughs"] }) {
  return (
    <Panel title="Upcoming Walkthroughs" action="/walkthroughs">
      {rows.length ? (
        <div className="space-y-3">
          {rows.map((w) => (
            <div key={w.id} className="rounded-xl bg-neutral-50 p-4">
              <div className="flex justify-between">
                <b>
                  {pretty(w.walkthrough_date)} · {time(w.walkthrough_time)}
                </b>
                <Badge text={w.status} />
              </div>
              <p className="mt-1 text-sm">
                {client(w.client)} · {w.property?.address||"Deleted Property"}
              </p>
              <p className="text-xs text-neutral-500">{w.division}</p>
            </div>
          ))}
        </div>
      ) : (
        <Empty text="No upcoming walkthroughs." />
      )}
    </Panel>
  );
}
function ProposalPipeline({ data }: { data: DashboardData }) {
  const p = data.proposal;
  return (
    <Panel title="Proposal Pipeline" action="/open-proposals">
      <Stats
        values={[
          ["Draft", p.draft],
          ["Ready for Approval", p.ready],
          ["Approved", p.approved],
          ["Sent / Viewed", p.sentViewed],
          ["Accepted", p.accepted],
        ]}
      />
      <p className="mt-4 rounded-xl bg-[#edf4ec] p-4 font-bold text-[#143d1a]">
        Acceptance Rate:{" "}
        {p.acceptanceRate === null ? "—" : `${p.acceptanceRate.toFixed(1)}%`}
      </p>
    </Panel>
  );
}
function EstimateActivity({ data }: { data: DashboardData }) {
  const e = data.estimate;
  return (
    <Panel title="Estimate Activity" action="/open-estimates">
      <Stats
        values={[
          ["Open Estimates", e.open],
          ["Residential", e.residential],
          ["Commercial", e.commercial],
          ["Created This Month", e.createdThisMonth],
        ]}
      />
    </Panel>
  );
}
function JobPipeline({ data }: { data: DashboardData }) {
  const j = data.jobs;
  return (
    <Panel title="Job Pipeline" action="/jobs">
      <Stats
        values={[
          ["Ready to Schedule", j.ready],
          ["Scheduled", j.scheduled],
          ["Crew Assigned", j.crewAssigned],
          ["In Progress", j.inProgress],
          ["Completed", j.completed],
        ]}
      />
    </Panel>
  );
}
function CrewStatus({ data }: { data: DashboardData }) {
  return (
    <Panel title="Crew Status" action="/employees">
      {data.crews.length ? (
        <div className="space-y-3">
          {data.crews.map((x) => (
            <div key={x.crew.id} className="rounded-xl border p-4">
              <div className="flex justify-between">
                <b className="text-[#143d1a]">{x.crew.crew_name}</b>
                <Badge
                  text={
                    x.inProgress
                      ? "In Progress"
                      : x.todayJobs
                        ? `Assigned Today — ${x.todayJobs} Jobs`
                        : "Available Today"
                  }
                />
              </div>
              <p className="mt-1 text-sm">
                Lead:{" "}
                {x.crew.crew_lead ? employee(x.crew.crew_lead) : "Unassigned"}
              </p>
              <p className="text-xs text-neutral-500">
                {x.crew.technician_capacity} technician slots
              </p>
            </div>
          ))}
        </div>
      ) : (
        <Empty text="No active crews." />
      )}
    </Panel>
  );
}
function IndividualJobStatus({data}:{data:DashboardData}){return <Panel title="Individual Tech Assignments" action="/jobs">{data.individualJobs.length?<div className="space-y-3">{data.individualJobs.map(job=><Link key={job.id} href={`/jobs?jobId=${job.id}`} className="block rounded-xl border p-4"><div className="flex justify-between gap-3"><b className="text-[#143d1a]">{job.assigned_employee_name||"Assigned Tech"}</b><span className="text-xs text-neutral-500">{job.start_time?.slice(0,5)||"Time TBD"}</span></div><p className="mt-1 text-base font-extrabold text-[#143d1a]">{job.client_name || "Unnamed client"}</p><p className="text-[10px] text-neutral-500">{job.job_number}</p><p className="text-sm">{job.service_name||"Service"}</p></Link>)}</div>:<Empty text="No individual Tech Jobs today."/>}</Panel>}
function SchedulePreview({ data }: { data: DashboardData }) {
  return (
    <Panel title="Schedule Preview" action="/schedule">
      <PreviewGroup title="Today" rows={data.preview.today} />
      <PreviewGroup title="Tomorrow" rows={data.preview.tomorrow} />
    </Panel>
  );
}
function PreviewGroup({
  title,
  rows,
}: {
  title: string;
  rows: JobWithRelations[];
}) {
  return (
    <div className="mb-4">
      <h3 className="text-xs font-extrabold uppercase text-neutral-500">
        {title}
      </h3>
      {rows.length ? (
        <div className="mt-2 space-y-2">
          {rows.map((j) => (
            <div
              key={j.id}
              className="grid grid-cols-[65px_1fr_auto] gap-2 rounded-lg bg-neutral-50 p-3 text-sm"
            >
              <b>{time(j.start_time)}</b>
              <span>
                {j.client_name} · {j.service_name}
              </span>
              <span className="text-xs text-neutral-500">
                {j.assigned_crew_name || "Unassigned"} · {j.status}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-sm text-neutral-500">No jobs scheduled.</p>
      )}
    </div>
  );
}
function QuickActions() {
  const actions = [
    ["New Client", "/clients"],
    ["New Estimate", "/estimates"],
    ["Schedule Walkthrough", "/walkthroughs"],
    ["Create Proposal", "/proposals"],
    ["View Jobs", "/jobs"],
    ["View Schedule", "/schedule"],
    ["Add Employee", "/employees"],
  ];
  return (
    <Panel title="Quick Actions">
      <div className="grid grid-cols-2 gap-2">
        {actions.map(([l, h]) => (
          <Link
            key={l}
            className="rounded-xl border p-3 text-center text-sm font-bold text-[#143d1a] hover:border-[#d4af37]"
            href={h}
          >
            {l}
          </Link>
        ))}
      </div>
    </Panel>
  );
}
function Panel({
  title,
  action,
  className = "",
  children,
}: {
  title: string;
  action?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`${className} rounded-2xl border border-[#143d1a]/10 bg-white p-5 shadow-sm`}
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-extrabold text-[#143d1a]">{title}</h2>
        {action && (
          <Link href={action} className="text-xs font-bold text-[#9a7a17]">
            View All →
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
function Metric({ label, value, active, onClick }: { label: string; value: number; active?: boolean; onClick?: () => void }) {
  const content = <>
      <p className="text-[11px] font-bold uppercase text-neutral-500">{label}</p>
      <p className="text-lg font-extrabold text-[var(--brand-green)]">{value}</p>
    </>;
  if (onClick) return <button type="button" aria-pressed={active} onClick={onClick} className={`rounded-lg border px-2 py-2 text-center transition ${active ? "border-emerald-400 bg-emerald-50 shadow-sm" : "bg-white hover:border-emerald-300"}`}>{content}</button>;
  return <article className="rounded-lg border bg-[var(--surface)] px-2 py-2 text-center">{content}</article>;
}
function Stats({ values }: { values: [string, number][] }) {
  return (
    <div className="grid grid-cols-3 gap-1">
      {values.map(([l, v]) => (
        <div key={l} className="rounded-lg bg-[var(--surface)] p-2 text-center">
          <p className="text-xs text-neutral-500">{l}</p>
          <p className="text-lg font-extrabold text-[var(--brand-green)]">{v}</p>
        </div>
      ))}
    </div>
  );
}
function Badge({ text }: { text: string }) {
  return (
    <span className="rounded-full bg-[#edf4ec] px-2 py-1 text-[10px] font-bold text-[#143d1a]">
      {text}
    </span>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed p-8 text-center text-sm text-neutral-500">
      {text}
    </div>
  );
}
function Skeleton() {
  return (
    <>
      <div className="mt-7 grid grid-cols-2 gap-4 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl bg-neutral-200"
          />
        ))}
      </div>
      <div className="mt-6 h-80 animate-pulse rounded-2xl bg-neutral-200" />
    </>
  );
}
function client(c: {
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
} | null) {
  if (!c) return "Deleted Client";
  return (
    [c.first_name, c.last_name].filter(Boolean).join(" ") ||
    c.company_name ||
    "Client"
  );
}
function employee(e: {
  first_name: string;
  last_name: string;
  preferred_name: string | null;
}) {
  return e.preferred_name || `${e.first_name} ${e.last_name}`;
}
function pretty(v: string | null) {
  return v
    ? new Date(`${v}T12:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "Unscheduled";
}
function time(v: string | null) {
  if (!v) return "TBD";
  const [h, m] = v.slice(0, 5).split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}
const secondary =
  "rounded-lg border px-3 py-2 text-xs font-bold text-[#143d1a]";
