"use client";
import {DirectCustomerServiceScope} from "@/components/jobs/DirectCustomerServiceScope";
import {jobBedBathLabel} from "@/lib/jobs/roomCounts";
import { normalizeSmsPhoneNumber, openDeviceSmsApp } from "@/lib/deviceSms";
import { useEffect, useMemo, useState } from "react";
import { useJobCommunication } from "@/components/communications/LogCommunicationModal";
import { useAuth } from "@/components/auth/AuthProvider";
import { canPermanentlyDelete, canViewOwnJobFeedback, hasPermission } from "@/lib/auth/permissions";
import {
  archiveJob,
  assignJobWorker,
  cancelJob,
  completeInProgressJob,
  getCrewConflicts,
  findIndividualTechConflicts,
  getEligibleJobTechs,
  jobAssignmentLabel,
  jobWorkerTarget,
  displayJobStatus,
  getCurrentJobClockState,
  getJobLiveLaborBurn,
  getArchivedJobs,
  getJobs,
  joinJob,
  permanentlyDeleteCancelledJob,
  restoreNonArchivedCancelledJob,
  isJobCompletionResult,
  scheduleJob,
  startOperationalJob,
  startOperationalJobWithPresence,
  type JobCrewPresenceInput,
  type JobCrewPresenceStatus,
  updateJobStatus,
} from "@/lib/services/jobs";
import { getActiveCrews } from "@/lib/services/crews";
import { JobInvoiceAction } from "@/components/invoices/JobInvoiceAction";
import { EquipmentAssignmentControl } from "@/components/jobs/EquipmentAssignmentControl";
import { EquipmentReadinessChecklist } from "@/components/inventory/EquipmentReadinessChecklist";
import { formatJobServiceAddress } from "@/types/job";
import { JobCrewTechnicianPicker } from "@/components/jobs/JobCrewTechnicianPicker";
import { JobCardGpsRegistration } from "@/components/jobs/JobCardGpsRegistration";
import { EquipmentClearanceChecklist } from "@/components/jobs/EquipmentClearanceChecklist";
import { JobEquipmentActions } from "@/components/jobs/JobEquipmentActions";
import { EquipmentExceptionResolution } from "@/components/jobs/EquipmentExceptionResolution";
import { JobMileageSummary } from "@/components/vehicles/JobMileageSummary";
import { JobsiteGpsVerification } from "@/components/jobs/JobsiteGpsVerification";
import { getAuthorizedVehicles } from "@/lib/services/vehicles";
import { getCurrentPosition } from "@/lib/geo/currentPosition";
import { getGpsTrips, startGpsTrip, finishGpsTrip, cancelGpsTrip, GPS_TRIP_CHANGED_EVENT } from "@/lib/services/gpsMileage";
import { GPS_DISTANCE_NOTICE, type GpsMileageTrip } from "@/types/gpsMileage";
import { vehicleLabel, type AuthorizedVehicle } from "@/types/vehicle";
import { JobLaborSummary } from "@/components/time/JobLaborSummary";
import type { CrewWithRelations } from "@/types/crew";
import { PhotoUploader } from "@/components/photos/PhotoUploader";
import type { JobPhotoCategory } from "@/types/photo";
import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";
import { DirectJobModal } from "@/components/jobs/DirectJobModal";
import { ContractServiceRecordAction } from "@/components/jobs/ContractServiceRecord";
import { JobTimeSummary } from "@/components/jobs/JobTimeSummary";
import { CompactJobSection } from "@/components/jobs/CompactJobSection";
import { employeeName } from "@/types/employee";
import { JobCalendarStatus } from "@/components/jobs/JobCalendarStatus";
import { getTimeEntries } from "@/lib/services/timeEntries";
import {
  JOB_STATUSES,
  type JobStatus,
  type JobWithRelations,
  type EligibleJobTech,
  type JobAssignmentKind,
  type JobWorkerTarget,
  type JobLiveLaborBurn,
} from "@/types/job";
import type { TimeEntryWithRelations } from "@/types/timeEntry";
import { getJobScopeV1, type JobScopeItem, type JobScopeV1 } from "@/lib/services/jobScope";
import { canCreateFieldDiscovery, canReviewFieldDiscovery, createFieldDiscovery, getFieldDiscoveriesForJob, getFieldDiscoveryMedia, updateFieldDiscoveryStatus, uploadFieldDiscoveryMedia, type VisibleFieldDiscovery } from "@/lib/services/fieldDiscoveries";
import type { FieldDiscoveryMediaWithUrl, FieldDiscoveryStatus } from "@/types/fieldDiscovery";
import { addChangeRequestItem, canManageChangeRequests, createChangeRequest, getChangeRequestsForJob, sendChangeRequest, updateChangeRequestDraft } from "@/lib/services/changeRequests";
import type { VisibleChangeRequest } from "@/types/changeRequest";
import { canCreateJobEvidence, createJobEvidence, uploadJobEvidenceMedia } from "@/lib/services/jobEvidence";
import { getJobScopeTimeline } from "@/lib/services/jobScopeTimeline";
import { JOB_EVIDENCE_TYPES, type JobEvidenceType } from "@/types/jobEvidence";
import type { JobScopeTimeline } from "@/types/jobScopeTimeline";
import { checkScopeAdvisory } from "@/lib/services/scopeAdvisory";
import type { ScopeAdvisoryResult } from "@/types/scopeAdvisory";
import { MyTeamworkEvents } from "@/components/jobs/MyTeamworkEvents";
import { MyPerformanceReviews } from "@/components/jobs/EmployeePerformanceReviews";
import { PageHeader } from "@/components/layout/PageHeader";
import { MetricCard } from "@/components/ui/MetricCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { SectionCard } from "@/components/ui/SectionCard";

type ScheduleFilter = "All" | "Scheduled" | "Unscheduled" | "Upcoming" | "Past";
const activeStatuses: JobStatus[] = [
  "Ready to Schedule",
  "Scheduled",
  "Crew Assigned",
  "In Progress",
];
const terminalStatuses: JobStatus[] = ["Completed", "Cancelled", "Archived"];
const jobPhotoCategories: readonly JobPhotoCategory[] = ["After", "Before", "Damage / Issue", "Other"];
export function JobsPage() {
  const communication = useJobCommunication();
  const { profile } = useAuth();
  const [rows, setRows] = useState<JobWithRelations[]>([]);
  const [archivedRows, setArchivedRows] = useState<JobWithRelations[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntryWithRelations[]>([]);
  const [activeCrews, setActiveCrews] = useState<CrewWithRelations[]>([]);
  const [activeTechs,setActiveTechs]=useState<EligibleJobTech[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"All" | JobStatus>("All");
  const [division, setDivision] = useState("All");
  const [crew, setCrew] = useState("All");
  const [schedule, setSchedule] = useState<ScheduleFilter>("All");
  const [selected, setSelected] = useState<JobWithRelations | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState<JobWithRelations | null>(null);
  const canViewArchived = Boolean(profile && ["Master Admin", "Administrator"].includes(profile.role));
  async function load() {
    const [next, entries, crews, techs, nextArchived] = await Promise.all([
      getJobs(),
      getTimeEntries(),
      getActiveCrews(),
      hasPermission(profile,"jobs.schedule") ? getEligibleJobTechs() : Promise.resolve([]),
      canViewArchived ? getArchivedJobs() : Promise.resolve([]),
    ]);
    setRows(next);
    setSelected(current => {
      const refreshed = current && [...next, ...nextArchived].find(job => job.id === current.id);
      return current && refreshed ? { ...current, job_technicians:refreshed.job_technicians, assigned_crew_lead_id:refreshed.assigned_crew_lead_id, on_my_way_initiated_at: refreshed.on_my_way_initiated_at } : current;
    });
    setArchivedRows(nextArchived);
    setTimeEntries(entries);
    setActiveCrews(crews);
    setActiveTechs(techs);
    return next;
  }
  // Refresh the data that actually changed rather than fetching every jobs-page
  // dependency whenever any operational table emits an update.
  useOperationalRealtime(["jobs", "service_occurrences", "invoices", "job_crew_technicians"], async () => {
    const next = await getJobs();
    setRows(next);
    setSelected(current => {
      const updated = current && next.find(job => job.id === current.id);
      return current && updated
        ? { ...current, job_technicians: updated.job_technicians, assigned_crew_lead_id: updated.assigned_crew_lead_id, on_my_way_initiated_at: updated.on_my_way_initiated_at }
        : current;
    });
  });
  useOperationalRealtime(["time_entries"], async () => { setTimeEntries(await getTimeEntries()); });
  useOperationalRealtime(["crews"], async () => { setActiveCrews(await getActiveCrews()); });
  useOperationalRealtime(["employees"], async () => {
    const [crews, techs] = await Promise.all([
      getActiveCrews(),
      hasPermission(profile, "jobs.schedule") ? getEligibleJobTechs() : Promise.resolve([]),
    ]);
    setActiveCrews(crews);
    setActiveTechs(techs);
  });
  useEffect(() => {
    let active = true;
    // Jobs are the primary content. Do not hold the entire page behind slower
    // time-entry, crew, technician, or archive requests.
    void getJobs()
      .then(jobs => {
        if (!active) return;
        setRows(jobs);
        const jobId = new URLSearchParams(window.location.search).get("jobId");
        if (jobId) setSelected(current => current ?? jobs.find(job => job.id === jobId) ?? null);
      })
      .catch(cause => {
        if (active) {
          console.error("Jobs load failed", cause);
          setError(message(cause, "Jobs could not be loaded."));
        }
      })
      .finally(() => { if (active) setLoading(false); });

    void getTimeEntries().then(entries => { if (active) setTimeEntries(entries); })
      .catch(cause => { console.error("Job time entries load failed", cause); });
    void getActiveCrews().then(crews => { if (active) setActiveCrews(crews); })
      .catch(cause => { console.error("Job crews load failed", cause); });
    if (hasPermission(profile, "jobs.schedule")) {
      void getEligibleJobTechs().then(techs => { if (active) setActiveTechs(techs); })
        .catch(cause => { console.error("Eligible technicians load failed", cause); });
    }
    if (canViewArchived) {
      // Archived records are not displayed on Jobs; keep direct job links
      // working without fetching the full archive for every page visit.
      const jobId = new URLSearchParams(window.location.search).get("jobId");
      if (jobId) {
        void getArchivedJobs().then(archived => {
          if (!active) return;
          setArchivedRows(archived);
          setSelected(current => current ?? archived.find(job => job.id === jobId) ?? null);
        }).catch(cause => { console.error("Archived job deep link load failed", cause); });
      }
    }
    return () => { active = false; };
  }, [canViewArchived, profile?.role]);
  async function mutate(
    job: JobWithRelations,
    fn: () => Promise<unknown>,
    text: string | ((result: unknown) => string),
    onError?: (detail: string) => void,
    onSuccess?: () => void,
  ) {
    setBusy(job.id);
    setError(null);
    try {
      const result = await fn();
      if (isJobCompletionResult(result)) {
        void communication.expose({ ...result.job, client: job.client, property: job.property }, "service_completed");
      } else if (result && typeof result === "object" && "communicationEvent" in result && "job" in result && result.communicationEvent === "team_arrived") {
        if (job.status !== "In Progress") void communication.expose({ ...(result.job as JobWithRelations), client: job.client, property: job.property }, "team_arrived");
      } else if (result && typeof result === "object" && "status" in result && "id" in result) {
        const saved = result as JobWithRelations;
        const withRelations = { ...saved, client: saved.client ?? job.client, property: saved.property ?? job.property };
        if (saved.scheduled_date && (text === "Schedule saved." || saved.scheduled_date !== job.scheduled_date || saved.start_time !== job.start_time)) void communication.expose(withRelations, "service_scheduled");
      }
      const next = await load();
      setSelected((current) => current?.id === job.id
        ? next.find((row) => row.id === job.id) ?? null
        : current);
      if (isJobCompletionResult(result)) {
        if (result.invoiceError) {
          setNotice(null);
          setError(result.invoiceError);
        } else if (result.invoice) {
          setNotice(result.invoiceCreated
            ? `Job completed and Invoice ${result.invoice.invoice_number} created.`
            : `Job completed. Invoice ${result.invoice.invoice_number} already exists.`);
        } else {
          setNotice("Job completed.");
        }
      } else {
        setNotice(typeof text === "function" ? text(result) : text);
      }
      onSuccess?.();
    } catch (x) {
      console.error("Job mutation failed", x);
      const detail = message(x, "Job action failed.");
      setError(detail);
      onError?.(detail);
    } finally {
      setBusy(null);
    }
  }
  async function removeCancelledJob(job: JobWithRelations) {
    setBusy(job.id);
    setError(null);
    setNotice(null);
    try {
      await permanentlyDeleteCancelledJob(job.id);
      setRows((current) => current.filter((row) => row.id !== job.id));
      setSelected((current) => current?.id === job.id ? null : current);
      setConfirmingDelete(null);
      setNotice(`${job.job_number} permanently deleted.`);
    } catch (cause) {
      console.error("Cancelled Job permanent deletion failed", cause);
      setError(message(cause, "The Cancelled Job could not be permanently deleted."));
    } finally {
      setBusy(null);
    }
  }
  const availableRows = useMemo(() => rows.filter((job) => job.archived_at === null && job.status !== "Archived"), [rows]);
  const filtered = useMemo(
    () =>
      availableRows
        .filter((j) => {
          const hay = [
            j.job_number,
            j.client_name,
            j.property_name,
            j.service_name,
            j.assigned_employee_name,
            j.assigned_crew_name,
            j.crew_lead_name,
            ...j.assigned_team,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          const date = j.scheduled_date;
          const today = localDateKey(new Date());
          const scheduleMatch =
            schedule === "All" ||
            (schedule === "Scheduled" && Boolean(date)) ||
            (schedule === "Unscheduled" && !date) ||
            (schedule === "Upcoming" && Boolean(date && date >= today)) ||
            (schedule === "Past" && Boolean(date && date < today));
          return (
            (!search || hay.includes(search.toLowerCase())) &&
            (status === "All" || j.status === status) &&
            (division === "All" || j.division === division) &&
            (crew === "All" || (crew === "Unassigned" && !j.assigned_crew_id && !j.assigned_employee_id) || (crew.startsWith("crew:") && j.assigned_crew_id === crew.slice(5)) || (crew.startsWith("employee:") && j.assigned_employee_id === crew.slice(9))) &&
            scheduleMatch
          );
        })
        .sort(compareSchedule),
    [availableRows, crew, division, schedule, search, status],
  );
  const scheduledGroups = useMemo(() => groupScheduledJobs(filtered), [filtered]);
  const unscheduled = filtered.filter((job) => !job.scheduled_date && !terminalStatuses.includes(job.status));
  const completed = filtered.filter((job) => job.status === "Completed").sort(compareRecent);
  const cancelled = filtered.filter((job) => job.status === "Cancelled").sort(compareRecent);
  const active = rows.filter((job) => job.archived_at === null && activeStatuses.includes(job.status));
  const metrics = [
    ["Total Jobs", active.length],
    [
      "Ready to Schedule",
      active.filter((j) => j.status === "Ready to Schedule").length,
    ],
    [
      "Scheduled",
      active.filter(
        (j) => j.status === "Scheduled" || j.status === "Crew Assigned",
      ).length,
    ],
    ["In Progress", active.filter((j) => j.status === "In Progress").length],
  ] as const;
  const renderJob = (job: JobWithRelations) => (
    <JobCard
      key={job.id}
      job={job}
      open={() => setSelected(job)}
      timeEntries={timeEntries.filter((entry) => entry.job_id === job.id && !entry.archived_at && entry.entry_type === "Job")}
      employeeId={profile?.employee_id ?? null}
      role={profile?.role ?? null}
      activeCrew={activeCrews.find((crew) => crew.id === job.assigned_crew_id) ?? null}
      activeTechs={equipmentCrewOptions(activeCrews.find((crew) => crew.id === job.assigned_crew_id) ?? null, job)}
      canComplete={hasPermission(profile, "jobs.complete")}
      canDelete={job.status === "Cancelled" && canPermanentlyDelete(profile)}
      busy={busy === job.id}
      requestDelete={() => setConfirmingDelete(job)}
      act={(fn, text, onError, onSuccess) => void mutate(job, fn, text, onError, onSuccess)}
    />
  );
  return (
    <>
      {communication.composer}
      <Header canCreate={hasPermission(profile, "jobs.create")} create={() => setCreating(true)} />
      {canViewOwnJobFeedback(profile) && <MyTeamworkEvents employeeId={profile!.employee_id!} />}
      {canViewOwnJobFeedback(profile) && <MyPerformanceReviews />}
      {notice && <Alert text={notice} success />}
      {error && <Alert text={error} />}
      <section aria-label="Job overview" className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 sm:grid-cols-4 xl:grid-cols-5 mt-3">
        {metrics.map(([label, value]) => (
          <MetricCard key={label} label={label} value={loading ? "—" : value} tone={label === "In Progress" ? "info" : label === "Ready to Schedule" ? "warning" : label === "Scheduled" ? "success" : "brand"} />
        ))}
      </section>
      <SectionCard title="Find jobs" className="mt-3">
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-5">
          <input
            className="col-span-2 min-h-9 min-w-0 rounded-md border border-[var(--border)] bg-[var(--input-background)] px-2 text-xs sm:col-span-1"
            aria-label="Search jobs"
            placeholder="Search jobs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            value={status}
            set={(v) => setStatus(v as typeof status)}
            options={["All", ...JOB_STATUSES.filter((item) => item !== "Archived")]}
            labels={new Map([["All","All statuses"]])} compact
          />
          <Select
            value={division}
            set={setDivision}
            options={["All", "Residential", "Commercial"]}
            labels={new Map([["All","All divisions"]])} compact
          />
          <Select
            value={crew}
            set={setCrew}
            options={["All","Unassigned",...activeTechs.map(candidate=>`employee:${candidate.employee_id}`), ...activeCrews.map((candidate) => `crew:${candidate.id}`)]}
            compact labels={new Map<string,string>([["All","All workers"],["Unassigned","Unassigned"],...activeTechs.map(candidate=>[`employee:${candidate.employee_id}`,candidate.display_name] as [string,string]),...activeCrews.map(candidate=>[`crew:${candidate.id}`,candidate.crew_name] as [string,string])])}
          />
          <Select
            value={schedule}
            set={(v) => setSchedule(v as ScheduleFilter)}
            options={["All", "Scheduled", "Unscheduled", "Upcoming", "Past"]}
            labels={new Map([["All","All schedules"]])} compact
          />
        </div>
      </SectionCard>
      {loading ? (
        <div className="mt-6 h-64 animate-pulse rounded-2xl bg-neutral-200" />
      ) : (
        <div className="mt-3 space-y-3 pb-5">
          {scheduledGroups.map(([date, jobs]) => (
            <JobSection key={date} title={dateHeading(date)} count={jobs.length} jobs={jobs} renderJob={renderJob} />
          ))}
          <JobSection title="Unscheduled" count={unscheduled.length} jobs={unscheduled} renderJob={renderJob} muted />
          <JobSection title="Completed" count={completed.length} jobs={completed} renderJob={renderJob} muted />
          <JobSection title="Cancelled" count={cancelled.length} jobs={cancelled} renderJob={renderJob} muted />
          {filtered.length === 0 && <div className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-neutral-500">No jobs match the current filters.</div>}
        </div>
      )}
      {selected && (
        <JobModal
          job={selected}
          busy={busy === selected.id}
          close={() => setSelected(null)}
          mutate={(fn, text, onError, onSuccess) => void mutate(selected, fn, text, onError, onSuccess)}
          canEdit={hasPermission(profile, "jobs.edit")}
          canSchedule={hasPermission(profile, "jobs.schedule")}
          canArchive={hasPermission(profile, "jobs.archive")}
          canComplete={hasPermission(profile, "jobs.complete")}
          canClock={Boolean(profile && ["Master Admin", "Administrator", "Manager", "Crew Lead", "Scrub Technician"].includes(profile.role))}
          employeeId={profile?.employee_id ?? null}
          role={profile?.role ?? null}
          activeCrew={activeCrews.find((crew) => crew.id === selected.assigned_crew_id) ?? null}
          activeTechs={equipmentCrewOptions(activeCrews.find((crew) => crew.id === selected.assigned_crew_id) ?? null, selected)}
          canDeletePhotos={Boolean(profile && ["Master Admin", "Administrator", "Manager"].includes(profile.role))}
        />
      )}
      {creating && <DirectJobModal close={() => setCreating(false)} created={async (job) => { void communication.expose(job, "service_scheduled"); setCreating(false); await load(); setNotice("Job created successfully."); }} />}
      {confirmingDelete && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-[#07190a]/70 p-5">
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-cancelled-job-title" className="w-full max-w-lg rounded-2xl bg-white p-6">
            <h2 id="delete-cancelled-job-title" className="text-xl font-extrabold text-red-800">Permanently delete this Cancelled Job?</h2>
            <p className="mt-3 text-sm text-neutral-700">This deletion cannot be undone. Jobs with invoice, payment, service, time, mileage, expense, or other protected history will be retained.</p>
            <p className="mt-3 rounded-xl bg-red-50 p-3 font-bold text-red-800">{confirmingDelete.job_number} — {confirmingDelete.client_name || "Unnamed client"}</p>
            <div className="mt-6 flex justify-end gap-2">
              <button className={secondary} onClick={() => setConfirmingDelete(null)}>Cancel</button>
              <button disabled={busy === confirmingDelete.id} className={danger} onClick={() => void removeCancelledJob(confirmingDelete)}>Confirm Permanent Delete</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
type JobAction = (fn: () => Promise<unknown>, text: string | ((result: unknown) => string), onError?: (detail: string) => void, onSuccess?: () => void) => void;
function JobCard({ job, open, timeEntries, employeeId, role, activeCrew, activeTechs, canComplete, canDelete, busy, requestDelete, act }: { job: JobWithRelations; open: () => void; timeEntries: TimeEntryWithRelations[]; employeeId: string | null; role: string | null; activeCrew: CrewWithRelations | null; activeTechs: EligibleJobTech[]; canComplete: boolean; canDelete: boolean; busy: boolean; requestDelete: () => void; act: JobAction }) {
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [showPresence, setShowPresence] = useState(false);
  const activeCrewLeadId = job.assigned_crew_lead_id ?? activeCrew?.crew_lead_id ?? null;
  const activeEntries = timeEntries.filter((entry) => entry.status === "Open" && !entry.clock_out);
  const currentEntry = employeeId ? activeEntries.find((entry) => entry.employee_id === employeeId) ?? null : null;
  const eligibility = jobLifecycleEligibility(job, employeeId, role, activeCrewLeadId);
  const canCardComplete = job.status === "In Progress" && canComplete;
  const canCardEndJob = canComplete;
  const lifecycleAct = (fn: () => Promise<unknown>, text: string, onSuccess?: () => void) => { setLifecycleError(null); act(fn, text, setLifecycleError, onSuccess); };
  const content = (
    <>
    <div className="mb-2 flex items-center justify-between gap-2" data-testid="job-service-time-row">
      <p className="text-base font-extrabold text-[#143d1a]">{formatJobTime(job.start_time)}</p>
      {!["Completed", "Cancelled", "Archived"].includes(job.status) && <OnMyWayButton job={job} employeeId={employeeId} role={role} compact />}
    </div>
    <div className="grid gap-2 text-left sm:grid-cols-[minmax(0,1.4fr)_minmax(10rem,1fr)] lg:grid-cols-[minmax(0,1.4fr)_minmax(10rem,1fr)_auto] md:items-start">
      <div className="min-w-0">
        <h3 className="text-lg font-extrabold leading-tight text-[#143d1a]"><button type="button" onClick={open} className="text-left underline-offset-2 hover:underline focus-visible:underline" aria-label={`View job ${job.job_number}`}>{job.client_name || "Unnamed client"}</button></h3>
        <p className="mt-1 text-[10px] font-medium tracking-wide text-neutral-500">{job.job_number}</p>
        <p className="mt-0.5 text-sm text-neutral-600">{job.property_name || "Property not specified"}</p>
        {(job.service_address || job.property) && (
          <p className="mt-0.5 text-sm text-neutral-600">{job.service_address || formatJobServiceAddress(job.property)}</p>
        )}
        <p className="mt-1 text-xs font-bold text-[#143d1a]">{job.service_name || "Service not specified"}</p>
        <p className="mt-1 text-xs font-semibold text-[#143d1a]">{jobBedBathLabel(job.property)}</p>
      </div>
      <div className="text-sm text-neutral-600">
        <p><span className="font-bold text-neutral-800">Assigned Worker:</span> {jobAssignmentLabel(job)}</p>
        {job.assigned_crew_id&&<p className="mt-1"><span className="font-bold text-neutral-800">Lead:</span> {job.crew_lead_name || "Not assigned"}</p>}
        <p className="mt-1 text-xs">{job.financials_available === false ? "Price restricted" : money(job.price)}</p>
      </div>
      <div className="flex flex-wrap gap-2 md:max-w-40 md:justify-end">
        <span className="rounded-full bg-[#edf4ec] px-2.5 py-1 text-[10px] font-bold text-[#143d1a]">{job.division}</span>
        <StatusBadge status={job.status} label={displayJobStatus(job.status)} />
      </div>
    </div>
    <div className="text-left">
      {job.status === "In Progress" && <JobCardActiveTime job={job} entries={timeEntries} />}
      {job.status === "Completed" && <JobCardCompletedTime job={job} entries={timeEntries} />}
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#143d1a]/15 pt-2">
      {job.assigned_crew_id && employeeId === activeCrewLeadId && eligibility.showStart && <JobCardGpsRegistration jobId={job.id} onRegistered={open} />}
      {eligibility.showStart && <button type="button" disabled={busy} onClick={() => { if (job.assigned_crew_id) { setLifecycleError(null); setShowPresence(true); return; } lifecycleAct(async () => { const startedJob = await startOperationalJob(job.id); await joinJob(job.id); return { communicationEvent: "team_arrived" as const, job: startedJob }; }, "Job started. You were automatically joined to the Job."); }} className={`${primary} min-w-32`}>START JOB</button>}
      {eligibility.canJoin && <button type="button" disabled={busy || Boolean(currentEntry)} onClick={() => lifecycleAct(() => joinJob(job.id), "You joined the Job.")} className={`${currentEntry ? joined : primary} min-w-32`}>{currentEntry ? "ALREADY JOINED" : "JOIN JOB"}</button>}
      {lifecycleError && <p role="alert" className="w-full rounded-lg bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{lifecycleError}</p>}
      {canCardComplete && <button type="button" disabled={busy} onClick={() => lifecycleAct(() => completeInProgressJob(job.id), "Job ended by supervisor.")} className={`${primary} min-w-32`}>END JOB</button>}
      {lifecycleError === "Upload finished-job photos before ending this job." && <button type="button" onClick={open} className={secondary}>UPLOAD FINISHED PHOTOS</button>}
      {job.status === "In Progress" && canCardEndJob && activeEntries.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-center text-xs font-bold text-amber-800">END JOB will stop payroll for all {activeEntries.length} joined crew {activeEntries.length === 1 ? "member" : "members"}.</p>}
      <button type="button" onClick={open} className={secondary}>MANAGE JOB</button>
      {job.assigned_crew_id && employeeId===activeCrewLeadId && !["Completed", "Cancelled", "Archived"].includes(job.status) && <div className="w-full"><EquipmentAssignmentControl jobId={job.id} crewLeadId={activeCrewLeadId} employeeId={employeeId} role={role} techs={activeTechs} disabled={busy} /></div>}
      {!job.assigned_crew_id && job.assigned_employee_id === employeeId && !["Completed", "Cancelled", "Archived"].includes(job.status) && <div className="w-full"><EquipmentReadinessChecklist jobId={job.id} disabled={busy} /></div>}
      {job.status === "In Progress" && currentEntry && <div className="w-full"><EquipmentClearanceChecklist jobId={job.id} checkpoint="End Job" /></div>}
      {["Master Admin","Administrator","Manager"].includes(role ?? "") && job.status === "In Progress" && <div className="w-full"><EquipmentExceptionResolution jobId={job.id} /></div>}
      {canDelete && <button type="button" disabled={busy} onClick={requestDelete} className={danger}>PERMANENTLY DELETE</button>}
    </div>
    </>
  );
  const card = job.status === "Completed"
    ? <JobInvoiceAction jobId={job.id}>{content}</JobInvoiceAction>
    : <article className="mb-2 rounded-xl border-2 border-[#143d1a]/20 bg-white p-3 shadow-sm">{content}</article>;
  return <>
    {card}
    {showPresence && activeCrew && <CrewPresenceModal
      job={job}
      crew={activeCrew}
      techs={activeTechs}
      busy={busy}
      close={() => setShowPresence(false)}
     start={(presence) => {
  lifecycleAct(
    async () => ({
      communicationEvent: "team_arrived" as const,
      job: await startOperationalJobWithPresence(job.id, presence),
    }),
    "Job started. Present crew members were clocked in.",
    () => setShowPresence(false),
  );
}}
    />}
  </>;
}

function equipmentCrewOptions(crew:CrewWithRelations|null,job:JobWithRelations):EligibleJobTech[]{
  if(!crew)return [];
  const rows=new Map<string,EligibleJobTech>();
  if(crew.crew_lead)rows.set(crew.crew_lead.id,{employee_id:crew.crew_lead.id,display_name:crew.crew_lead.preferred_name||`${crew.crew_lead.first_name} ${crew.crew_lead.last_name}`.trim(),operational_role:"Crew Lead"});
  for(const tech of job.job_technicians??[]) rows.set(tech.employee_id,tech);
  return [...rows.values()];
}
function JobCardActiveTime({ job, entries }: { job: JobWithRelations; entries: TimeEntryWithRelations[] }) {
  const [now, setNow] = useState<number | null>(null);
  const [burn, setBurn] = useState<JobLiveLaborBurn | null>(null);
  const [burnUnavailable, setBurnUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      setNow(Date.now());
      try {
        const next = await getJobLiveLaborBurn(job.id);
        if (active) { setBurn(next); setBurnUnavailable(false); }
      } catch {
        if (active) setBurnUnavailable(true);
      }
    };
    void refresh();
    const id = window.setInterval(() => void refresh(), 30_000);
    return () => { active = false; window.clearInterval(id); };
  }, [job.id]);
  const active = entries.filter((entry) => entry.status === "Open" && !entry.clock_out);
  const startedAt = job.operational_started_at;
  return <div className={`mt-3 rounded-lg p-2 text-xs font-bold ${active.length ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}><p>IN PROGRESS · {active.length ? `${active.length} ${active.length === 1 ? "Tech" : "Techs"} On Job` : "No Techs On Job"}</p>{startedAt ? <><p className="mt-1 font-medium">Started {displayTime(startedAt)}</p><p className="font-medium">Elapsed {shortDuration((now ?? Date.parse(startedAt)) - Date.parse(startedAt))}</p></> : <p className="mt-1 font-medium">Operational start unavailable</p>}{burn && <div className="mt-2 border-t border-current/20 pt-2 font-medium"><p className="font-bold">Labor: {burn.live_performance_labor_hours.toFixed(1)} / {burn.effective_labor_hours === null ? "Unavailable" : burn.effective_labor_hours.toFixed(1)} hrs</p><p>{burn.labor_burn_percent === null ? "Labor budget unavailable" : `${burn.labor_burn_percent.toFixed(0)}% of labor budget · ${laborBurnLabel(burn.current_threshold)}`}</p><p className="mt-1 text-[10px]">Operational labor target only. Complete the work safely and to StudioScrubz quality standards.</p></div>}{burnUnavailable && !burn && <p className="mt-2 border-t border-current/20 pt-2 font-medium">Live labor target unavailable.</p>}</div>;
}
function laborBurnLabel(threshold: JobLiveLaborBurn["current_threshold"]){if(threshold===110)return"Labor budget exceeded";if(threshold===100)return"Labor budget reached";if(threshold===90)return"Labor budget nearly reached";if(threshold===75)return"Approaching labor budget";return"Within labor budget"}
function JobCardCompletedTime({ job, entries }: { job: JobWithRelations; entries: TimeEntryWithRelations[] }) {
  const completedEntries = entries.filter((entry) => ["Completed", "Approved"].includes(entry.status) && Boolean(entry.clock_out));
  const totalLabor = completedEntries.reduce((sum, entry) => sum + Number(entry.total_hours || 0), 0);
  const actualDuration = job.operational_started_at && job.operational_ended_at ? shortDuration(Date.parse(job.operational_ended_at) - Date.parse(job.operational_started_at)) : "—";
  return <div className="mt-3 rounded-lg bg-[#f6f8f5] p-2 text-xs text-neutral-700"><p className="font-extrabold text-[#143d1a]">COMPLETED</p><p className="mt-1">{job.operational_started_at ? `Started ${displayTime(job.operational_started_at)}` : "Start time unavailable"}</p><p>{job.operational_ended_at ? `Ended ${displayTime(job.operational_ended_at)}` : "End time unavailable"}</p><p className="mt-1">Actual {actualDuration} · Total labor {shortDuration(totalLabor * 3_600_000)}</p></div>;
}
function JobModal({
  job,
  busy,
  close,
  mutate,
  canEdit,
  canSchedule,
  canArchive,
  canComplete,
  canClock,
  employeeId,
  role,
  activeCrew,
  activeTechs,
  canDeletePhotos,
}: {
  job: JobWithRelations;
  busy: boolean;
  close: () => void;
  mutate: JobAction;
  canEdit: boolean;
  canSchedule: boolean;
  canArchive: boolean;
  canComplete: boolean;
  canClock: boolean;
  employeeId: string | null;
  role: string | null;
  activeCrew: CrewWithRelations | null;
  activeTechs: EligibleJobTech[];
  canDeletePhotos: boolean;
}) {
  const [date, setDate] = useState(job.scheduled_date ?? "");
  const [time, setTime] = useState(job.start_time?.slice(0, 5) ?? "");
  const [duration, setDuration] = useState(job.estimated_duration ?? 0);
  const [crews, setCrews] = useState<CrewWithRelations[]>([]);
  const initialTarget=jobWorkerTarget(job);
  const [assignmentKind,setAssignmentKind]=useState<JobAssignmentKind>(initialTarget.kind);
  const [employeeIdTarget,setEmployeeIdTarget]=useState(initialTarget.kind==="individual"?initialTarget.employeeId:"");
  const [crewId, setCrewId] = useState(initialTarget.kind==="crew"?initialTarget.crewId:"");
  const [techs,setTechs]=useState<EligibleJobTech[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [clock, setClock] = useState<Awaited<ReturnType<typeof getCurrentJobClockState>> | null>(null);
  const [clockError, setClockError] = useState<string | null>(null);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [finishedPhotoCount, setFinishedPhotoCount] = useState<number | null>(null);
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [photosExpanded, setPhotosExpanded] = useState(false);
  const [hasFinishedPhoto, setHasFinishedPhoto] = useState<boolean | null>(null);
  const [showPresence, setShowPresence] = useState(false);
  const [confirmingRestore, setConfirmingRestore] = useState(false);
  const activeCrewLeadId = job.assigned_crew_lead_id ?? activeCrew?.crew_lead_id ?? null;
  const [tab, setTab] = useState<"Overview" | "Scope" | "Discoveries" | "Changes" | "Timeline">("Overview");
  const [changePrefill, setChangePrefill] = useState<VisibleFieldDiscovery | null>(null);
  const [discoveryPrefill, setDiscoveryPrefill] = useState<string | null>(null);
  async function refreshClock() {
    if (!canClock && !canComplete) { setClock(null); return; }
    try { setClock(await getCurrentJobClockState(job.id)); setClockError(null); }
    catch (cause) { console.error("Job clock state load failed", cause); setClockError(message(cause, "Time clock state could not be loaded.")); }
  }
  useEffect(() => {
    if (!canClock && !canComplete) return;
    let active = true;
    void getCurrentJobClockState(job.id)
      .then((next) => { if (active) { setClock(next); setClockError(null); } })
      .catch((cause: unknown) => { if (active) { console.error("Job clock state load failed", cause); setClockError(message(cause, "Time clock state could not be loaded.")); } });
    return () => { active = false; };
  }, [job.id, job.status, canClock, canComplete]);
  useOperationalRealtime(["time_entries"], refreshClock);
  useEffect(() => {
    void Promise.all([getActiveCrews(),getEligibleJobTechs()])
      .then(([nextCrews,nextTechs])=>{setCrews(nextCrews);setTechs(nextTechs)})
      .catch((x: unknown) => {
        console.error("Crew load failed", x);
        setWarning("Active crews could not be loaded.");
      });
  }, []);
  function status(next: JobStatus) {
    if (next === "Scheduled" && !job.scheduled_date) return;
    mutate(() => updateJobStatus(job.id, next), `Job moved to ${next}.`, undefined, close);
  }
  function requestTimeOffOverrideReason(cause: unknown) {
    const detail = message(cause, "The Job could not be saved.");
    if (!detail.toLowerCase().includes("approved time off")) throw cause;
    const reason = window.prompt("Explain why scheduling over approved time off is necessary (minimum 10 characters):")?.trim() ?? "";
    if (reason.length < 10) throw new Error("A management override reason of at least 10 characters is required.");
    return reason;
  }
  async function saveSchedule() {
    try {
      return await scheduleJob(job.id, date, time, duration || null, job.status);
    } catch (cause) {
      return scheduleJob(job.id, date, time, duration || null, job.status, requestTimeOffOverrideReason(cause));
    }
  }
  async function assign() {
    const target:JobWorkerTarget=assignmentKind==="individual"?{kind:"individual",employeeId:employeeIdTarget}:assignmentKind==="crew"?{kind:"crew",crewId}:{kind:"unassigned"};
    const conflicts = assignmentKind==="crew"&&crewId?await getCrewConflicts(job.id,crewId,date,time||null):assignmentKind==="individual"&&employeeIdTarget?await findIndividualTechConflicts(job.id,employeeIdTarget,date,time,duration):[];
    setWarning(
      conflicts.length
        ? "This worker may already be assigned during this time."
        : null,
    );
    try {
      await assignJobWorker(job.id,target);
    } catch (cause) {
      await assignJobWorker(job.id,target,requestTimeOffOverrideReason(cause));
    }
  }
  const assignedCrew = crews.find(crew => crew.id === job.assigned_crew_id) ?? activeCrew;
  const assignedLeadName = job.crew_lead_name || (assignedCrew?.crew_lead ? employeeName(assignedCrew.crew_lead) : null);
  const assignmentSummary = job.assigned_crew_id
    ? [assignedCrew?.crew_name || job.assigned_crew_name || "Assigned crew", assignedLeadName ? assignedLeadName + " (Lead)" : "Lead not assigned"].join(" · ")
    : job.assigned_employee_name || "Unassigned";
  const assignedTeam = job.assigned_crew_id
    ? Array.from(new Set([assignedLeadName ? assignedLeadName + " (Lead)" : "", ...(job.job_technicians??[]).map(tech => tech.display_name)].filter(Boolean))).join(" · ")
    : job.assigned_team.join(" · ") || job.assigned_employee_name || "Unassigned";
  const notes = [["Access instructions", job.access_instructions], ["Internal notes", job.internal_notes]].filter((row): row is [string, string] => Boolean(row[1]?.trim()));
  const scheduleSummary = [job.scheduled_date ? new Date(job.scheduled_date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Not scheduled", job.start_time ? new Date("2000-01-01T" + job.start_time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "", job.estimated_duration ? job.estimated_duration + (job.estimated_duration === 1 ? " hour" : " hours") : ""].filter(Boolean).join(" · ");
  const eligibility = jobLifecycleEligibility(job, employeeId, role, activeCrewLeadId);
  const canSupervisorComplete = canComplete;
  const showLifecycle = ["Scheduled", "Crew Assigned", "In Progress"].includes(job.status)
    && (eligibility.showStart || (canClock && eligibility.canJoin) || (job.status === "In Progress" && canSupervisorComplete));
  const lifecycleAct = (fn: () => Promise<unknown>, text: string, onSuccess?: () => void) => { setLifecycleError(null); mutate(fn, text, setLifecycleError, onSuccess); };
  return (
    <Modal title={job.client_name || "Unnamed client"} close={close}>
      <p className="-mt-3 mb-3 text-xs font-medium tracking-wide text-neutral-500">{job.job_number} · {job.status}</p>
      <div className="mb-3 flex min-w-0 gap-1 overflow-x-auto border-b border-neutral-200" role="tablist" aria-label="Job details">
        {(["Overview", "Scope", "Discoveries", "Changes", "Timeline"] as const).map((item) => (
          <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`shrink-0 border-b-2 px-2 py-2 text-sm font-bold ${tab === item ? "border-[#9a7a17] text-[#143d1a]" : "border-transparent text-neutral-500"}`}>{item}</button>
        ))}
      </div>
      {tab === "Overview" ? <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
      <section
        aria-label="Service and property details"
        data-testid="manage-job-service-property"
        className="min-w-0 rounded-lg border border-[#143d1a]/15 bg-white p-3"
      >
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <Details
          title="Property"
          testId="manage-job-property-details"
          rows={[
            ["Client", job.client_name || "—"],
            ["Property", job.property_name || "—"],
            ["Bedrooms", job.property?.bedrooms == null ? "Not recorded" : String(job.property.bedrooms)],
            ["Bathrooms", job.property?.bathrooms == null ? "Not recorded" : String(job.property.bathrooms)],
            ["Service address", job.service_address || formatJobServiceAddress(job.property) || "—"],
            ["Proposal", job.proposal?.proposal_number ?? "—"],
            ["Estimate", job.estimate_id || "—"],
            ["Walkthrough", job.walkthrough_id || "—"],
          ]}
        />
        <Details
          title="Service"
          testId="manage-job-service-details"
          rows={[
            ["Service", job.service_name || "—"],
            ["Frequency", job.frequency],
            ["Division", job.division],
            ["Price", job.financials_available === false ? "Restricted" : money(job.price)],
            ["Labor Hours", String(job.labor_hours)],
            ["Recommended Crew", String(job.recommended_crew_size)],
          ]}
        />
      </div>
      {((job.contracted_addons??job.pricing_snapshot?.addons)?.length??0)>0?<><h3 className="mt-3 text-sm font-extrabold text-[#143d1a]">Purchased Add-Ons</h3><ul className="mt-1.5 list-disc pl-5 text-sm">{(job.contracted_addons??job.pricing_snapshot!.addons).map((item)=><li key={item.id}>{item.pricingType==="Per Unit"?`${item.label} — ${item.quantity} ${item.unitName}${item.quantity===1?"":"s"}`:item.label}</li>)}</ul></>:(job.proposal?.result.adjustments??[]).length>0&&<><h3 className="mt-3 text-sm font-extrabold text-[#143d1a]">Purchased Add-Ons</h3><ul className="mt-1.5 list-disc pl-5 text-sm">{(job.proposal?.result.adjustments??[]).map((item)=><li key={item.id}>{item.label}</li>)}</ul></>}
      <JobWorkScope key={job.id} job={job} openScope={() => setTab("Scope")} />
      </section>
      <CompactJobSection title="Schedule" subtitle={scheduleSummary} actionLabel={canSchedule ? "Edit Schedule" : "Details"}>
      {canSchedule && !["Completed", "Cancelled", "Archived"].includes(job.status) && <section className="mt-2 grid gap-2 sm:grid-cols-3">
        <Field label="Scheduled Date" type="date" value={date} set={setDate} />
        <Field label="Start Time" type="time" value={time} set={setTime} />
        <Field
          label="Estimated Duration"
          type="number"
          value={String(duration)}
          set={(v) => setDuration(Number(v))}
        />
        <button
          disabled={busy}
          onClick={() =>
            mutate(
              () =>
                saveSchedule(),
              "Schedule saved.",
              undefined,
              close,
            )
          }
          className={primary}
        >
          Save Schedule
        </button>
      </section>}
      {(!canSchedule || ["Completed", "Cancelled", "Archived"].includes(job.status)) && <p className="text-sm">{scheduleSummary}</p>}
      </CompactJobSection>
      <CompactJobSection title={job.assigned_crew_id ? "Assigned Crew" : "Worker Assignment"} subtitle={assignmentSummary} actionLabel={canSchedule ? "Edit Assignment" : "Details"}>
      {assignedCrew?.technician_capacity != null && (
        <p className="mb-2 text-xs text-neutral-600"><strong>Technician slots:</strong> {assignedCrew.technician_capacity}</p>
      )}
      {job.assigned_crew_id && (role === "Master Admin" || (employeeId && employeeId === activeCrewLeadId)) && ['Ready to Schedule','Scheduled','Crew Assigned'].includes(job.status) && <JobCrewTechnicianPicker key={job.id} jobId={job.id} leadEmployeeId={activeCrewLeadId ?? ""} capacity={assignedCrew?.technician_capacity ?? 4} onSaved={()=>mutate(async()=>{},"Job technicians saved.")} />}
      <p className="mb-2 text-xs text-neutral-600"><strong>Assigned Team:</strong> {assignedTeam}</p>
      {canSchedule && (job.status === "Ready to Schedule" ||
        job.status === "Scheduled" ||
        job.status === "Crew Assigned") && (
        <section className="mt-3">
          <label className="text-sm font-bold">
            Worker Target
            <select
              className={`${input} mt-2`}
              value={assignmentKind}
              onChange={(e) => {setAssignmentKind(e.target.value as JobAssignmentKind);setEmployeeIdTarget("");setCrewId("")}}
            >
              <option value="unassigned">Unassigned</option><option value="individual">Individual Tech</option><option value="crew">Crew</option>
            </select>
          </label>
          {assignmentKind==="individual"&&<label className="mt-3 block text-sm font-bold">Individual Tech<select className={`${input} mt-2`} aria-label="Individual Tech" value={employeeIdTarget} onChange={e=>setEmployeeIdTarget(e.target.value)}><option value="">Select active Tech</option>{techs.map(t=><option key={t.employee_id} value={t.employee_id}>{t.display_name} — {t.operational_role}</option>)}</select></label>}
          {assignmentKind==="crew"&&<label className="mt-3 block text-sm font-bold">Crew<select className={`${input} mt-2`} value={crewId} onChange={e=>setCrewId(e.target.value)}><option value="">Select active Crew</option>{crews.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.crew_name}
                </option>
              ))}</select></label>}
          {warning && (
            <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm font-bold text-amber-800">
              {warning}
            </p>
          )}
          <button
            disabled={busy || (assignmentKind==="crew"&&!crewId) || (assignmentKind==="individual"&&!employeeIdTarget)}
            onClick={() => mutate(assign, "Worker assignment saved.", undefined, close)}
            className={`${primary} mt-3`}
          >
            Save Assignment
          </button>
        </section>
      )}
      </CompactJobSection>
      <CompactJobSection title="Job Notes" subtitle={notes.length ? notes.length + (notes.length === 1 ? " note" : " notes") : "No notes"}>
        {notes.length ? <dl className="space-y-2 text-sm">{notes.map(([label, value]) => <div key={label}><dt className="text-xs text-neutral-500">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd></div>)}</dl> : <p className="text-sm text-neutral-500">No job notes.</p>}
        {job.completed_at && <p className="mt-2 text-xs text-neutral-600">Completed {new Date(job.completed_at).toLocaleString()}</p>}
      </CompactJobSection>
      <div>
      <CompactJobSection title="Finished Photos" subtitle={photoLoadError ? "Photos unavailable · Required" : finishedPhotoCount === null ? "Loading photos… · Required" : finishedPhotoCount + " uploaded · " + (finishedPhotoCount ? "Requirement met" : "Required")} open={photosExpanded} onOpenChange={setPhotosExpanded}>
      <div id="finished-job-photos">
        <PhotoUploader recordType="jobs" recordId={job.id} categories={jobPhotoCategories} canDelete={canDeletePhotos} title="Finished Photos & Job Documentation" compact featuredCategory="After" featuredTitle="Finished Photos" cameraLabel="Take Finished Photo" libraryLabel="Upload Finished Photos" uploadLabel="Save Finished / Job Photos" onPhotosLoadError={() => setPhotoLoadError(true)} onPhotosChanged={(photos) => { setHasFinishedPhoto(photos.some((photo) => photo.category === "After")); setFinishedPhotoCount(photos.filter(photo => photo.category === "After").length); setPhotoLoadError(false); }} />
      </div>
      </CompactJobSection>
      {job.status === "In Progress" && hasFinishedPhoto !== true && <button type="button" onClick={() => setPhotosExpanded(true)} className="mt-2 min-h-11 w-full rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-950">{photoLoadError ? "Open Photos — check required finished photos" : "Add Finished Photos — required before END JOB"}</button>}
      </div>
      <JobsiteGpsVerification
        key={`${job.id}:${job.property_id}`}
        jobId={job.id}
        crewLeadId={activeCrewLeadId}
        propertyId={job.property_id}
        employeeId={employeeId}
        management={["Master Admin", "Administrator", "Manager"].includes(role ?? "")}
        isAssignedCrewLead={Boolean(employeeId && activeCrewLeadId === employeeId)}
        assigned={Boolean(employeeId && (job.assigned_employee_id === employeeId
          || (job.assigned_crew_id && (
            (crews.find(c => c.id === job.assigned_crew_id)?.crew_lead_id ?? activeCrew?.crew_lead_id) === employeeId
            || job.job_technicians?.some(m => m.employee_id === employeeId)
          ))))}
        assignedEmployees={Array.from(new Set([
          ...(job.assigned_employee_id ? [job.assigned_employee_id] : []),
          ...(job.assigned_crew_id ? [
            ...[crews.find(c => c.id === job.assigned_crew_id)?.crew_lead_id].filter((id): id is string => Boolean(id)),
            ...(job.job_technicians?.map(m => m.employee_id) ?? []),
          ] : []),
        ])).map(id => ({ id, name: activeTechs.find(e => e.employee_id === id)?.display_name ?? id }))}
      />
      <JobMileageSummary jobId={job.id} compact><OnMyWayButton job={job} employeeId={employeeId} role={role} /></JobMileageSummary>
      <JobTimeSummary job={job} compact>
        {job.financials_available !== false && <JobLaborSummary jobId={job.id} estimatedHours={job.labor_hours} estimatedCost={Math.max(0, job.price - (job.proposal?.result.estimatedProfit ?? 0))} price={job.price} />}
      </JobTimeSummary>
      <JobCalendarStatus jobId={job.id} />
      {job.assigned_crew_id&&employeeId===activeCrewLeadId&&!['Completed','Cancelled','Archived'].includes(job.status)&&<div className="mt-2"><EquipmentAssignmentControl jobId={job.id} crewLeadId={activeCrewLeadId} employeeId={employeeId} role={role} techs={activeTechs} disabled={busy}/></div>}
      {!job.assigned_crew_id && job.assigned_employee_id === employeeId && !["Completed", "Cancelled", "Archived"].includes(job.status) && <EquipmentReadinessChecklist jobId={job.id} disabled={busy} />}
      <JobEquipmentActions jobId={job.id} />
      {job.status==='In Progress'&&clock?.clockedIn&&<div className="mt-2"><EquipmentClearanceChecklist jobId={job.id} checkpoint="End Job"/></div>}
      {showLifecycle && (
        <section className="mt-2 rounded-lg border border-[#143d1a]/20 bg-[#f6f8f5] p-3">
          <h3 className="font-extrabold text-[#143d1a]">Job Lifecycle</h3>
          {clockError && <p role="alert" className="mt-2 text-sm font-bold text-red-700">{clockError}</p>}
          {eligibility.showStart && <button disabled={busy} className={`${primary} mt-3`} onClick={() => { if (job.assigned_crew_id) { setLifecycleError(null); setShowPresence(true); return; } lifecycleAct(async () => { const startedJob = await startOperationalJob(job.id); await joinJob(job.id); return { communicationEvent: "team_arrived" as const, job: startedJob }; }, "Job started. You were automatically joined to the Job.", close); }}>START JOB</button>}
          {canClock && eligibility.canJoin && !clockError && (
            <>
              <button
                disabled={busy || clock === null || Boolean(clock?.clockedIn)}
                className={`${clock?.clockedIn ? joined : primary} mt-3`}
                onClick={() => lifecycleAct(() => joinJob(job.id), "You joined the Job.", close)}
              >
                {clock?.clockedIn ? "ALREADY JOINED" : "JOIN JOB"}
              </button>
              {clock?.clockedIn && <p className="mt-2 text-sm text-neutral-700">On Job since {clock.clockedInAt ? new Date(clock.clockedInAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}</p>}
            </>
          )}
          {lifecycleError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-bold text-red-700">{lifecycleError}</p>}
          {job.status === "In Progress" && clock && <p className="mt-2 text-xs text-neutral-500">Crew members currently on Job: {clock.activeWorkerCount}</p>}
          {job.status === "In Progress" && canSupervisorComplete && clock && clock.activeWorkerCount > 0 && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-bold text-amber-800">END JOB will stop payroll for all {clock.activeWorkerCount} joined crew {clock.activeWorkerCount === 1 ? "member" : "members"} at the same time.</p>}
          {job.status === "In Progress" && canSupervisorComplete && hasFinishedPhoto === false && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-bold text-red-700">Upload finished-job photos before ending this job. <a className="underline" href="#finished-job-photos" onClick={() => setPhotosExpanded(true)}>Open the photo uploader.</a></p>}
          {job.status === "In Progress" && canSupervisorComplete && hasFinishedPhoto === null && <p role="status" className="mt-3 text-sm text-neutral-600">Checking finished-job photos…</p>}
          {job.status === "In Progress" && canSupervisorComplete && <button disabled={busy || hasFinishedPhoto !== true} onClick={() => mutate(() => completeInProgressJob(job.id), "Job ended. Payroll stopped for everyone joined, who remain Active on the platform.", undefined, close)} className={`${primary} mt-3`}>END JOB</button>}
        </section>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <ContractServiceRecordAction jobId={job.id} />
        {canEdit && nextStatuses(job.status).filter((next) => next !== "In Progress" && next !== "Completed").map((x) => (
          <button
            key={x}
            disabled={busy}
            onClick={() => status(x)}
            className={secondary}
          >
            {displayJobStatus(x)}
          </button>
        ))}
        {canEdit && !["Cancelled", "Archived"].includes(job.status) && (
          <button
            disabled={busy}
            onClick={() => {
              const note = window.prompt("Cancellation note") ?? "";
              mutate(() => cancelJob(job.id, note), "Job cancelled.", undefined, close);
            }}
            className={secondary}
          >
            Cancel
          </button>
        )}
        {canArchive && job.status === "Cancelled" && !job.archived_at && (
          <button
            disabled={busy}
            onClick={() => setConfirmingRestore(true)}
            className={primary}
          >
            Restore and Reopen
          </button>
        )}
        {canArchive && job.status !== "Archived" && (
          <button
            disabled={busy}
            onClick={() => mutate(() => archiveJob(job.id), "Job archived.", undefined, close)}
            className={secondary}
          >
            Archive
          </button>
        )}
      </div>
      {confirmingRestore && (
        <div className="fixed inset-0 z-[110] grid place-items-center bg-[#07190a]/70 p-5">
          <section role="alertdialog" aria-modal="true" aria-labelledby="restore-cancelled-job-title" className="w-full max-w-lg rounded-2xl bg-white p-6">
            <h2 id="restore-cancelled-job-title" className="text-xl font-extrabold text-[#143d1a]">Restore and reopen this Cancelled Job?</h2>
            <p className="mt-3 text-sm text-neutral-700">The original Job will return to the appropriate scheduling status. Its client, service, pricing, schedule, crew assignment, team snapshot, cancellation history, and other retained records will not be replaced.</p>
            <p className="mt-3 rounded-xl bg-[#edf1eb] p-3 font-bold text-[#143d1a]">{job.job_number} — {job.client_name || "Unnamed client"}</p>
            <p className="mt-3 text-sm text-neutral-600">Calendar synchronization will be queued. No customer communication will be sent by this action.</p>
            <div className="mt-6 flex justify-end gap-2">
              <button className={secondary} onClick={() => setConfirmingRestore(false)}>Cancel</button>
              <button disabled={busy} className={primary} onClick={() => mutate(
                () => restoreNonArchivedCancelledJob(job.id),
                "Job restored and reopened.",
                undefined,
                close,
              )}>Confirm Restore and Reopen</button>
            </div>
          </section>
        </div>
      )}
      {showPresence && activeCrew && <CrewPresenceModal
        job={job}
        crew={activeCrew}
        techs={activeTechs}
        busy={busy}
        close={() => setShowPresence(false)}
       start={(presence) => {
  lifecycleAct(
    async () => ({
      communicationEvent: "team_arrived" as const,
      job: await startOperationalJobWithPresence(job.id, presence),
    }),
    "Job started. Present crew members were clocked in.",
    () => { setShowPresence(false); close(); },
  );
}}
      />}
      </div> : tab === "Scope" ? <JobScopePanel jobId={job.id} recordDiscovery={(question) => { setDiscoveryPrefill(question); setTab("Discoveries"); }} /> : tab === "Discoveries" ? <JobDiscoveriesPanel jobId={job.id} role={role} prefillDescription={discoveryPrefill} clearPrefill={() => setDiscoveryPrefill(null)} createChange={(discovery) => { setChangePrefill(discovery); setTab("Changes"); }} /> : tab === "Changes" ? <JobChangesPanel jobId={job.id} role={role} prefill={changePrefill} clearPrefill={() => setChangePrefill(null)} /> : <JobTimelinePanel jobId={job.id} role={role} />}
    </Modal>
  );
}
type PresenceDraft = {
  status: JobCrewPresenceStatus | "";
  expectedArrivalAt: string;
  reasonCode: string;
  reasonDetail: string;
};

const attendanceReasons = [
  "Approved Time Off",
  "Non-Approved Time Off",
  "Transportation Emergency",
  "Other",
] as const;

function CrewPresenceModal({ job, crew, techs, busy, close, start }: {
  job: JobWithRelations;
  crew: CrewWithRelations;
  techs: EligibleJobTech[];
  busy: boolean;
  close: () => void;
  start: (presence: JobCrewPresenceInput[]) => void;
}) {
  const rosterIds = useMemo(() => {
    const ids = new Set<string>();
    for (const tech of job.job_technicians ?? []) ids.add(tech.employee_id);
    if (crew.crew_lead_id) ids.add(crew.crew_lead_id);
    return [...ids];
  }, [crew, job.job_technicians]);
  const roster = rosterIds.map((id) => techs.find((tech) => tech.employee_id === id)).filter((tech): tech is EligibleJobTech => Boolean(tech));
  const [drafts, setDrafts] = useState<Record<string, PresenceDraft>>(() => Object.fromEntries(rosterIds.map((id) => [id, { status: "", expectedArrivalAt: "", reasonCode: "", reasonDetail: "" }])));
  const [validation, setValidation] = useState<string | null>(null);

  function patch(employeeId: string, next: Partial<PresenceDraft>) {
    setDrafts((current) => ({ ...current, [employeeId]: { ...current[employeeId], ...next } }));
    setValidation(null);
  }

  function submit() {
    if (roster.length !== rosterIds.length) {
      setValidation("The full active crew roster could not be resolved. Refresh Jobs and try again.");
      return;
    }
    const payload: JobCrewPresenceInput[] = [];
    for (const tech of roster) {
      const draft = drafts[tech.employee_id];
      if (!draft?.status) {
        setValidation(`Select a presence status for ${tech.display_name}.`);
        return;
      }
      if (draft.status === "Late" && !draft.expectedArrivalAt) {
        setValidation(`Enter an expected arrival time for ${tech.display_name}.`);
        return;
      }
      if (["Absent", "Excused"].includes(draft.status) && !draft.reasonCode) {
        setValidation(`Select an attendance reason for ${tech.display_name}.`);
        return;
      }
      if (draft.status === "Excused" && draft.reasonCode === "Non-Approved Time Off") {
        setValidation(`Non-Approved Time Off cannot be marked Excused for ${tech.display_name}.`);
        return;
      }
      if (draft.status === "Absent" && ["Approved Time Off", "Transportation Emergency"].includes(draft.reasonCode)) {
        setValidation(`${draft.reasonCode} must be marked Excused for ${tech.display_name}.`);
        return;
      }
      if (draft.reasonCode === "Other" && !draft.reasonDetail.trim()) {
        setValidation(`Explain the Other attendance reason for ${tech.display_name}.`);
        return;
      }
      payload.push({
        employeeId: tech.employee_id,
        status: draft.status,
        expectedArrivalAt: draft.status === "Late" ? new Date(draft.expectedArrivalAt).toISOString() : null,
        reasonCode: ["Absent", "Excused"].includes(draft.status) ? draft.reasonCode || null : null,
        reasonDetail: ["Absent", "Excused"].includes(draft.status) && draft.reasonCode === "Other" ? draft.reasonDetail.trim() : null,
      });
    }
    start(payload);
  }

  return <div className="fixed inset-0 z-[120] grid place-items-center overflow-y-auto bg-[#07190a]/75 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="crew-presence-title" className="my-6 w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="crew-presence-title" className="text-xl font-extrabold text-[#143d1a]">Confirm Crew Presence</h2>
          <p className="mt-1 text-sm text-neutral-600">{job.job_number} · {crew.crew_name}</p>
          <p className="mt-2 text-sm font-bold text-neutral-800">Confirm every assigned active Scrub Tech before starting the Job. Only Present crew members will be clocked in automatically.</p>
        </div>
        <button type="button" disabled={busy} onClick={close} className={secondary}>Close</button>
      </div>
      <div className="mt-5 grid gap-4">
        {roster.map((tech) => {
          const draft = drafts[tech.employee_id];
          return <article key={tech.employee_id} className="rounded-xl border border-neutral-200 p-4">
            <p className="font-extrabold text-neutral-900">{tech.display_name}</p>
            <p className="text-xs text-neutral-500">{tech.operational_role}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(["Present", "Late", "Absent", "Excused"] as const).map((status) => <button key={status} type="button" disabled={busy} onClick={() => patch(tech.employee_id, { status, expectedArrivalAt: status === "Late" ? draft.expectedArrivalAt : "", reasonCode: ["Absent", "Excused"].includes(status) ? draft.reasonCode : "", reasonDetail: ["Absent", "Excused"].includes(status) ? draft.reasonDetail : "" })} className={`rounded-lg border px-3 py-2 text-sm font-bold ${draft.status === status ? "border-[#143d1a] bg-[#143d1a] text-white" : "border-neutral-200 bg-white text-neutral-700"}`}>{status}</button>)}
            </div>
            {draft.status === "Late" && <label className="mt-3 block text-sm font-bold">Expected Arrival<input type="datetime-local" className={`${input} mt-2`} value={draft.expectedArrivalAt} onChange={(event) => patch(tech.employee_id, { expectedArrivalAt: event.target.value })}/></label>}
            {["Absent", "Excused"].includes(draft.status) && <div className="mt-3 grid gap-3">
              <label className="text-sm font-bold">Attendance Reason<select className={`${input} mt-2`} value={draft.reasonCode} onChange={(event) => patch(tech.employee_id, { reasonCode: event.target.value, reasonDetail: event.target.value === "Other" ? draft.reasonDetail : "" })}><option value="">Select reason</option>{attendanceReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}</select></label>
              {draft.reasonCode === "Other" && <label className="text-sm font-bold">Explanation<textarea className={`${input} mt-2 min-h-20 py-2`} value={draft.reasonDetail} onChange={(event) => patch(tech.employee_id, { reasonDetail: event.target.value })} placeholder="Brief attendance explanation"/></label>}
            </div>}
          </article>;
        })}
        {roster.length === 0 && <p className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-800">No active assigned Scrub Techs could be resolved for this crew. Refresh Jobs before starting.</p>}
      </div>
      {validation && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-bold text-red-700">{validation}</p>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" disabled={busy} onClick={close} className={secondary}>Cancel</button>
        <button type="button" disabled={busy || roster.length === 0} onClick={submit} className={primary}>{busy ? "STARTING..." : "CONFIRM & START JOB"}</button>
      </div>
    </section>
  </div>;
}

function JobWorkScope({ job, openScope }: { job: JobWithRelations; openScope: () => void }) {
  const [accepted, setAccepted] = useState<JobScopeItem[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const instructions = job.scope.filter(item => item.text?.trim());
  useEffect(() => {
    let active = true;
    void getJobScopeV1(job.id)
      .then(scope => { if (active) setAccepted(scope.items); })
      .catch(() => { if (active) setUnavailable(true); });
    return () => { active = false; };
  }, [job.id]);

  return <section aria-label="Scope of work" className="rounded-lg border border-[#143d1a]/15 bg-white p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-extrabold text-[#143d1a]">Scope of work</h3>
      <button type="button" onClick={openScope} className="text-sm font-bold text-[#143d1a] underline">View scope details</button>
    </div>
    {!!instructions.length && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
      {instructions.map(item => <li key={item.id} className="whitespace-pre-wrap">{item.text}</li>)}
    </ul>}
    <DirectCustomerServiceScope jobId={job.id}/>
    {!!accepted?.length && <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">
      {accepted.map(item => <li key={item.id}>
        <span className="font-semibold">{item.name}</span>
        {item.quantity != null && <span> · {item.quantity}{item.unit ? ` ${item.unit}` : ""}</span>}
        {item.description && <p className="whitespace-pre-wrap text-neutral-700">{item.description}</p>}
      </li>)}
    </ul>}
    {unavailable ? <p className="mt-2 text-sm text-neutral-600">Accepted scope could not be loaded.</p> :
      accepted === null ? <p className="mt-2 text-sm text-neutral-600">Loading accepted scope…</p> :
      !instructions.length && !accepted.length ? <p className="mt-2 text-sm text-neutral-600">No scope of work has been recorded for this job.</p> : null}
  </section>;
}

function JobScopePanel({ jobId, recordDiscovery }: { jobId: string; recordDiscovery: (question: string) => void }) {
  const [scope, setScope] = useState<JobScopeV1 | null>(null);
  const [loadingScope, setLoadingScope] = useState(true);
  const [scopeError, setScopeError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void getJobScopeV1(jobId)
      .then((next) => { if (active) { setScope(next); setScopeError(null); } })
      .catch((cause: unknown) => { if (active) { console.error("Job Scope V1 load failed", cause); setScopeError("The locked scope could not be loaded."); } })
      .finally(() => { if (active) setLoadingScope(false); });
    return () => { active = false; };
  }, [jobId]);

  if (loadingScope) return <p className="rounded-xl border bg-[#f6f8f5] p-4 text-sm text-neutral-600">Loading locked scope…</p>;
  if (scopeError) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">{scopeError}</p>;
  if (!scope) return null;
  if (!scope.snapshot && scope.items.length === 0) return <section><p className="rounded-xl border bg-[#f6f8f5] p-4 text-sm text-neutral-600">No locked scope snapshot is available for this Job.</p><DirectCustomerServiceScope jobId={jobId}/><ScopeAdvisory jobId={jobId} recordDiscovery={recordDiscovery}/><AuthorizedChanges jobId={jobId}/></section>;

  const groups = scope.items.reduce<Record<string, JobScopeItem[]>>((result, item) => {
    (result[item.item_type] ??= []).push(item);
    return result;
  }, {});
  const groupNames = ["Service", "Scope", "Add-On", ...Object.keys(groups).filter((name) => !["Service", "Scope", "Add-On"].includes(name))];
  const pricing = scope.snapshot?.pricing ?? {};
  const pricingRows = [
    ["Base estimate", pricingNumber(pricing.baseEstimateAmount)],
    ["Additional labor", pricingNumber(pricing.additionalLabor)],
    ["Additional materials", pricingNumber(pricing.additionalMaterials)],
    ["Manual discount", pricingNumber(pricing.manualDiscount)],
    ["Taxes", pricingNumber(pricing.taxes)],
    ["Per-visit total", pricingNumber(pricing.perVisitTotal)],
    ["Monthly total", pricingNumber(pricing.monthlyTotal)],
  ] as const;

  return <section>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-lg font-extrabold text-[#143d1a]">Accepted Scope — V{scope.snapshot?.version ?? 1}</h3>
        <p className="mt-1 text-sm text-neutral-600">This is the scope accepted by the client when the Proposal became the Job.</p>
      </div>
      <span className="rounded-full border border-[#9a7a17]/40 bg-amber-50 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-[#71570c]">Locked</span>
    </div>
    {scope.snapshot && <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-xs text-neutral-500"><span>{scope.snapshot.snapshot_type}</span>{scope.snapshot.accepted_at && <span>Accepted {new Date(scope.snapshot.accepted_at).toLocaleString()}</span>}</div>}
    <DirectCustomerServiceScope jobId={jobId}/>
    <ScopeAdvisory jobId={jobId} recordDiscovery={recordDiscovery} />
    <div className="mt-5 grid gap-4">
      {groupNames.filter((name) => groups[name]?.length).map((name) => <section key={name} className="rounded-xl border border-neutral-200 bg-white p-4">
        <h4 className="font-extrabold text-[#143d1a]">{name}</h4>
        <div className="mt-3 grid gap-3">{groups[name].map((item) => <article key={item.id} className="rounded-lg bg-[#f6f8f5] p-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-bold text-neutral-900">{item.name}</p>{scope.financialsAvailable && item.line_total != null && <p className="font-extrabold text-[#143d1a]">{money(item.line_total)}</p>}</div>
          {item.description && <p className="mt-1 text-neutral-600">{item.description}</p>}
          {(item.quantity !== null || (scope.financialsAvailable && item.unit_price != null)) && <p className="mt-2 text-xs text-neutral-500">{item.quantity !== null && <>Quantity: {item.quantity}{item.unit ? ` ${item.unit}` : ""}</>}{item.quantity !== null && scope.financialsAvailable && item.unit_price != null && " · "}{scope.financialsAvailable && item.unit_price != null && <>Unit price: {money(item.unit_price)}</>}</p>}
        </article>)}</div>
      </section>)}
    </div>
    {scope.financialsAvailable && pricingRows.some(([, value]) => value !== null) && <section className="mt-5 rounded-xl border border-[#143d1a]/20 bg-[#f6f8f5] p-4"><h4 className="font-extrabold text-[#143d1a]">Accepted Pricing</h4><dl className="mt-3 grid gap-2 sm:grid-cols-2">{pricingRows.filter(([, value]) => value !== null).map(([label, value]) => <div key={label} className="flex justify-between gap-4 text-sm"><dt className="text-neutral-600">{label}</dt><dd className="font-bold text-neutral-900">{money(value!)}</dd></div>)}</dl></section>}
    <AuthorizedChanges jobId={jobId} />
    {scope.snapshot?.proposal_notes && <section className="mt-5 rounded-xl border border-neutral-200 bg-white p-4"><h4 className="font-extrabold text-[#143d1a]">Proposal Notes</h4><p className="mt-2 whitespace-pre-wrap text-sm text-neutral-700">{scope.snapshot.proposal_notes}</p></section>}
  </section>;
}
function AuthorizedChanges({jobId}:{jobId:string}){const[changes,setChanges]=useState<VisibleChangeRequest[]|null>(null);useEffect(()=>{let active=true;void getChangeRequestsForJob(jobId).then((rows)=>{if(active)setChanges(rows.filter(row=>row.status==="Approved"))}).catch((cause)=>console.error("Authorized Changes load failed",cause));return()=>{active=false}},[jobId]);if(!changes?.length)return null;return <section className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4"><h4 className="font-extrabold text-green-900">Authorized Changes</h4><div className="mt-3 grid gap-3">{changes.map(change=><article key={change.id} className="rounded-lg bg-white p-3 text-sm"><div className="flex justify-between gap-3"><b className="text-[#143d1a]">{change.change_request_number} — Approved</b>{change.price_impact!=null&&<b>{money(change.price_impact)}</b>}</div><p className="mt-1">{change.title}</p>{change.area&&<p className="text-neutral-500">{change.area}</p>}<p className="text-neutral-500">+{change.time_impact_minutes} minutes</p></article>)}</div></section>}
function ScopeAdvisory({jobId,recordDiscovery}:{jobId:string;recordDiscovery:(question:string)=>void}){const[question,setQuestion]=useState(""),[result,setResult]=useState<ScopeAdvisoryResult|null>(null),[checking,setChecking]=useState(false),[error,setError]=useState<string|null>(null);async function check(){setChecking(true);setError(null);try{setResult(await checkScopeAdvisory(jobId,question))}catch(cause){setResult(null);setError(message(cause,"The scope check could not be completed."))}finally{setChecking(false)}}const needsDiscovery=result?.classification==="Possibly Included"||result?.classification==="Not Clearly Included";return <section className="mt-5 rounded-xl border border-[#d4af37]/40 bg-amber-50/50 p-4"><h4 className="font-extrabold text-[#143d1a]">Was This Included?</h4><p className="mt-1 text-sm text-neutral-600">Describe the work or condition you found and compare it with the locked scope and approved changes.</p><textarea className={`${input} mt-3 min-h-24`} value={question} onChange={event=>setQuestion(event.target.value)} placeholder="Describe the work or condition…"/><button type="button" disabled={checking||question.trim().length<5} onClick={()=>void check()} className={`${primary} mt-3`}>{checking?"Checking…":"Check Scope"}</button>{error&&<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}{result&&<div className="mt-4 rounded-xl border bg-white p-4"><span className={`rounded-full px-3 py-1 text-xs font-extrabold ${result.classification==="Clearly Included"?"bg-green-100 text-green-800":result.classification==="Possibly Included"?"bg-amber-100 text-amber-800":"bg-neutral-200 text-neutral-800"}`}>{result.classification}</span><p className="mt-3 text-sm text-neutral-700">{result.summary}</p>{result.matches.length>0&&<div className="mt-4"><h5 className="text-sm font-extrabold text-[#143d1a]">Relevant matches</h5><div className="mt-2 grid gap-2">{result.matches.map((match,index)=><article key={`${match.sourceType}-${match.sourceId}-${index}`} className="rounded-lg bg-[#f6f8f5] p-3 text-sm"><p className="text-xs font-extrabold uppercase tracking-wide text-[#9a7a17]">{match.sourceType}</p><p className="mt-1 font-bold">{match.title}</p>{match.area&&<p className="text-neutral-500">Area: {match.area}</p>}{match.description&&<p className="mt-1 text-neutral-600">{match.description}</p>}<p className="mt-2 text-xs text-neutral-500">{match.matchReason}</p></article>)}</div></div>}<p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900">{result.advisoryNotice}</p>{needsDiscovery&&<button type="button" className={`${secondary} mt-3`} onClick={()=>recordDiscovery(question.trim())}>Record Field Discovery</button>}</div>}</section>}
function JobDiscoveriesPanel({ jobId, role, prefillDescription, clearPrefill, createChange }: { jobId: string; role: string | null; prefillDescription: string | null; clearPrefill: () => void; createChange: (discovery: VisibleFieldDiscovery) => void }) {
  const [discoveries, setDiscoveries] = useState<VisibleFieldDiscovery[]>([]);
  const [media, setMedia] = useState<Record<string, FieldDiscoveryMediaWithUrl[]>>({});
  const [loadingDiscoveries, setLoadingDiscoveries] = useState(true);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [notice, setDiscoveryNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(Boolean(prefillDescription));
  const [savingDiscovery, setSavingDiscovery] = useState(false);
  const [area, setArea] = useState("");
  const [description, setDescription] = useState(prefillDescription ?? "");
  const [minutes, setMinutes] = useState("");
  const [amount, setAmount] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const mayCreate = canCreateFieldDiscovery(role);
  const mayReview = canReviewFieldDiscovery(role);
  const isMaster = role === "Master Admin";

  async function loadDiscoveries() {
    const next = await getFieldDiscoveriesForJob(jobId);
    const mediaPairs = await Promise.all(next.map(async (item) => [item.id, await getFieldDiscoveryMedia(item.id)] as const));
    setDiscoveries(next);
    setMedia(Object.fromEntries(mediaPairs));
  }
  useEffect(() => {
    let active = true;
    void getFieldDiscoveriesForJob(jobId).then(async (next) => {
      const mediaPairs = await Promise.all(next.map(async (item) => [item.id, await getFieldDiscoveryMedia(item.id)] as const));
      if (active) { setDiscoveries(next); setMedia(Object.fromEntries(mediaPairs)); setDiscoveryError(null); }
    }).catch((cause: unknown) => { if (active) { console.error("Field Discoveries load failed", cause); setDiscoveryError("Field Discoveries could not be loaded."); } }).finally(() => { if (active) setLoadingDiscoveries(false); });
    return () => { active = false; };
  }, [jobId]);

  async function submitDiscovery(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!description.trim()) return setDiscoveryError("Description is required.");
    setSavingDiscovery(true); setDiscoveryError(null); setDiscoveryNotice(null);
    let discoveryId: string | null = null;
    try {
      discoveryId = await createFieldDiscovery({ jobId, area: area.trim() || null, description: description.trim(), estimatedExtraMinutes: minutes === "" ? null : Number(minutes), estimatedExtraAmount: isMaster && amount !== "" ? Number(amount) : null });
      if (files.length) await uploadFieldDiscoveryMedia(discoveryId, files);
      await loadDiscoveries();
      setArea(""); setDescription(""); setMinutes(""); setAmount(""); setFiles([]); setShowForm(false); clearPrefill();
      setDiscoveryNotice("Field Discovery saved.");
    } catch (cause) {
      console.error("Field Discovery save failed", cause);
      if (discoveryId) {
        try { await loadDiscoveries(); } catch (refreshCause) { console.error("Field Discovery refresh failed", refreshCause); }
        setDiscoveryError(`The discovery was saved, but some media could not be uploaded. ${message(cause, "Retry the photo upload later.")}`);
      } else setDiscoveryError(message(cause, "The Field Discovery could not be saved."));
    } finally { setSavingDiscovery(false); }
  }

  async function changeStatus(id: string, status: Exclude<FieldDiscoveryStatus, "Converted to Change Request">) {
    try { await updateFieldDiscoveryStatus(id, status); await loadDiscoveries(); setDiscoveryError(null); }
    catch (cause) { console.error("Field Discovery status update failed", cause); setDiscoveryError(message(cause, "The discovery status could not be updated.")); }
  }

  return <section>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-extrabold text-[#143d1a]">Field Discoveries</h3><p className="mt-1 text-sm text-neutral-600">Document unexpected conditions or work found on site. A discovery does not authorize additional work.</p></div>{mayCreate && <button type="button" className={primary} onClick={() => setShowForm((current) => !current)}>+ Add Discovery</button>}</div>
    {discoveryError && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">{discoveryError}</p>}
    {notice && <p className="mt-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm font-bold text-green-800">{notice}</p>}
    {showForm && <form onSubmit={submitDiscovery} className="mt-5 grid gap-4 rounded-xl border border-[#143d1a]/20 bg-[#f6f8f5] p-4 sm:grid-cols-2">
      <label className="text-sm font-bold">Area<input className={`${input} mt-2`} value={area} onChange={(event) => setArea(event.target.value)} placeholder="Optional area or room" /></label>
      <label className="text-sm font-bold">Estimated Extra Time (minutes)<input className={`${input} mt-2`} type="number" min="0" step="1" value={minutes} onChange={(event) => setMinutes(event.target.value)} /></label>
      {isMaster && <label className="text-sm font-bold">Estimated Extra Amount<input className={`${input} mt-2`} type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>}
      <label className="text-sm font-bold">Photos<input className={`${input} mt-2`} type="file" accept="image/*" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} /></label>
      <label className="text-sm font-bold sm:col-span-2">Description<textarea className={`${input} mt-2 min-h-28`} required value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <div className="flex gap-2 sm:col-span-2"><button className={primary} disabled={savingDiscovery}>{savingDiscovery ? "Saving…" : "Save Discovery"}</button><button type="button" className={secondary} disabled={savingDiscovery} onClick={() => { setShowForm(false); clearPrefill(); }}>Cancel</button></div>
    </form>}
    {loadingDiscoveries ? <p className="mt-5 rounded-xl border bg-[#f6f8f5] p-4 text-sm text-neutral-600">Loading Field Discoveries…</p> : discoveries.length === 0 ? <p className="mt-5 rounded-xl border bg-[#f6f8f5] p-4 text-sm text-neutral-600">No field discoveries have been recorded for this Job.</p> : <div className="mt-5 grid gap-4">{discoveries.map((item) => <article key={item.id} className="rounded-xl border border-neutral-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-[#71570c]">{item.status}</span>{item.area && <h4 className="mt-3 font-extrabold text-[#143d1a]">{item.area}</h4>}</div><time className="text-xs text-neutral-500">{new Date(item.created_at).toLocaleString()}</time></div>
      <p className="mt-3 whitespace-pre-wrap text-sm text-neutral-800">{item.description}</p>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-neutral-600">{item.estimated_extra_minutes !== null && <span>Estimated extra time: {item.estimated_extra_minutes} minutes</span>}{isMaster && item.estimated_extra_amount != null && <span>Estimated extra amount: {money(item.estimated_extra_amount)}</span>}</div>
      {(media[item.id]?.length ?? 0) > 0 && <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{media[item.id].map((photo) => <a key={photo.id} href={photo.signedUrl ?? undefined} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border bg-neutral-100">{photo.signedUrl ? <img src={photo.signedUrl} alt="Field Discovery" className="aspect-[4/3] size-full object-cover" /> : <span className="grid aspect-[4/3] place-items-center p-2 text-xs text-neutral-500">Preview unavailable</span>}</a>)}</div>}
      {mayReview && <div className="mt-4 flex flex-wrap gap-2">{(["Open", "Reviewed", "Dismissed"] as const).filter((status) => status !== item.status).map((status) => <button key={status} type="button" className={secondary} onClick={() => void changeStatus(item.id, status)}>Mark {status}</button>)}</div>}
      {mayReview && (item.status === "Open" || item.status === "Reviewed") && <button type="button" className={`${primary} mt-3`} onClick={() => createChange(item)}>Create Change Request</button>}
    </article>)}</div>}
  </section>;
}
function JobChangesPanel({ jobId, role, prefill, clearPrefill }: { jobId:string; role:string|null; prefill:VisibleFieldDiscovery|null; clearPrefill:()=>void }) {
  const [requests,setRequests]=useState<VisibleChangeRequest[]>([]),[loadingChanges,setLoadingChanges]=useState(true),[changeError,setChangeError]=useState<string|null>(null),[changeNotice,setChangeNotice]=useState<string|null>(null),[showCreate,setShowCreate]=useState(Boolean(prefill)),[saving,setSaving]=useState(false);
  const [title,setTitle]=useState(prefill?`Additional work${prefill.area?` — ${prefill.area}`:""}`:""),[description,setChangeDescription]=useState(prefill?.description??""),[area,setChangeArea]=useState(prefill?.area??""),[timeImpact,setTimeImpact]=useState(prefill?.estimated_extra_minutes?.toString()??"0"),[priceImpact,setPriceImpact]=useState(role==="Master Admin"&&prefill?.estimated_extra_amount!=null?String(prefill.estimated_extra_amount):"0");
  const mayManage=canManageChangeRequests(role),isMaster=role==="Master Admin";
  async function loadChanges(){setRequests(await getChangeRequestsForJob(jobId));}
  useEffect(()=>{let active=true;void getChangeRequestsForJob(jobId).then((next)=>{if(active){setRequests(next);setChangeError(null)}}).catch((cause:unknown)=>{if(active){console.error("Change Requests load failed",cause);setChangeError("Change Requests could not be loaded.")}}).finally(()=>{if(active)setLoadingChanges(false)});return()=>{active=false}},[jobId]);
  async function create(event:React.FormEvent<HTMLFormElement>){event.preventDefault();setSaving(true);setChangeError(null);try{await createChangeRequest({jobId,fieldDiscoveryId:prefill?.id??null,title,description,area:area||null,priceImpact:isMaster?Number(priceImpact||0):0,timeImpactMinutes:Number(timeImpact||0)});await loadChanges();setShowCreate(false);setTitle("");setChangeDescription("");setChangeArea("");setTimeImpact("0");setPriceImpact("0");clearPrefill();setChangeNotice("Draft Change Request created.")}catch(cause){console.error("Change Request creation failed",cause);setChangeError(message(cause,"The Change Request could not be created."))}finally{setSaving(false)}}
  async function send(id:string){try{await sendChangeRequest(id);await loadChanges();setChangeError(null);setChangeNotice("Change Request sent and commercial terms locked.")}catch(cause){setChangeError(message(cause,"The Change Request could not be sent."))}}
  function clientUrl(request:VisibleChangeRequest){return request.public_token?`${window.location.origin}/change-request/${request.public_token}`:null}
  return <section><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-extrabold text-[#143d1a]">Change Requests</h3><p className="mt-1 text-sm text-neutral-600">Formal additional work requests sent to the client for approval.</p></div>{mayManage&&!showCreate&&<button className={primary} onClick={()=>setShowCreate(true)}>+ Create Change Request</button>}</div>
    {changeError&&<p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">{changeError}</p>}{changeNotice&&<p className="mt-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm font-bold text-green-800">{changeNotice}</p>}
    {showCreate&&mayManage&&<form onSubmit={create} className="mt-5 grid gap-4 rounded-xl border border-[#143d1a]/20 bg-[#f6f8f5] p-4 sm:grid-cols-2"><label className="text-sm font-bold">Title<input required className={`${input} mt-2`} value={title} onChange={(event)=>setTitle(event.target.value)}/></label><label className="text-sm font-bold">Area<input className={`${input} mt-2`} value={area} onChange={(event)=>setChangeArea(event.target.value)}/></label><label className="text-sm font-bold">Time Impact (minutes)<input type="number" min="0" step="1" className={`${input} mt-2`} value={timeImpact} onChange={(event)=>setTimeImpact(event.target.value)}/></label>{isMaster&&<label className="text-sm font-bold">Price Impact<input type="number" min="0" step="0.01" className={`${input} mt-2`} value={priceImpact} onChange={(event)=>setPriceImpact(event.target.value)}/></label>}<label className="text-sm font-bold sm:col-span-2">Description<textarea required className={`${input} mt-2 min-h-28`} value={description} onChange={(event)=>setChangeDescription(event.target.value)}/></label><div className="flex gap-2 sm:col-span-2"><button disabled={saving} className={primary}>{saving?"Saving…":"Create Draft"}</button><button type="button" className={secondary} onClick={()=>{setShowCreate(false);clearPrefill()}}>Cancel</button></div></form>}
    {loadingChanges?<p className="mt-5 rounded-xl border bg-[#f6f8f5] p-4 text-sm text-neutral-600">Loading Change Requests…</p>:requests.length===0?<p className="mt-5 rounded-xl border bg-[#f6f8f5] p-4 text-sm text-neutral-600">No Change Requests have been created for this Job.</p>:<div className="mt-5 grid gap-4">{requests.map((request)=><article key={request.id} className="rounded-xl border border-neutral-200 bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-xs font-extrabold uppercase tracking-wide text-[#9a7a17]">{request.change_request_number}</p><h4 className="mt-1 font-extrabold text-[#143d1a]">{request.title}</h4></div><span className="h-fit rounded-full bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-[#71570c]">{request.status}</span></div>{request.area&&<p className="mt-2 text-sm font-bold text-neutral-600">Area: {request.area}</p>}<p className="mt-3 whitespace-pre-wrap text-sm text-neutral-700">{request.description}</p><div className="mt-3 flex flex-wrap gap-4 text-xs text-neutral-500"><span>Time impact: {request.time_impact_minutes} minutes</span>{isMaster&&request.price_impact!=null&&<span>Price impact: {money(request.price_impact)}</span>}<span>Created {new Date(request.created_at).toLocaleString()}</span>{request.sent_at&&<span>Sent {new Date(request.sent_at).toLocaleString()}</span>}{request.decided_at&&<span>Decided {new Date(request.decided_at).toLocaleString()}</span>}</div>{isMaster&&request.items&&request.items.length>0&&<div className="mt-4 grid gap-2">{request.items.map((item)=><div key={item.id} className="flex justify-between rounded-lg bg-[#f6f8f5] p-3 text-sm"><span>{item.description}{item.quantity!=null?` — ${item.quantity}${item.unit?` ${item.unit}`:""}`:""}</span>{item.line_total!=null&&<b>{money(item.line_total)}</b>}</div>)}</div>}{isMaster&&request.status==="Draft"&&<MasterChangeDraftControls request={request} refresh={loadChanges} fail={setChangeError}/>} {isMaster&&request.status==="Draft"&&<button className={`${primary} mt-4`} onClick={()=>void send(request.id)}>Send Change Request</button>}{isMaster&&request.status!=="Draft"&&clientUrl(request)&&<div className="mt-4 flex gap-2"><button className={secondary} onClick={()=>void navigator.clipboard.writeText(clientUrl(request)!)}>Copy Client Link</button><a className={secondary} href={clientUrl(request)!} target="_blank" rel="noreferrer">Open Client Link</a></div>}</article>)}</div>}
  </section>
}
function MasterChangeDraftControls({request,refresh,fail}:{request:VisibleChangeRequest;refresh:()=>Promise<void>;fail:(value:string|null)=>void}){const[editing,setEditing]=useState(false),[title,setTitle]=useState(request.title),[description,setDescription]=useState(request.description),[area,setArea]=useState(request.area??""),[price,setPrice]=useState(String(request.price_impact??0)),[minutes,setMinutes]=useState(String(request.time_impact_minutes)),[itemDescription,setItemDescription]=useState(""),[quantity,setQuantity]=useState(""),[unit,setUnit]=useState(""),[unitPrice,setUnitPrice]=useState(""),[lineTotal,setLineTotal]=useState("");async function saveTerms(){try{await updateChangeRequestDraft({id:request.id,title,description,area:area||null,priceImpact:Number(price||0),timeImpactMinutes:Number(minutes||0)});await refresh();setEditing(false);fail(null)}catch(cause){fail(message(cause,"Draft terms could not be saved."))}}async function addItem(){try{await addChangeRequestItem(request.id,{description:itemDescription,quantity:quantity===""?null:Number(quantity),unit:unit||null,unit_price:unitPrice===""?null:Number(unitPrice),line_total:lineTotal===""?null:Number(lineTotal)});await refresh();setItemDescription("");setQuantity("");setUnit("");setUnitPrice("");setLineTotal("");fail(null)}catch(cause){fail(message(cause,"The line item could not be added."))}}return <div className="mt-4 rounded-lg border border-[#143d1a]/20 p-3">{editing?<div className="grid gap-2 sm:grid-cols-2"><input className={input} value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="Title"/><input className={input} value={area} onChange={(e)=>setArea(e.target.value)} placeholder="Area"/><input className={input} type="number" min="0" step="0.01" value={price} onChange={(e)=>setPrice(e.target.value)} placeholder="Price impact"/><input className={input} type="number" min="0" step="1" value={minutes} onChange={(e)=>setMinutes(e.target.value)} placeholder="Time impact"/><textarea className={`${input} sm:col-span-2`} value={description} onChange={(e)=>setDescription(e.target.value)}/><button className={primary} onClick={()=>void saveTerms()}>Save Terms</button><button className={secondary} onClick={()=>setEditing(false)}>Cancel</button></div>:<button className={secondary} onClick={()=>setEditing(true)}>Edit Terms / Pricing</button>}<div className="mt-4 grid gap-2 sm:grid-cols-5"><input className={`${input} sm:col-span-2`} value={itemDescription} onChange={(e)=>setItemDescription(e.target.value)} placeholder="Line item description"/><input className={input} type="number" min="0" value={quantity} onChange={(e)=>setQuantity(e.target.value)} placeholder="Qty"/><input className={input} value={unit} onChange={(e)=>setUnit(e.target.value)} placeholder="Unit"/><input className={input} type="number" min="0" step="0.01" value={unitPrice} onChange={(e)=>setUnitPrice(e.target.value)} placeholder="Unit price"/><input className={input} type="number" min="0" step="0.01" value={lineTotal} onChange={(e)=>setLineTotal(e.target.value)} placeholder="Line total"/><button disabled={!itemDescription.trim()} className={secondary} onClick={()=>void addItem()}>Add Line Item</button></div></div>}
function JobTimelinePanel({jobId,role}:{jobId:string;role:string|null}){const[timeline,setTimeline]=useState<JobScopeTimeline|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[showForm,setShowForm]=useState(false),[saving,setSaving]=useState(false),[evidenceType,setEvidenceType]=useState<JobEvidenceType>("During"),[area,setArea]=useState(""),[description,setDescription]=useState(""),[changeId,setChangeId]=useState(""),[discoveryId,setDiscoveryId]=useState(""),[files,setFiles]=useState<File[]>([]);const mayCreate=canCreateJobEvidence(role);async function load(){setTimeline(await getJobScopeTimeline(jobId))}useEffect(()=>{let active=true;void getJobScopeTimeline(jobId).then(value=>{if(active){setTimeline(value);setError(null)}}).catch(cause=>{if(active){console.error("Scope Timeline load failed",cause);setError("The Scope Timeline could not be loaded.")}}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[jobId]);async function submit(event:React.FormEvent<HTMLFormElement>){event.preventDefault();setSaving(true);setError(null);setNotice(null);let evidenceId:string|null=null;try{evidenceId=await createJobEvidence({jobId,evidenceType,area:area||null,description:description||null,changeRequestId:changeId||null,fieldDiscoveryId:discoveryId||null});if(files.length)await uploadJobEvidenceMedia(evidenceId,files);await load();setArea("");setDescription("");setChangeId("");setDiscoveryId("");setFiles([]);setShowForm(false);setNotice("Job evidence saved.")}catch(cause){console.error("Job evidence save failed",cause);if(evidenceId){try{await load()}catch(refreshCause){console.error("Timeline refresh failed",refreshCause)}setError(`The evidence was saved, but some media could not be uploaded. ${message(cause,"Retry the photo upload later.")}`)}else setError(message(cause,"The Job evidence could not be saved."))}finally{setSaving(false)}}return <section><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-extrabold text-[#143d1a]">Scope Timeline</h3><p className="mt-1 text-sm text-neutral-600">A chronological record of the accepted scope, field discoveries, authorized changes, and work evidence for this Job.</p></div>{mayCreate&&<button className={primary} onClick={()=>setShowForm(current=>!current)}>+ Add Evidence</button>}</div>{error&&<p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}{notice&&<p className="mt-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm font-bold text-green-800">{notice}</p>}{showForm&&timeline&&<form onSubmit={submit} className="mt-5 grid gap-4 rounded-xl border border-[#143d1a]/20 bg-[#f6f8f5] p-4 sm:grid-cols-2"><label className="text-sm font-bold">Evidence Type<select className={`${input} mt-2`} value={evidenceType} onChange={event=>setEvidenceType(event.target.value as JobEvidenceType)}>{JOB_EVIDENCE_TYPES.map(type=><option key={type}>{type}</option>)}</select></label><label className="text-sm font-bold">Area<input className={`${input} mt-2`} value={area} onChange={event=>setArea(event.target.value)}/></label><label className="text-sm font-bold">Related Approved Change Request<select className={`${input} mt-2`} value={changeId} onChange={event=>setChangeId(event.target.value)}><option value="">None</option>{timeline.approvedChanges.map(change=><option key={change.id} value={change.id}>{change.change_request_number} — {change.title}</option>)}</select></label><label className="text-sm font-bold">Related Field Discovery<select className={`${input} mt-2`} value={discoveryId} onChange={event=>setDiscoveryId(event.target.value)}><option value="">None</option>{timeline.discoveries.map(discovery=><option key={discovery.id} value={discovery.id}>{discovery.area||discovery.description.slice(0,50)}</option>)}</select></label><label className="text-sm font-bold sm:col-span-2">Description<textarea className={`${input} mt-2 min-h-24`} value={description} onChange={event=>setDescription(event.target.value)}/></label><label className="text-sm font-bold sm:col-span-2">Photos<input type="file" accept="image/*" multiple className={`${input} mt-2`} onChange={event=>setFiles(Array.from(event.target.files??[]))}/></label><div className="flex gap-2 sm:col-span-2"><button disabled={saving} className={primary}>{saving?"Saving…":"Save Evidence"}</button><button type="button" className={secondary} onClick={()=>setShowForm(false)}>Cancel</button></div></form>}{loading?<p className="mt-5 rounded-xl border bg-[#f6f8f5] p-4 text-sm text-neutral-600">Loading Scope Timeline…</p>:timeline&&timeline.events.length?<ol className="relative mt-6 ml-3 border-l-2 border-[#d4af37]/50 pl-6">{timeline.events.map(event=><li key={event.id} className="relative mb-6 rounded-xl border bg-white p-4 before:absolute before:-left-[31px] before:top-5 before:size-3 before:rounded-full before:bg-[#143d1a]"><time className="text-xs text-neutral-500">{new Date(event.occurredAt).toLocaleString()}</time><div className="mt-1 flex flex-wrap items-center gap-2"><h4 className="font-extrabold text-[#143d1a]">{event.title}</h4>{event.status&&<span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-[#71570c]">{event.status}</span>}{event.financialImpact!=null&&<span className="text-sm font-extrabold text-[#143d1a]">+{money(event.financialImpact)}</span>}</div>{event.area&&<p className="mt-1 text-sm font-semibold text-neutral-600">Area: {event.area}</p>}{event.description&&<p className="mt-2 text-sm text-neutral-700">{event.description}</p>}{event.media&&event.media.length>0&&<div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{event.media.map(photo=><a key={photo.id} href={photo.signedUrl??undefined} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg border bg-neutral-100">{photo.signedUrl?<img src={photo.signedUrl} alt={`${event.title} evidence`} className="aspect-[4/3] size-full object-cover"/>:<span className="grid aspect-[4/3] place-items-center text-xs text-neutral-500">Preview unavailable</span>}</a>)}</div>}</li>)}</ol>:!loading&&<p className="mt-5 rounded-xl border bg-[#f6f8f5] p-4 text-sm text-neutral-600">No Scope Timeline events are available for this Job.</p>}</section>}
function pricingNumber(value: unknown): number | null {
  if ((typeof value !== "number" && typeof value !== "string") || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function Header({ canCreate, create }: { canCreate: boolean; create: () => void }) {
  return <PageHeader title="Jobs" description="Manage active StudioScrubz service jobs." actions={canCreate ? <button type="button" onClick={create} className="rounded-lg bg-[#143d1a] px-5 py-3 text-sm font-bold text-white shadow-[0_8px_20px_rgba(20,61,26,.18)]">Create Job</button> : undefined} />;
}
function Select({
  value,
  set,
  options,
  labels,
  compact = false,
}: {
  value: string;
  set: (x: string) => void;
  options: readonly string[];
  labels?: ReadonlyMap<string, string>;
  compact?: boolean;
}) {
  return (
    <select
      className={compact ? "min-h-9 min-w-0 w-full rounded-md border border-[var(--border)] bg-[var(--input-background)] px-2 text-xs" : input}
      value={value}
      onChange={(e) => set(e.target.value)}
    >
      {options.map((x) => (
        <option key={x} value={x}>{labels?.get(x) ?? (x === "All" && labels ? "All crews" : x === "Crew Assigned" ? "Assigned" : x)}</option>
      ))}
    </select>
  );
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-[#07190a]/70 p-2 sm:p-5">
      <section role="dialog" aria-modal="true" aria-label={title} className="max-h-[94dvh] w-full min-w-0 max-w-4xl overflow-y-auto rounded-xl bg-white p-3 sm:p-5">
        <button aria-label="Close job details" onClick={close} className="float-right min-h-11 min-w-11 text-xl">
          ×
        </button>
        <h2 className="mb-4 break-words pr-12 text-lg font-extrabold text-[#143d1a]">{title}</h2>
        {children}
      </section>
    </div>
  );
}
function Details({ title, rows, testId }: { title: string; rows: string[][]; testId: string }) {
  return (
    <section data-testid={testId} className="min-w-0 rounded-md bg-[#f6f8f5] p-2.5">
      <h3 className="text-sm font-extrabold text-[#143d1a]">{title}</h3>
      {rows.filter(([, value]) => value && value !== "—").map(([a, b]) => (
        <div key={a} className="mt-1.5 flex justify-between gap-3 text-sm">
          <span className="text-neutral-500">{a}</span>
          <b className="min-w-0 break-words text-right [overflow-wrap:anywhere]">{b}</b>
        </div>
      ))}
    </section>
  );
}
function Field({
  label,
  value,
  set,
  type = "text",
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="text-xs font-bold text-neutral-600">
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={`${input} mt-2`}
      />
    </label>
  );
}
function Alert({ text, success }: { text: string; success?: boolean }) {
  return (
    <div
      className={`mt-5 rounded-xl border p-4 text-sm font-bold ${success ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}
    >
      {text}
    </div>
  );
}
function nextStatuses(status: JobStatus): JobStatus[] {
  if (status === "Ready to Schedule") return ["Scheduled"];
  if (status === "Scheduled") return ["Crew Assigned"];
  if (status === "Crew Assigned") return ["In Progress"];
  if (status === "In Progress") return ["Completed"];
  return [];
}
function compareSchedule(a: JobWithRelations, b: JobWithRelations) {
  const date = (a.scheduled_date ?? "9999-12-31").localeCompare(b.scheduled_date ?? "9999-12-31");
  if (date) return date;
  const time = (a.start_time ?? "99:99:99").localeCompare(b.start_time ?? "99:99:99");
  return time || a.job_number.localeCompare(b.job_number);
}
function compareRecent(a: JobWithRelations, b: JobWithRelations) {
  return (b.scheduled_date ?? b.created_at).localeCompare(a.scheduled_date ?? a.created_at) || compareSchedule(a, b);
}
function groupScheduledJobs(jobs: JobWithRelations[]) {
  const groups = new Map<string, JobWithRelations[]>();
  for (const job of jobs) {
    if (!job.scheduled_date || terminalStatuses.includes(job.status) || job.archived_at) continue;
    const group = groups.get(job.scheduled_date) ?? [];
    group.push(job);
    groups.set(job.scheduled_date, group);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}
function dateHeading(date: string) {
  const value = new Date(`${date}T12:00:00`);
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const label = date === localDateKey(today) ? "Today" : date === localDateKey(tomorrow) ? "Tomorrow" : null;
  const formatted = value.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: value.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
  return label ? `${label} — ${formatted}` : formatted;
}
function localDateKey(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}
function formatJobTime(value: string | null) {
  if (!value) return "Time TBD";
  const [hour, minute] = value.split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
function JobSection({ title, count, jobs, renderJob, muted = false }: { title: string; count: number; jobs: JobWithRelations[]; renderJob: (job: JobWithRelations) => React.ReactNode; muted?: boolean }) {
  if (!count) return null;
  return <section aria-label={title} className={`overflow-hidden rounded-xl border ${title === "Cancelled" ? "border-red-200 bg-red-50/40" : title === "Completed" ? "border-green-200 bg-green-50/40" : title === "Unscheduled" ? "border-amber-200 bg-amber-50/40" : muted ? "border-neutral-200 bg-neutral-50" : "border-[#143d1a]/15 bg-[#eef1ed]"}`}><header className="flex items-center justify-between gap-2 border-b border-inherit px-2 py-2 sm:px-3"><h2 className="text-sm font-extrabold text-[#143d1a] sm:text-base">{title}</h2><span className="rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-xs font-extrabold text-[#143d1a]">{count}</span></header><div className="p-2">{jobs.map(renderJob)}</div></section>;
}
function money(v: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(v);
}
function shortDuration(milliseconds: number) { const minutes = Math.max(0, Math.floor(milliseconds / 60_000)); return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`; }
function OnMyWayButton({ job, employeeId, role, compact = false }: { job: JobWithRelations; employeeId: string | null; role: string | null; compact?: boolean }) {
  const { profile } = useAuth();
  const supported = ["Master Admin", "Administrator", "Manager", "Crew Lead", "Scrub Technician"].includes(role ?? "");
  const management = ["Master Admin", "Administrator", "Manager"].includes(role ?? "");
  // Field roles use only contact fields from the assignment-authorized RPC.
  const clientPhone = management ? (job.client?.phone ?? job.client_phone) : job.client_phone;
  const firstName = management ? (job.client?.first_name ?? job.client_first_name) : job.client_first_name;
  const phone = clientPhone ? normalizeSmsPhoneNumber(clientPhone) : null;
  if (!supported || !profile) return null;
  return <GpsOnMyWay key={`${job.id}:${profile.id}`} job={job} userId={profile.id} employeeId={employeeId} management={management} phone={phone} firstName={firstName} compact={compact}/>;
}

function GpsOnMyWay({ job, userId, employeeId, management, phone, firstName, compact = false }: { job: JobWithRelations; userId: string; employeeId: string | null; management: boolean; phone: string | null; firstName: string | null | undefined; compact?: boolean }) {
  const [choosingVehicle, setChoosingVehicle] = useState(false);
  const [trip, setTrip] = useState<GpsMileageTrip | null>(null);
  const [vehicles, setVehicles] = useState<AuthorizedVehicle[]>([]);
  const [vehicleId, setVehicleId] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    let disposed = false;
    let revision = 0;
    const load = () => {
      const request = ++revision;
      void getGpsTrips(job.id).then(rows => {
        if (disposed || request !== revision) return;
        setTrip(rows.find(row => (row.user_id === userId || (!row.user_id && employeeId && row.employee_id === employeeId)) && row.status !== "Cancelled") ?? null);
        setLoaded(true);
      }).catch(cause => { if (!disposed && request === revision) setError(message(cause, "GPS trip could not be loaded. Reopen this Job to retry.")); });
    };
    load();
    void getAuthorizedVehicles().then(rows => {
      if (disposed) return;
      const eligible = rows.filter(row => row.status === "Active");
      setVehicles(eligible);
      if (!management && eligible.length === 1) setVehicleId(eligible[0].id);
    }).catch(cause => { if (!disposed) setError(message(cause, "Assigned vehicles could not be loaded.")); });
    window.addEventListener(GPS_TRIP_CHANGED_EVENT, load);
    window.addEventListener("focus", load);
    return () => { disposed = true; window.removeEventListener(GPS_TRIP_CHANGED_EVENT, load); window.removeEventListener("focus", load); };
  }, [job.id, userId, employeeId, management]);
  const active = trip?.status === "Active";
  const completed = trip?.status === "Completed";
  const eligible = Boolean(job.scheduled_date && job.start_time && !job.archived_at && !["Completed", "Cancelled", "Archived"].includes(job.status));
  async function act(cancel = false) {
    if (busy) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      if (cancel && trip) { await cancelGpsTrip(trip.id); setTrip(null); setNotice("GPS trip cancelled. No mileage was created."); }
      else if (active && trip) {
        const result = await finishGpsTrip(trip.id, await getCurrentPosition());
        setTrip(result); setNotice("GPS mileage saved to this Job.");
      } else {
        const result = await startGpsTrip(job.id, vehicleId, await getCurrentPosition());
        setTrip(result.trip);
        if (result.initiated && phone) {
          const greeting = firstName?.trim() || "there";
          const body = `Hi ${greeting}, your StudioScrubz technician is on the way for your scheduled service and is expected to arrive around ${formatJobTime(job.start_time)}. We’ll see you soon!

— StudioScrubz
No mess. No stress.`;
          try { openDeviceSmsApp(phone, body); }
          catch { setError("Mileage tracking started, but the SMS composer could not be opened."); }
        }
      }
      setChoosingVehicle(false);
    } catch (cause) { setError(message(cause, "GPS mileage could not be saved. Retry safely or use manual mileage later.")); }
    finally { setBusy(false); }
  }
  if (compact) return <div className="relative shrink-0 text-right">
    {completed ? <span className="text-xs font-bold text-[#143d1a]">Mileage saved</span> : <button type="button"
      disabled={busy || !loaded || (!active && (!eligible || vehicles.length === 0))}
      title={!active && !eligible ? "Requires an eligible scheduled job" : !active && !vehicles.length ? "No eligible active vehicle available" : undefined}
      className="min-h-10 rounded-lg bg-[#143d1a] px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
      onClick={() => { if (!active && !vehicleId) { setChoosingVehicle(true); return; } void act(); }}>
      {busy ? "Locating…" : active ? "ARRIVED" : "ON MY WAY"}
    </button>}
    {choosingVehicle && <div className="absolute right-0 top-full z-10 mt-1 w-60 max-w-[calc(100vw-2rem)] rounded-lg border border-[#143d1a]/20 bg-white p-3 text-left shadow-lg">
      <label className="block text-xs font-bold">Mileage vehicle<select aria-label="Mileage vehicle" className={`${input} mt-1`} disabled={busy} value={vehicleId} onChange={event => setVehicleId(event.target.value)}>
        <option value="">Select active vehicle</option>{vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicleLabel(vehicle)}</option>)}
      </select></label>
      <div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={busy || !vehicleId} onClick={() => void act()} className={`${primary} text-xs`}>Confirm ON MY WAY</button><button type="button" disabled={busy} onClick={() => setChoosingVehicle(false)} className={secondary}>Close</button></div>
    </div>}
    {error && <p role="alert" className="mt-1 max-w-60 break-words text-xs text-red-700">{error}</p>}
  </div>;
  return <div className="space-y-2">
    {!compact && <p className="text-sm font-bold text-[#143d1a]">{active ? "Mileage Tracking Active" : completed ? "GPS mileage saved" : "Automatic GPS mileage"}</p>}
    {!compact && <p className="text-[11px] leading-snug text-neutral-600">{GPS_DISTANCE_NOTICE} Only departure and arrival locations are captured.</p>}
    {!active && !completed && <>
      {vehicles.length > 0 ? <label className={compact ? "min-w-0 max-w-full text-xs" : "block text-xs"}>Vehicle<select aria-label="Mileage vehicle" className={compact ? `${input} max-w-48` : input} disabled={busy} value={vehicleId} onChange={event => setVehicleId(event.target.value)}><option value="">{management ? "Select active vehicle" : "Select assigned vehicle"}</option>{vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicleLabel(vehicle)}</option>)}</select></label> : <p className="text-sm">{management ? "No active vehicle is available. Add or reactivate a vehicle before starting GPS mileage." : "No eligible active assigned vehicle. Contact management; manual mileage remains available separately."}</p>}
      {!eligible && <p className="text-sm">On My Way requires an eligible scheduled job.</p>}
      {eligible && !phone && <p className="text-sm">Mileage tracking is available. A client phone number is needed to open a text message.</p>}
    </>}
    {!completed && <button type="button" disabled={busy || !loaded || (!active && (!eligible || !vehicleId))} className={primary} onClick={() => void act()}>{busy ? "Saving / locating…" : active ? "ARRIVED" : "ON MY WAY"}</button>}
    {active && <button type="button" disabled={busy} className={`${secondary} ml-2`} onClick={() => { if (window.confirm("Cancel this GPS trip without creating mileage?")) void act(true); }}>Cancel GPS Trip</button>}
    {completed && <p className="text-sm">{trip.estimated_miles?.toFixed(2)} GPS-estimated miles</p>}
    {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}

function jobLifecycleEligibility(job: JobWithRelations, employeeId: string | null, role: string | null, activeCrewLeadId: string | null) {
  const management = Boolean(role && ["Master Admin", "Administrator", "Manager"].includes(role));
  const eligibleIndividual = Boolean(
    employeeId
      && role
      && ["Scrub Technician", "Crew Lead"].includes(role)
      && job.assigned_employee_id === employeeId,
  );
  const assignedCrewLead = Boolean(
    employeeId
      && role === "Crew Lead"
      && job.assigned_crew_id
      && activeCrewLeadId === employeeId,
  );
  const canParticipate = Boolean(role && ["Master Admin", "Administrator", "Manager", "Crew Lead", "Scrub Technician"].includes(role));
  const assigned = Boolean(job.assigned_employee_id || job.assigned_crew_id);
  const showStart = assigned && ["Scheduled", "Crew Assigned"].includes(job.status)
    && (management || eligibleIndividual || assignedCrewLead);
  return {
    showStart,
    canJoin: job.status === "In Progress" && assigned && Boolean(employeeId) && canParticipate && (job.assigned_employee_id===employeeId || activeCrewLeadId===employeeId || Boolean(job.job_technicians?.some(t=>t.employee_id===employeeId))),
  };
}
function displayTime(value: string) { return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
function message(x: unknown, f: string) {
  if (x instanceof Error) return x.message;
  if (x && typeof x === "object" && "message" in x && typeof x.message === "string") return x.message;
  return f;
}
const input =
  "h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm outline-none focus:border-[#d4af37]";
const primary =
  "rounded-lg bg-[#143d1a] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50";
const joined =
  "cursor-not-allowed rounded-lg bg-neutral-200 px-4 py-2.5 text-sm font-bold text-neutral-500";
const secondary =
  "rounded-lg border border-neutral-200 px-3 py-2 text-xs font-bold text-[#143d1a] disabled:opacity-50";
const danger =
  "rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50";
