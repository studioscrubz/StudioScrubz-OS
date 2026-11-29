create or replace function private.inventory_job_worker(p_job uuid) returns uuid
language sql stable security definer set search_path='' as $$
  select case when j.assigned_crew_id is null then j.assigned_employee_id
              else coalesce(j.assigned_crew_lead_id, c.crew_lead_id) end
  from public.jobs j
  left join public.crews c on c.id = j.assigned_crew_id
  where j.id = p_job and j.archived_at is null
    and j.status not in ('Completed', 'Cancelled', 'Archived')
$$;
