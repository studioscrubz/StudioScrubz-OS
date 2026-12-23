import type { JobWithRelations } from "@/types/job";

// Only actual OS assignments compete for staff. Contractor free/busy (including
// an all-day OFF block) must never disqualify a direct client's visit.
export function assignmentOverlaps(jobs:JobWithRelations[], today:string) {
  const visits = jobs.flatMap(job=>{
    if (job.archived_at || !job.scheduled_date || job.scheduled_date<today || !job.start_time ||
      !["Scheduled","Crew Assigned","In Progress"].includes(job.status) || !(Number(job.estimated_duration)>0)) return [];
    const start = Date.parse(job.scheduled_date+"T"+job.start_time+"Z");
    const staff = new Set([job.assigned_crew_lead_id,job.assigned_employee_id,
      ...(job.job_technicians ?? []).map(tech=>tech.employee_id)].filter(Boolean));
    return [{job,start,end:start+Number(job.estimated_duration)*3600000,staff}];
  }).sort((a,b)=>a.start-b.start);
  const pairs:{first:JobWithRelations;second:JobWithRelations}[]=[];
  for (let i=0;i<visits.length;i++) {
    const first=visits[i];
    for(let j=i+1;j<visits.length && visits[j].start<first.end;j++){
      const second=visits[j];
      if ((first.job.assigned_crew_id && first.job.assigned_crew_id===second.job.assigned_crew_id) ||
        [...first.staff].some(id=>second.staff.has(id))) pairs.push({first:first.job,second:second.job});
    }
  }
  return pairs;
}

export async function overlapKey(first: JobWithRelations, second: JobWithRelations) {
  const visits = [first, second].map(job => JSON.stringify([
    job.id, job.scheduled_date, job.start_time, job.estimated_duration,
    job.assigned_crew_id, job.assigned_employee_id, job.assigned_crew_lead_id,
    (job.job_technicians ?? []).map(tech => tech.employee_id).sort(),
  ])).sort();
  const bytes = new TextEncoder().encode(JSON.stringify(visits));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "schedule-overlap:" + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
}
