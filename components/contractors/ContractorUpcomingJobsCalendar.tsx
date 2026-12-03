"use client";

import { useState } from "react";
import { formatTime12Hour } from "@/lib/formatTime";
import type { ContractorScheduledJob } from "@/lib/contractors/scheduledJobs";

type ScheduledJob = Omit<ContractorScheduledJob, "location"> & { location?: string | null };

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pacific = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
});
const monthLabel = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });

function pacificDate() {
  const parts = pacific.formatToParts(new Date());
  const get = (type: "year" | "month" | "day") => parts.find(part => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function ContractorUpcomingJobsCalendar({ jobs, onOpenJob }: {
  jobs: ScheduledJob[];
  onOpenJob?: (job: ScheduledJob) => void;
}) {
  const today = pacificDate();
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [selected, setSelected] = useState<string | null>(null);
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const jobsByDate = new Map<string, ScheduledJob[]>();

  for (const job of jobs) {
    const date = job.scheduled_date;
    const existing = jobsByDate.get(date);
    if (existing) existing.push(job);
    else jobsByDate.set(date, [job]);
  }

  const dates = [...jobsByDate.keys()].sort();
  const nextDate = dates.find(date => date >= today);
  const selectedDate = selected ?? dates.find(date => date.startsWith(month)) ?? null;
  const selectedJobs = (selectedDate ? jobsByDate.get(selectedDate) ?? [] : []).slice()
    .sort((left, right) => (left.start_time ?? "99:99").localeCompare(right.start_time ?? "99:99"));

  function moveMonth(offset: number) {
    setMonth(new Date(Date.UTC(year, monthNumber - 1 + offset, 1)).toISOString().slice(0, 7));
    setSelected(null);
  }

  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <button type="button" aria-label="Previous month" className="min-h-10 rounded-lg border px-3 font-bold" onClick={() => moveMonth(-1)}>‹</button>
      <h3 className="text-center font-bold text-[#143d1a]" aria-live="polite">{monthLabel.format(first)}</h3>
      <button type="button" aria-label="Next month" className="min-h-10 rounded-lg border px-3 font-bold" onClick={() => moveMonth(1)}>›</button>
    </div>
    <div className="grid grid-cols-7 gap-1 text-center">
      {weekdays.map(day => <span key={day} className="text-[11px] font-bold text-neutral-600">{day}</span>)}
      {Array.from({length:first.getUTCDay()}, (_, index) => <span key={`empty-${index}`} aria-hidden="true"/>)}
      {Array.from({length:days}, (_, index) => {
        const date = `${month}-${String(index + 1).padStart(2, "0")}`;
        const count = jobsByDate.get(date)?.length ?? 0;
        const highlighted = date === selectedDate;
        return <button key={date} type="button"
          aria-label={`${dayLabel.format(new Date(`${date}T00:00:00Z`))}, ${count} scheduled ${count === 1 ? "job" : "jobs"}`}
          aria-current={date === today ? "date" : undefined} aria-pressed={highlighted}
          className={`flex min-h-11 min-w-0 flex-col items-center justify-center rounded-md border px-0.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#143d1a] ${highlighted ? "border-[#143d1a] bg-[#143d1a] text-white" : count ? "border-green-200 bg-green-50 font-bold text-[#143d1a]" : "border-neutral-100 bg-white text-neutral-700"}`}
          onClick={() => setSelected(date)}>
          <span>{index + 1}</span>
          {count > 0 && <span className="text-[10px] font-semibold leading-tight">{count}<span className="hidden sm:inline"> {count === 1 ? "job" : "jobs"}</span></span>}
        </button>;
      })}
    </div>
    <div className="border-t pt-3" aria-live="polite">
      {selectedDate ? <>
        <h4 className="text-sm font-bold text-[#143d1a]">{dayLabel.format(new Date(`${selectedDate}T00:00:00Z`))}</h4>
        {selectedJobs.length > 0 ? <ul className="divide-y">
          {selectedJobs.map(job => <li key={job.id} className="py-2 text-sm">
            <p className="font-bold">{job.property_name ?? job.service_name ?? job.job_number}</p>
            <p>{formatTime12Hour(job.start_time, "Time pending")}{job.service_name && job.property_name && ` · ${job.service_name}`}</p>
            <p className="break-words text-neutral-600">{job.job_number}{job.location && ` · ${job.location}`}</p>
            {onOpenJob && job.sourceOpportunityId && <button type="button" className="mt-1 font-bold text-[#143d1a] underline" onClick={() => onOpenJob(job)}>View job</button>}
          </li>)}
        </ul> : <p className="mt-1 text-sm text-neutral-600">No jobs scheduled for this day.</p>}
      </> : <p className="text-sm text-neutral-600">No upcoming jobs scheduled this month.</p>}
      {nextDate && !nextDate.startsWith(month) && <button type="button" className="mt-2 text-sm font-bold text-[#143d1a] underline"
        onClick={() => { setMonth(nextDate.slice(0, 7)); setSelected(nextDate); }}>Go to next scheduled job</button>}
    </div>
  </div>;
}
