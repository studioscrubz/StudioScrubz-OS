"use client";

import { useEffect, useState } from "react";
import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasPermission } from "@/lib/auth/permissions";
import { formatTime12Hour } from "@/lib/formatTime";
import {
  createJobFromOccurrence,
  getUpcomingOccurrences,
} from "@/lib/services/serviceOccurrences";
import type { ServiceOccurrenceWithRelations } from "@/types/serviceOccurrence";

export function ScheduleOccurrences() {
  const { profile } = useAuth();
  const canCreateJobs = hasPermission(profile, "jobs.create");
  const [rows, setRows] = useState<ServiceOccurrenceWithRelations[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function load() {
    if (!canCreateJobs) return;
    try {
      const records = await getUpcomingOccurrences(day(), add(day(), 60));

      setRows(
        records.filter(
          (row) =>
            row.agreement.status === "Active" &&
            !row.job_id &&
            !["Skipped", "Cancelled"].includes(row.status)
        )
      );

      setLoadError(null);
    } catch (cause: unknown) {
      console.error("Recurring services failed to load", cause);
      setLoadError(message(cause));
    }
  }

  useOperationalRealtime(
    ["service_occurrences", "service_agreements", "jobs"],
    load
  );

  useEffect(() => {
    if (!canCreateJobs) return;
    let active = true;

    void getUpcomingOccurrences(day(), add(day(), 60))
      .then((records) => {
        if (active) {
          setLoadError(null);
          setRows(
            records.filter(
              (row) =>
                row.agreement.status === "Active" &&
                !row.job_id &&
                !["Skipped", "Cancelled"].includes(row.status)
            )
          );
        }
      })
      .catch((cause: unknown) => {
        console.error("Recurring services failed to load", cause);
        if (active) setLoadError(message(cause));
      });

    return () => {
      active = false;
    };
  }, [canCreateJobs]);

  async function create(id: string) {
    setActionError(null);

    try {
      await createJobFromOccurrence(id);

      setRows((current) =>
        current.filter((row) => row.id !== id)
      );
    } catch (cause: unknown) {
      console.error("Recurring service Job creation failed", cause);
      setActionError(message(cause));
    }
  }

  if (!canCreateJobs) return null;

  const clientNameFor = (row: ServiceOccurrenceWithRelations) =>
    row.agreement.client?.company_name?.trim() ||
    [row.agreement.client?.first_name, row.agreement.client?.last_name]
      .filter(Boolean).join(" ").trim() || "Client not listed";
  const visibleRows = [...rows]
    .sort((a, b) => clientNameFor(a).localeCompare(clientNameFor(b)) ||
      a.scheduled_date.localeCompare(b.scheduled_date) ||
      (a.scheduled_start_time || "").localeCompare(b.scheduled_start_time || ""));

  return (
    <section className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2">
      <h2 className="flex items-center justify-between gap-2 text-sm font-bold text-[var(--brand-green)]">
        Upcoming Recurring Services <span className="rounded-full bg-[var(--brand-green)] px-2 py-0.5 text-xs text-white tabular-nums">{rows.length}</span>
      </h2>

      {loadError && (
        <p className="text-sm text-red-700">
          Recurring services could not be loaded: {loadError}
        </p>
      )}

      {actionError && (
        <p className="text-sm text-red-700">
          {actionError}
        </p>
      )}

      <div className="mt-2 divide-y divide-[var(--border)]">
        {visibleRows.map((row) => {
          const clientName = clientNameFor(row);

          return (
            <article
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 py-2"
              key={row.id}
            >
              <div className="min-w-0 flex-1 basis-40"><b className="text-xs text-[var(--brand-green)] break-words">{clientName}</b>
              <p className="text-xs font-medium">{row.agreement.service_name}</p>
              <p className="text-[11px] text-[var(--muted)]">
                {row.scheduled_date} - {formatTime12Hour(row.scheduled_start_time)}
              </p>

              <p className="text-[10px] text-[var(--muted)]">
                {row.agreement.agreement_number}
              </p></div>

              <div className="flex shrink-0 flex-wrap gap-1">
                {canCreateJobs && (
                  <button
                    className="rounded-md bg-[var(--brand-green)] px-2 py-1.5 text-[11px] font-bold text-white"
                    onClick={() => void create(row.id)}
                  >
                    Create Job
                  </button>
                )}

                <a
                  className="rounded-md border border-[var(--border)] px-2 py-1.5 text-[11px] font-bold"
                  href="/agreements"
                >
                  View Agreement
                </a>
              </div>
            </article>
          );
        })}
      </div>

      {!rows.length && !loadError && (
        <p className="mt-1 text-xs text-[var(--muted)]">
          No recurring occurrences are awaiting Jobs.
        </p>
      )}
    </section>
  );
}

function message(cause: unknown) {
  return cause instanceof Error && cause.message
    ? cause.message
    : "The request failed. Please try again.";
}

function day() {
  return new Date().toISOString().slice(0, 10);
}

function add(value: string, count: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + count);
  return date.toISOString().slice(0, 10);
}
