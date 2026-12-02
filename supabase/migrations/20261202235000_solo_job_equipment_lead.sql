create table public.solo_job_equipment_leads (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  technician_id uuid not null references public.employees(id),
  lead_id uuid not null references public.employees(id)
);
alter table public.solo_job_equipment_leads enable row level security;
revoke all on public.solo_job_equipment_leads from public, anon, authenticated;

create function public.get_solo_job_equipment_lead(p_job_id uuid)
returns uuid language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_time_off_manager((select auth.uid())) then
    raise exception 'Management scheduling permission is required.' using errcode='42501';
  end if;
  return (
    select a.lead_id
    from public.solo_job_equipment_leads a
    join public.jobs j on j.id=a.job_id and j.assigned_employee_id=a.technician_id
    where a.job_id=p_job_id and j.assigned_crew_id is null
  );
end $$;

create function public.schedule_job_with_equipment_lead(
  p_job_id uuid, p_scheduled_date date, p_start_time time, p_estimated_duration numeric,
  p_assignment_kind text, p_employee_id uuid, p_crew_id uuid, p_override_reason text,
  p_equipment_lead_id uuid
) returns public.jobs_operational_safe language plpgsql security definer set search_path='' as $$
declare scheduled public.jobs_operational_safe;
begin
  if not private.is_time_off_manager((select auth.uid())) then
    raise exception 'Management scheduling permission is required.' using errcode='42501';
  end if;

  if p_assignment_kind='individual' then
    if not exists (
      select 1 from public.get_eligible_job_tech_options()
      where employee_id=p_equipment_lead_id and operational_role='Crew Lead'
    ) then
      raise exception 'Select an active Crew Lead to clear equipment for this solo job.';
    end if;
  elsif p_equipment_lead_id is not null then
    raise exception 'Select a separate equipment Crew Lead only for solo jobs.';
  end if;

  scheduled := public.schedule_job_with_time_off_protection(
    p_job_id, p_scheduled_date, p_start_time, p_estimated_duration, p_assignment_kind,
    p_employee_id, p_crew_id, p_override_reason
  );

  if p_assignment_kind='individual' then
    insert into public.solo_job_equipment_leads(job_id, technician_id, lead_id)
    values(p_job_id, p_employee_id, p_equipment_lead_id)
    on conflict (job_id) do update set technician_id=excluded.technician_id, lead_id=excluded.lead_id;
  else
    delete from public.solo_job_equipment_leads where job_id=p_job_id;
  end if;

  return scheduled;
end $$;

revoke all on function public.get_solo_job_equipment_lead(uuid),
  public.schedule_job_with_equipment_lead(uuid,date,time,numeric,text,uuid,uuid,text,uuid)
  from public, anon, authenticated;
grant execute on function public.get_solo_job_equipment_lead(uuid),
  public.schedule_job_with_equipment_lead(uuid,date,time,numeric,text,uuid,uuid,text,uuid)
  to authenticated;
