"use client";
import { invoiceDepositCents } from "@/lib/invoiceDeposit";
import { sendProposalDepositAgreement } from "@/lib/services/transactionalEmails";
import { useEffect, useMemo, useState } from "react";
import { ProposalBuilder } from "./ProposalBuilder";
import {
  PROPOSAL_JOB_CREATED_EVENT,
  ProposalJobAction,
} from "@/components/jobs/ProposalJobAction";
import { ProposalAgreementAction } from "@/components/agreements/ProposalAgreementAction";
import { isRecurringFrequency } from "@/lib/scheduling/frequency";
import { getJobProposalIds } from "@/lib/services/jobs";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  canManageProposalPricingPhotos,
  hasPermission,
} from "@/lib/auth/permissions";
import {
  MANUAL_ACCEPTANCE_METHODS,
  APPROVAL_STATUSES,
  type ManualProposalAcceptanceMethod,
  type ProposalApprovalStatus,
  type ProposalActivity,
  type ProposalStatus,
  type ProposalWithRelations,
} from "@/types/proposal";
import {
  approveProposal,
  archiveProposal,
  createProposalRevision,
  expireDueProposals,
  getProposalFamilyHistory,
  getProposalRevisionHistory,
  getProposalById,
  getProposals,
  canRecordManualProposalAcceptance,
  markProposalDeclined,
  markProposalSent,
  prepareProposalDelivery,
  markProposalViewed,
  recordManualProposalAcceptance,
  rejectProposal,
  renewProposal,
  requestProposalChanges,
  submitProposalForApproval,
} from "@/lib/services/proposals";
import { deliverDocument } from "@/lib/services/unifiedDocumentDelivery";
import { getPublicSiteUrl } from "@/lib/publicSiteUrl";
import {
  clientTokenExpiration,
  generateSecureClientToken,
  validClientToken,
} from "@/lib/secureClientToken";
import { StudioScrubzLogo } from "@/components/branding/StudioScrubzLogo";
import {
  ProposalDocument,
  proposalDeliverySnapshot,
  proposalDocumentFromRecord,
} from "./ProposalDocument";
import { ProposalPricingPhotos } from "./ProposalPricingPhotos";
import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";
import { PageHeader } from "@/components/layout/PageHeader";
import { MetricCard } from "@/components/ui/MetricCard";
import { StatusBadge as SharedStatusBadge } from "@/components/ui/StatusBadge";
type Sort =
  | "Newest"
  | "Oldest"
  | "Client Name"
  | "Proposal Number"
  | "Expiration Date"
  | "Price High to Low"
  | "Price Low to High";
const OPEN_PROPOSAL_STATUSES: ProposalStatus[] = [
  "Draft",
  "Ready for Approval",
  "Approved",
  "Sent",
  "Viewed",
  "Accepted",
  "Declined",
  "Expired",
];
const workflowGroups: Array<{
  title: string;
  description: string;
  statuses: ProposalStatus[];
}> = [
  {
    title: "Needs Work",
    description: "Draft proposals being prepared or revised.",
    statuses: ["Draft"],
  },
  {
    title: "Waiting for Approval",
    description: "Submitted proposals awaiting an approval decision.",
    statuses: ["Ready for Approval"],
  },
  {
    title: "Ready to Send",
    description: "Approved proposals ready for client delivery.",
    statuses: ["Approved"],
  },
  {
    title: "Awaiting Client Action",
    description: "Delivered proposals awaiting acceptance or decline.",
    statuses: ["Sent", "Viewed"],
  },
  {
    title: "Accepted — Handoff",
    description:
      "Accepted proposals awaiting Job or Service Agreement creation.",
    statuses: ["Accepted"],
  },
  {
    title: "Attention Needed",
    description: "Declined or expired proposals requiring follow-up.",
    statuses: ["Declined", "Expired"],
  },
];
export function OpenProposalsPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<ProposalWithRelations[]>([]);
  const [jobProposalIds, setJobProposalIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"All" | ProposalStatus>("All");
  const [division, setDivision] = useState("All");
  const [approval, setApproval] = useState<"All" | ProposalApprovalStatus>(
    "All",
  );
  const [sort, setSort] = useState<Sort>("Newest");
  const [view, setView] = useState<ProposalWithRelations | null>(null);
  const [edit, setEdit] = useState<ProposalWithRelations | null>(null);
  const [accepting, setAccepting] = useState<ProposalWithRelations | null>(
    null,
  );
  const [history, setHistory] = useState<{
    p: ProposalWithRelations;
    rows: ProposalActivity[];
    versions: ProposalWithRelations[];
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sending, setSending] = useState<ProposalWithRelations | null>(null);
  const [canRecordManualAcceptance, setCanRecordManualAcceptance] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.all([
      loadPageData(),
      canRecordManualProposalAcceptance().catch((cause: unknown) => {
        console.error("Manual Proposal acceptance authorization failed", cause);
        if (active) {
          setError(
            "Manual acceptance authorization could not be verified. Refresh the page or contact an administrator.",
          );
        }
        return false;
      }),
    ])
      .then(([{ proposals, proposalIds }, manualAccess]) => {
        if (active) {
          setRows(proposals);
          setJobProposalIds(new Set(proposalIds));
          const requestedProposalId = new URLSearchParams(window.location.search).get("proposalId");
          if (requestedProposalId) {
            const requestedProposal = proposals.find(row => row.id === requestedProposalId);
            if (requestedProposal) setView(requestedProposal);
            else void getProposalById(requestedProposalId)
              .then(row => { if (active) setView(row); })
              .catch(cause => {
                console.error("Linked proposal could not be loaded", cause);
                if (active) setError("The requested proposal could not be opened. It may be unavailable to your account.");
              });
          }
          setCanRecordManualAcceptance(manualAccess);
        }
      })
      .catch((x: unknown) => {
        console.error("Proposal load failed", x);
        if (active) setError(msg(x, "Proposals could not be loaded."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function refresh(text?: string) {
    const { proposals, proposalIds } = await loadPageData();
    setRows(proposals);
    setJobProposalIds(new Set(proposalIds));
    if (text) setNotice(text);
  }
  useOperationalRealtime(["proposals", "jobs", "service_agreements"], refresh);
  async function mutate(
    p: ProposalWithRelations,
    fn: () => Promise<unknown>,
    text: string,
  ) {
    setBusy(p.id);
    setError(null);
    try {
      await fn();
      await refresh(text);
    } catch (x) {
      console.error("Proposal mutation failed", x);
      setError(msg(x, "Proposal action failed."));
    } finally {
      setBusy(null);
    }
  }
  useEffect(() => {
    const handleJobCreated = () => {
      void refresh("Job created successfully.").catch((x: unknown) => {
        console.error("Proposal refresh after Job creation failed", x);
        setError(
          msg(x, "Job was created, but proposals could not be refreshed."),
        );
      });
    };
    window.addEventListener(PROPOSAL_JOB_CREATED_EVENT, handleJobCreated);
    return () =>
      window.removeEventListener(PROPOSAL_JOB_CREATED_EVENT, handleJobCreated);
  }, []);
  const visibleRows = useMemo(() => {
    const currentRevisionByFamily = new Map<string, number>();
    rows.forEach((proposal) => {
      if (proposal.is_current_revision) {
        currentRevisionByFamily.set(
          proposal.revision_group_id,
          proposal.revision_number,
        );
      }
    });

    return rows.filter(
        (p) =>
          !p.archived_at &&
          (p.is_current_revision ||
            (!p.superseded_at &&
              p.revision_number >
                (currentRevisionByFamily.get(p.revision_group_id) ?? 0))) &&
          p.status !== "Archived" &&
          (p.status !== "Accepted" || !jobProposalIds.has(p.id)),
      );
  }, [jobProposalIds, rows]);
  const filtered = useMemo(
    () =>
      visibleRows
        .filter((p) => {
          const hay = [
            p.proposal_number,
            p.client_name,
            p.property_name,
            p.customer_phone,
            p.customer_email,
            p.result.serviceName,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return (
            (!search || hay.includes(search.toLowerCase())) &&
            (status === "All" || p.status === status) &&
            (division === "All" || p.division === division) &&
            (approval === "All" || p.approval_status === approval)
          );
        })
        .sort((a, b) => compare(a, b, sort)),
    [approval, division, search, sort, status, visibleRows],
  );
  const summary = {
    total: visibleRows.filter((p) => !p.archived_at).length,
    pending: visibleRows.filter((p) => p.approval_status === "Pending Approval")
      .length,
    sent: visibleRows.filter(
      (p) => p.status === "Sent" || p.status === "Viewed",
    ).length,
    accepted: visibleRows.filter((p) => p.status === "Accepted").length,
    expired: visibleRows.filter((p) => p.status === "Expired").length,
  };
  async function showHistory(p: ProposalWithRelations) {
    try {
      const [historyRows,versions]=await Promise.all([getProposalFamilyHistory(p.revision_group_id),getProposalRevisionHistory(p.revision_group_id)]);
      setHistory({ p, rows: historyRows, versions });
    } catch (x) {
      setError(msg(x, "History could not be loaded."));
    }
  }
  return (
    <>
      {<Header />}
      {notice && <Alert text={notice} success />}
      {error && <Alert text={error} />}
      <section aria-label="Proposal summary" className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 sm:grid-cols-4 xl:grid-cols-5 mt-3">
        <MetricCard label="Total Proposals" value={loading ? "—" : summary.total} tone="brand" />
        <MetricCard label="Pending Approval" value={loading ? "—" : summary.pending} tone="warning" />
        <MetricCard label="Sent" value={loading ? "—" : summary.sent} tone="info" />
        <MetricCard label="Accepted" value={loading ? "—" : summary.accepted} tone="success" />
        <MetricCard label="Expired" value={loading ? "—" : summary.expired} tone="neutral" />
      </section>
      <section className="mt-6 overflow-hidden rounded-2xl border border-[#143d1a]/10 bg-white shadow-[0_12px_34px_rgba(20,61,26,.05)]">
        <div className="border-b border-neutral-100 bg-[#f8faf7] p-4 sm:p-5"><h2 className="text-sm font-extrabold text-[#143d1a]">Find proposals</h2><p className="mt-1 text-xs text-neutral-500">Search and narrow records by status, division, approval, or sort order.</p><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_170px_150px_180px_190px]">
          <label>
            <span className="sr-only">Search proposals</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search proposals"
              className={input}
            />
          </label>
          <Filter
            v={status}
            set={(v) => setStatus(v as typeof status)}
            opts={["All", ...OPEN_PROPOSAL_STATUSES]}
          />
          <Filter
            v={division}
            set={setDivision}
            opts={["All", "Residential", "Commercial"]}
          />
          <Filter
            v={approval}
            set={(v) => setApproval(v as typeof approval)}
            opts={["All", ...APPROVAL_STATUSES]}
          />
          <Filter
            v={sort}
            set={(v) => setSort(v as Sort)}
            opts={[
              "Newest",
              "Oldest",
              "Client Name",
              "Proposal Number",
              "Expiration Date",
              "Price High to Low",
              "Price Low to High",
            ]}
          />
        </div></div>
        {loading ? (
          <Loading />
        ) : (
          <ProposalList
            rows={filtered}
            busy={busy}
            view={setView}
            edit={setEdit}
            accept={setAccepting}
            history={(p) => void showHistory(p)}
            send={setSending}
            mutate={mutate}
            revise={async(p)=>{setBusy(p.id);setError(null);try{const revision=await createProposalRevision(p.id);await refresh(`Revision V${revision.revision_number} created.`);setEdit(revision)}catch(x){setError(msg(x,"Proposal revision could not be created."))}finally{setBusy(null)}}}
            renew={async(p,expiration)=>{setBusy(p.id);setError(null);try{const revision=await renewProposal(p.id,expiration);await refresh(`Renewed draft V${revision.revision_number} created. Review pricing and submit for approval.`);setEdit(revision)}catch(x){setError(msg(x,"Proposal renewal could not be created."))}finally{setBusy(null)}}}
            canRecordManualAcceptance={canRecordManualAcceptance}
          />
        )}
      </section>{" "}
      {view && <SharedProposalPreview p={view} close={() => setView(null)} />}{" "}
      {edit && (
        <EditModal
          p={edit}
          close={() => setEdit(null)}
          saved={() => {
            setEdit(null);
            void refresh("Proposal updated.");
          }}
        />
      )}
      {accepting && (
        <AcceptanceModal
          proposal={accepting}
          close={() => setAccepting(null)}
          saved={() => {
            setAccepting(null);
            void refresh("Proposal accepted.");
          }}
        />
      )}
      {history && (
        <HistoryModal data={history} close={() => setHistory(null)} />
      )}
      {sending && (
        <SendProposalModal
          proposal={sending}
          sender={
            profile?.display_name || profile?.email || "StudioScrubz User"
          }
          close={() => setSending(null)}
          sent={(notice) => {
            setSending(null);
            void refresh(notice);
          }}
        />
      )}
    </>
  );
}
function ProposalList({
  rows,
  busy,
  view,
  edit,
  accept,
  history,
  send,
  mutate,
  revise,
  renew,
  canRecordManualAcceptance,
}: {
  rows: ProposalWithRelations[];
  busy: string | null;
  view: (p: ProposalWithRelations) => void;
  edit: (p: ProposalWithRelations) => void;
  accept: (p: ProposalWithRelations) => void;
  history: (p: ProposalWithRelations) => void;
  send: (p: ProposalWithRelations) => void;
  mutate: (
    p: ProposalWithRelations,
    fn: () => Promise<unknown>,
    text: string,
  ) => Promise<void>;
  revise: (p: ProposalWithRelations) => Promise<void>;
  renew: (p: ProposalWithRelations, expiration: string) => Promise<void>;
  canRecordManualAcceptance: boolean;
}) {
  if (rows.length === 0) return <Empty />;
  return (
    <div className="divide-y divide-neutral-100">
      {workflowGroups.map((group) => {
        const groupRows = rows.filter((proposal) =>
          group.statuses.includes(proposal.status),
        );
        if (groupRows.length === 0) return null;
        return (
          <section
            key={group.title}
            aria-label={group.title}
            className="p-4 sm:p-5"
          >
            <header className="mb-3 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-extrabold text-[#143d1a]">
                  {group.title}
                </h2>
                <p className="mt-1 text-xs text-neutral-500">
                  {group.description}
                </p>
              </div>
              <span className="rounded-full bg-[#edf4ec] px-2.5 py-1 text-xs font-bold text-[#143d1a]">
                {groupRows.length}
              </span>
            </header>
            <div className="grid gap-3">
              {groupRows.map((proposal) => (
                <Card
                  key={proposal.id}
                  p={proposal}
                  busy={busy === proposal.id}
                  view={() => view(proposal)}
                  edit={() => edit(proposal)}
                  accept={() => accept(proposal)}
                  history={() => history(proposal)}
                  openSend={() => send(proposal)}
                  mutate={(fn, text) => void mutate(proposal, fn, text)}
                  revise={() => void revise(proposal)}
                  renew={(expiration) => void renew(proposal, expiration)}
                  canRecordManualAcceptance={canRecordManualAcceptance}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
function Card({
  p,
  busy,
  view,
  edit,
  accept,
  history,
  openSend,
  mutate,
  revise,
  renew,
  canRecordManualAcceptance,
}: {
  p: ProposalWithRelations;
  busy: boolean;
  view: () => void;
  edit: () => void;
  accept: () => void;
  history: () => void;
  openSend: () => void;
  mutate: (fn: () => Promise<unknown>, text: string) => void;
  revise: () => void;
  renew: (expiration: string) => void;
  canRecordManualAcceptance: boolean;
}) {
  const { profile } = useAuth();
  const canApprove = hasPermission(profile, "proposals.approve");
  const canSend = hasPermission(profile, "proposals.send");
  const canCreate = hasPermission(profile, "proposals.create");
  const actionable =
    (p.is_current_revision || !p.superseded_at) &&
    !p.archived_at &&
    p.status !== "Archived";
  function promptAction(kind: "changes" | "reject" | "decline" | "renew") {
    const value =
      window.prompt(
        kind === "renew"
          ? "New expiration date (YYYY-MM-DD)"
          : kind === "decline"
            ? "Decline reason"
            : "Approval notes",
      ) ?? "";
    if (kind === "changes")
      mutate(() => requestProposalChanges(p.id, value), "Changes requested.");
    if (kind === "reject")
      mutate(() => rejectProposal(p.id, value), "Proposal rejected.");
    if (kind === "decline")
      mutate(() => markProposalDeclined(p.id, value), "Proposal declined.");
    if (kind === "renew" && value) renew(value);
  }
  return (
    <article className="rounded-xl border border-[#143d1a]/10 bg-white p-4 shadow-sm">
      <button
        type="button"
        onClick={actionable ? view : history}
        className="grid w-full gap-4 text-left md:grid-cols-[minmax(0,1.25fr)_minmax(180px,.9fr)_140px] md:items-center"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-extrabold text-[#143d1a]">{p.proposal_number}</p>
            <Badge t={`V${p.revision_number}`} />
            <StatusBadge status={p.status} />
          </div>
          <p className="mt-2 truncate text-sm font-bold text-neutral-700">
            {p.client_name || "Unnamed client"}
          </p>
          <p className="mt-1 truncate text-xs text-neutral-500">
            {proposalProperty(p)}
          </p>
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-[#143d1a]">
            {p.result.serviceName || "Service not selected"}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {p.division} · {p.frequency}
          </p>
          <p className="mt-2 text-xs text-neutral-500">
            Approval:{" "}
            <span className="font-bold text-neutral-700">
              {p.approval_status}
            </span>
          </p>
        </div>
        <div className="md:text-right">
          <p className="text-xl font-extrabold text-[#143d1a]">
            {money(p.result.perVisitTotal)}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {proposalActivityDate(p)}
          </p>
          <div className="mt-2 flex flex-wrap gap-1 md:justify-end">
            {p.estimate_id && <Badge t="Estimate" />}
            {p.walkthrough_id && <Badge t="Walkthrough" />}
          </div>
        </div>
      </button>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-100 pt-3">
        {actionable && <Action t="Preview" f={view} />}
        {actionable && p.status === "Draft" && (
          <>
            <Action t="Edit" f={edit} />
            <Action
              t={busy ? "Submitting…" : "Submit for Approval"}
              disabled={busy}
              f={() =>
                mutate(
                  () => submitProposalForApproval(p.id),
                  "Submitted for approval.",
                )
              }
            />
          </>
        )}
        {actionable && canApprove &&
          p.status === "Ready for Approval" &&
          p.approval_status === "Pending Approval" && (
            <>
              <Action
                t={busy ? "Approving…" : "Approve"}
                disabled={busy}
                f={() =>
                  mutate(() => approveProposal(p.id), "Proposal approved.")
                }
              />
              <Action
                t="Request Changes"
                disabled={busy}
                f={() => promptAction("changes")}
              />
              {profile?.role === "Master Admin" && <Action
                t="Reject"
                disabled={busy}
                f={() => promptAction("reject")}
              />}
            </>
          )}
        {actionable && canSend &&
          p.status === "Approved" &&
          p.approval_status === "Approved" && (
            <>
              <Action t="Send to Client" f={openSend} />
              <Action t="Print / Save PDF" f={() => printProposal(p)} />
            </>
          )}
        {actionable && (p.status === "Sent" || p.status === "Viewed") && (
          <>
            {canSend && <Action t="Resend Proposal" f={openSend} />}
            {p.client_delivery_snapshot?.automatic_deposit_agreement === true &&
              <ProposalAgreementAction proposalId={p.id} depositEmail={canSend ? p.customer_email : null} proposalNumber={p.proposal_number} />}

            <Action
              t="Viewed"
              f={() => mutate(() => markProposalViewed(p.id), "Marked viewed.")}
            />
            {canRecordManualAcceptance && (
              <Action t="Record Manual Acceptance" f={accept} />
            )}
            <Action t="Decline" f={() => promptAction("decline")} />
            <Action t="Print" f={() => printProposal(p)} />
            {canCreate && <Action t={busy?"Creating…":"Create Revision"} disabled={busy} f={revise} />}
          </>
        )}
        {!actionable && <span className="text-xs font-bold text-neutral-500">Superseded · read-only</span>}
        {actionable && p.status === "Accepted" && (
          <>
            {p.client_delivery_snapshot?.automatic_deposit_agreement === true ? (
              <ProposalAgreementAction proposalId={p.id} depositEmail={canSend ? p.customer_email : null} proposalNumber={p.proposal_number} />
            ) : isRecurringFrequency(p.frequency) ||
            (p.frequency === "One-Time" &&
              /post[- ]construction/i.test(p.result.serviceName)) ? (
              <ProposalAgreementAction proposalId={p.id} autoDraft={p.frequency === "One-Time"} />
            ) : (
              <ProposalJobAction proposalId={p.id} />
            )}
            <Action t="Print / Save PDF" f={() => printProposal(p)} />
          </>
        )}{" "}
        {actionable && p.status === "Expired" && (
          <Action t="Renew" disabled={busy || !canCreate} f={() => promptAction("renew")} />
        )}
        <Action t="History" f={history} />
        {actionable && (
          <Action
            t={busy ? "…" : "Archive"}
            disabled={busy}
            f={() => mutate(() => archiveProposal(p.id), "Proposal archived.")}
          />
        )}
      </div>
    </article>
  );
}
function SharedProposalPreview({
  p,
  close,
}: {
  p: ProposalWithRelations;
  close: () => void;
}) {
  const { profile } = useAuth();
  return (
    <Modal title={p.proposal_number} close={close}>
      {(p.archived_at || p.status === "Archived" || p.superseded_at || !p.is_current_revision) && <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
        Historical / archived proposal — read-only. Open the current revision for any new actions.
      </p>}
      <ProposalDocument document={proposalDocumentFromRecord(p)} />
      <div className="mt-6 print:hidden">
        <ProposalPricingPhotos
          proposalId={p.id}
          status={p.status}
          canManage={canManageProposalPricingPhotos(profile) && !p.archived_at && p.status !== "Archived" && !p.superseded_at && p.is_current_revision}
        />
      </div>
      <button
        type="button"
        onClick={() => window.print()}
        className="mt-5 rounded-lg bg-[#143d1a] px-4 py-2 text-sm font-bold text-white print:hidden"
      >
        Print / Save PDF
      </button>
    </Modal>
  );
}

function SendProposalModal({
  proposal,
  sender,
  close,
  sent,
}: {
  proposal: ProposalWithRelations;
  sender: string;
  close: () => void;
  sent: (notice: string) => void;
}) {
  const email = proposal.customer_email || "";
  const phone = proposal.customer_phone || "";
  const [subject, setSubject] = useState(
    `StudioScrubz Proposal Ready - ${proposal.client_name || proposal.client?.first_name || proposal.proposal_number}`,
  );
  const [body, setBody] = useState(
    `Hello ${proposal.client?.first_name || proposal.client_name || "Client"},\n\nThank you for the opportunity to work with you.\n\nYour StudioScrubz proposal is ready for review. It includes the service scope and pricing prepared for your property or project.\n\nPlease use the secure link below to review the proposal. If you have any questions or would like to discuss any part of the scope, feel free to contact us before accepting.\n\nNo mess. No stress.\n\nStudioScrubz`,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = useMemo(
    () =>
      validClientToken(
        proposal.client_access_token,
        proposal.client_access_token_expires_at,
      )
        ? proposal.client_access_token!
        : generateSecureClientToken(),
    [proposal],
  );
  const expiresAt = useMemo(
    () =>
      validClientToken(
        proposal.client_access_token,
        proposal.client_access_token_expires_at,
      )
        ? proposal.client_access_token_expires_at!
        : clientTokenExpiration(),
    [proposal],
  );
  const deliveryRequestId = useMemo(
    () => `proposal-${proposal.id}-${crypto.randomUUID()}`,
    [proposal.id],
  );
  const reviewUrl = `${getPublicSiteUrl()}/proposal/${token}`;
  const depositCents = proposal.frequency === "One-Time" ? invoiceDepositCents(proposal.result.perVisitTotal) : 0;
  const depositNotice = depositCents > 0
    ? `A 25% Zelle deposit of ${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(depositCents / 100)} is due before service begins. Your Service Agreement email includes payment instructions.`
    : "";

  async function submit() {
    if (depositCents > 0 && !/^\S+@\S+\.\S+$/.test(email.trim())) {
      return setError("Add a valid customer email before sending the proposal and Service Agreement.");
    }
    if (!email && !phone)
      return setError(
        "Customer does not have an email address or phone number on file.",
      );
    setBusy(true);
    setError(null);
    try {
      const snapshot = proposalDeliverySnapshot(proposal);
      const result = await deliverDocument({
        documentType: "Proposal",
        documentId: proposal.id,
        documentNumber: proposal.proposal_number,
        clientId: proposal.client_id,
        propertyId: proposal.property_id,
        email,
        phone,
        subject: subject.trim(),
        messageBody: [body.trim(), depositNotice].filter(Boolean).join("\n\n"),
        publicUrl: reviewUrl,
        publicLinkLabel: "Review Proposal",
        requestId: deliveryRequestId,
        prepare: async (channel, recipient) => {
          void channel; void recipient;
          await prepareProposalDelivery(proposal.id, {
            token,
            expiresAt,
            snapshot,
          });
        },
        complete: async (channel, recipient) => {
          await markProposalSent(proposal.id, channel, {recipient,sender,token,expiresAt,snapshot});
        },
      });
      if (depositCents > 0) {
        try {
          const agreementSent = await sendProposalDepositAgreement(proposal.id, proposal.proposal_number, email.trim());
          if (!agreementSent) throw new Error("Agreement delivery was skipped.");
          sent(`${result.message} Service Agreement email sent.`);
        } catch (cause) {
          console.error("Proposal sent but Service Agreement email failed", cause);
          setError("The proposal was sent. The Service Agreement email did not complete. Retry Send to finish the handoff.");
          setBusy(false);
        }
      } else {
        sent(result.message);
      }
    } catch (caught) {
      console.error("Proposal delivery failed", caught);
      setError(msg(caught, "Proposal delivery could not be completed."));
      setBusy(false);
    }
  }
  return (
    <Modal title={`Send Proposal ${proposal.proposal_number}`} close={close}>
      <div className="space-y-5">
        <ProposalDocument document={proposalDocumentFromRecord(proposal)} />
        <DeliverySummary email={email} phone={phone} />
        <label className="block text-sm font-bold">
          Subject
          <input
            className={`${input} mt-2`}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </label>
        <label className="block text-sm font-bold">
          Editable Message
          <textarea
            className="mt-2 min-h-36 w-full rounded-lg border border-neutral-200 p-3 font-normal"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <div>
          <p className="text-sm font-bold">Review Proposal</p>
          <p className="mt-1 break-all rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">
            {reviewUrl}
          </p>
        </div>
        {error && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-3 print:hidden">
          <button
            type="button"
            disabled={busy || (!email && !phone)}
            onClick={() => void submit()}
            className="rounded-lg bg-[#143d1a] px-5 py-2.5 font-bold text-white disabled:opacity-50"
          >
            {busy ? "Sending…" : proposal.sent_at ? "Resend" : "Send"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg border px-4 py-2 font-bold text-[#143d1a]"
          >
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={close}
            className="rounded-lg border px-4 py-2 font-bold text-[#143d1a]"
          >
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}

function DeliverySummary({ email, phone }: { email: string; phone: string }) {
  return (
    <div className="rounded-lg border bg-neutral-50 p-3 text-sm">
      <p className="font-bold text-[#143d1a]">Delivery</p>
      <p className="mt-2">
        {email ? `✓ Email: ${email}` : "— Email: No email address on file"}
      </p>
      <p className="mt-1">
        {phone ? `✓ Text: ${phone}` : "— Text: No phone number on file"}
      </p>
    </div>
  );
}

// Retained for the legacy compact proposal print preview.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function ViewModal({
  p,
  close,
}: {
  p: ProposalWithRelations;
  close: () => void;
}) {
  return (
    <Modal title={p.proposal_number} close={close}>
      <div className="print-proposal">
        <div className="mb-6 flex items-center gap-4 border-b-2 border-[#143d1a] pb-4">
          <StudioScrubzLogo size={88} />
          <div>
            <h1 className="text-2xl font-extrabold text-[#143d1a]">
              StudioScrubz Proposal
            </h1>
            <p>{p.proposal_number}</p>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Details
            title="Customer"
            rows={[
              ["Client", p.client_name ?? "—"],
              ["Phone", p.customer_phone ?? "—"],
              ["Email", p.customer_email ?? "—"],
              ["Property", p.property_name ?? "—"],
            ]}
          />
          <Details
            title="Service"
            rows={[
              ["Service", p.result.serviceName],
              ["Frequency", p.frequency],
              ["Per Visit", money(p.result.perVisitTotal)],
              [
                "Monthly",
                p.result.monthlyTotal ? money(p.result.monthlyTotal) : "—",
              ],
              ["Expiration", p.expiration_date],
            ]}
          />
          <div className="sm:col-span-2">
            <h3 className="font-extrabold text-[#143d1a]">Scope</h3>
            <ul className="mt-2 list-disc pl-5 text-sm">
              {p.result.scope.map((x) => (
                <li key={x.id}>{x.text}</li>
              ))}
            </ul>
          </div>
          <Details
            title="Terms"
            rows={Object.entries(p.result.terms).map(([k, v]) => [human(k), v])}
          />
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="mt-6 rounded-lg bg-[#143d1a] px-4 py-2 text-sm font-bold text-white print:hidden"
        >
          Print / Save PDF
        </button>
      </div>
    </Modal>
  );
}
function AcceptanceModal({
  proposal,
  close,
  saved,
}: {
  proposal: ProposalWithRelations;
  close: () => void;
  saved: () => void;
}) {
  const [method, setMethod] = useState<ManualProposalAcceptanceMethod>("Phone");
  const [acceptedAt, setAcceptedAt] = useState(() => localDateTimeValue(new Date()));
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit() {
    if (!acceptedAt) return setError("The actual acceptance date and time is required.");
    if (!notes.trim()) return setError("Notes or an evidence reference is required.");
    if (!confirmed) return setError("Confirm the client authorized acceptance of this exact proposal revision.");
    setSaving(true);
    setError(null);
    try {
      await recordManualProposalAcceptance(proposal.id, {
        method,
        acceptedAt: new Date(acceptedAt).toISOString(),
        notes: notes.trim(),
        authorizationConfirmed: confirmed,
      });
      saved();
    } catch (x) {
      console.error("Proposal acceptance failed", x);
      setError(msg(x, "Proposal could not be accepted."));
      setSaving(false);
    }
  }
  return (
    <Modal title="Record Manual Acceptance" close={close}>
      <div className="space-y-4">
        <div className="rounded-xl bg-[#edf4ec] p-4 text-sm text-[#143d1a]">
          <p className="font-extrabold">Client</p>
          <p className="mt-1">{proposal.client_name || "Client name unavailable"}</p>
          <p className="mt-2 text-xs">Proposal {proposal.proposal_number} · Revision V{proposal.revision_number}</p>
        </div>
        <label className="block text-sm font-bold text-neutral-700">
          How was confirmation received?
          <select
            value={method}
            onChange={(e) =>
              setMethod(e.target.value as ManualProposalAcceptanceMethod)
            }
            className={`${input} mt-2`}
          >
            {MANUAL_ACCEPTANCE_METHODS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-bold text-neutral-700">
          Actual date and time accepted
          <input type="datetime-local" value={acceptedAt} max={localDateTimeValue(new Date())} onChange={(e) => setAcceptedAt(e.target.value)} className={`${input} mt-2`} />
        </label>
        <label className="block text-sm font-bold text-neutral-700">
          Notes or evidence reference
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} maxLength={2000} className={`${input} mt-2`} placeholder="Record where the authorization can be verified." />
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-[#143d1a]/15 p-4 text-sm font-bold text-neutral-700">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4" />
          <span>I confirm the client explicitly authorized acceptance of this exact proposal revision.</span>
        </label>
        <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">This records acceptance and creates any required agreement and deposit records. It does not send deposit instructions or impersonate the client.</p>
        {error && <Alert text={error} />}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={close}
            className="rounded-lg border px-4 py-2 text-sm font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit()}
            className="rounded-lg bg-[#143d1a] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "Record Acceptance"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
function EditModal({
  p,
  close,
  saved,
}: {
  p: ProposalWithRelations;
  close: () => void;
  saved: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-[#07190a]/70 p-5">
      <div className="mx-auto max-w-6xl rounded-2xl bg-[#f5f6f4] p-6">
        <button onClick={close} className="float-right">
          ×
        </button>
        <ProposalBuilder proposal={p} onSaved={saved} />
      </div>
    </div>
  );
}
function HistoryModal({
  data,
  close,
}: {
  data: { p: ProposalWithRelations; rows: ProposalActivity[]; versions: ProposalWithRelations[] };
  close: () => void;
}) {
  return (
    <Modal title={`History — ${data.p.proposal_number}`} close={close}>
      <div className="mb-5 grid gap-2">
        {data.versions.map((version)=><div key={version.id} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-sm"><b>V{version.revision_number} · {version.proposal_number}</b><span>{version.is_current_revision?`${version.status} · Active`:version.superseded_at?"Superseded":version.status}</span></div>)}
      </div>
      <div className="space-y-3">
        {data.rows.map((x) => (
          <div key={x.id} className="rounded-lg border p-3">
            <p className="font-bold text-[#143d1a]">{x.event_type}</p>
            <p className="text-xs font-bold text-neutral-600">V{x.revision_number} · {x.proposal_number}</p>
            <p className="text-xs text-neutral-500">
              {new Date(x.created_at).toLocaleString()} · {x.performed_by}
            </p>
            {x.description && <p className="mt-1 text-sm">{x.description}</p>}
          </div>
        ))}
      </div>
    </Modal>
  );
}
async function loadAndExpire() {
  let r = await getProposals();
  if (await expireDueProposals(r)) r = await getProposals();
  return r;
}
function compare(a: ProposalWithRelations, b: ProposalWithRelations, s: Sort) {
  if (s === "Oldest")
    return Date.parse(a.created_at) - Date.parse(b.created_at);
  if (s === "Client Name")
    return (a.client_name ?? "").localeCompare(b.client_name ?? "");
  if (s === "Proposal Number")
    return a.proposal_number.localeCompare(b.proposal_number);
  if (s === "Expiration Date")
    return a.expiration_date.localeCompare(b.expiration_date);
  if (s === "Price High to Low")
    return b.result.perVisitTotal - a.result.perVisitTotal;
  if (s === "Price Low to High")
    return a.result.perVisitTotal - b.result.perVisitTotal;
  return Date.parse(b.created_at) - Date.parse(a.created_at);
}
async function loadPageData() {
  const [proposals, proposalIds] = await Promise.all([
    loadAndExpire(),
    getJobProposalIds(),
  ]);
  return { proposals, proposalIds };
}
function printProposal(p: ProposalWithRelations) {
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(
    `<html><head><title>${p.proposal_number}</title><style>body{font-family:Arial;padding:40px;color:#143d1a}h1{border-bottom:3px solid #d4af37;padding-bottom:12px}li{margin:8px 0}</style></head><body><h1>StudioScrubz</h1><h2>Proposal ${p.proposal_number}</h2><p><b>Customer:</b> ${escapeHtml(p.client_name ?? "")}</p><p><b>Property:</b> ${escapeHtml(p.property_name ?? "")}</p><p><b>Service:</b> ${escapeHtml(p.result.serviceName)}</p><p><b>Frequency:</b> ${p.frequency}</p><h3>Scope</h3><ul>${p.result.scope.map((x) => `<li>${escapeHtml(x.text)}</li>`).join("")}</ul><h3>Pricing</h3><p><b>Per Visit:</b> ${money(p.result.perVisitTotal)}</p><p><b>Expiration:</b> ${p.expiration_date}</p><h3>Terms</h3>${Object.values(
      p.result.terms,
    )
      .map((x) => `<p>${escapeHtml(x)}</p>`)
      .join("")}</body></html>`,
  );
  w.document.close();
  w.print();
}
function Header() {
  return <PageHeader title="Open Proposals" description="Review, approve, send, and track StudioScrubz proposals." />;
}
function Summary({ l, v }: { l: string; v: number | string }) {
  return (
    <article className="rounded-2xl border border-[#143d1a]/10 bg-white p-5 shadow-[0_8px_25px_rgba(20,61,26,.045)]">
      <p className="text-[10px] font-extrabold uppercase tracking-[.1em] text-neutral-500 sm:text-xs">
        {l}
      </p>
      <p className="mt-5 text-3xl font-extrabold text-[#143d1a]">{v}</p>
    </article>
  );
}
function Filter({
  v,
  set,
  opts,
}: {
  v: string;
  set: (x: string) => void;
  opts: readonly string[];
}) {
  return (
    <select value={v} onChange={(e) => set(e.target.value)} className={input}>
      {opts.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
}
function Action({
  t,
  f,
  disabled = false,
}: {
  t: string;
  f: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={f}
      className="rounded border px-2 py-1 text-[10px] font-bold text-[#143d1a] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {t}
    </button>
  );
}
function Badge({ t }: { t: string }) {
  return (
    <span className="rounded-full bg-[#edf4ec] px-2 py-1 text-[10px] font-bold text-[#143d1a]">
      {t}
    </span>
  );
}
function StatusBadge({ status }: { status: ProposalStatus }) {
  const tone = status === "Accepted" ? "success" : status === "Declined" ? "danger" : status === "Expired" ? "neutral" : status === "Ready for Approval" ? "warning" : status === "Approved" || status === "Sent" || status === "Viewed" ? "info" : "brand";
  return <SharedStatusBadge status={status} tone={tone} />;
}
function proposalProperty(p: ProposalWithRelations): string {
  return p.property
    ? [p.property.property_name, p.property.address].filter(Boolean).join(" · ")
    : p.property_name || "Deleted Property";
}
function proposalActivityDate(p: ProposalWithRelations): string {
  if (p.accepted_at) return `Accepted ${formatDateTime(p.accepted_at)}`;
  if (p.declined_at) return `Declined ${formatDateTime(p.declined_at)}`;
  if (p.expired_at) return `Expired ${formatDateTime(p.expired_at)}`;
  if (p.viewed_at) return `Viewed ${formatDateTime(p.viewed_at)}`;
  if (p.sent_at) return `Sent ${formatDateTime(p.sent_at)}`;
  if (p.status === "Ready for Approval" || p.status === "Approved")
    return `Submitted ${formatDate(p.updated_at)}`;
  return `Created ${formatDate(p.created_at)}`;
}
function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(
    new Date(value),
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
function Loading() {
  return (
    <div className="space-y-3 p-5" aria-label="Loading proposals">
      {[1, 2, 3].map((item) => (
        <div
          key={item}
          className="h-24 animate-pulse rounded-xl bg-neutral-100"
        />
      ))}
    </div>
  );
}
function Empty() {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center text-center">
      <span className="mb-5 h-1 w-10 rounded-full bg-[#d4af37]" />
      <h2 className="font-extrabold text-[#143d1a]">
        No open proposals match these filters
      </h2>
      <p className="mt-2 text-sm text-neutral-500">
        Adjust search or filters to see other open proposal work.
      </p>
    </div>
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
    <div className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-[#07190a]/70 p-5">
      <section className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6">
        <button onClick={close} className="float-right text-xl">
          ×
        </button>
        <h2 className="mb-6 text-xl font-extrabold text-[#143d1a]">{title}</h2>
        {children}
      </section>
    </div>
  );
}
function Details({ title, rows }: { title: string; rows: string[][] }) {
  return (
    <section>
      <h3 className="font-extrabold text-[#143d1a]">{title}</h3>
      {rows.map(([a, b]) => (
        <div key={a} className="mt-2 flex justify-between gap-4 text-sm">
          <span className="text-neutral-500">{a}</span>
          <b className="text-right">{b}</b>
        </div>
      ))}
    </section>
  );
}
function money(v: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(v);
}
function localDateTimeValue(value: Date) {
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 16);
}
function human(k: string) {
  return k.replace(/([A-Z])/g, " $1").replace(/^./, (x) => x.toUpperCase());
}
function msg(x: unknown, f: string) {
  if (x instanceof Error) return x.message;
  if (x && typeof x === "object" && "message" in x) {
    const message = (x as { message?: unknown }).message;
    if (typeof message === "string" && message.trim() && message.length <= 500)
      return message.trim();
  }
  return f;
}
function escapeHtml(x: string) {
  return x.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] ?? c,
  );
}
const input =
  "h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm outline-none focus:border-[#d4af37]";
