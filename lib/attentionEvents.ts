"use client";

export const ATTENTION_REFRESH_EVENT = "studioscrubz:attention-refresh";

export function notifyAttentionRefresh(): void {
  window.dispatchEvent(new Event(ATTENTION_REFRESH_EVENT));
}

export const JOB_PROGRESS_CHANGED_EVENT = "studioscrubz:job-progress-changed";

export function notifyJobProgressChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(JOB_PROGRESS_CHANGED_EVENT));
}
