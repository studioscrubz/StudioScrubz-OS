create table public.daily_equipment_preparations (
  lead_id uuid not null references public.employees(id),
  work_date date not null,
  time_entry_id uuid not null unique references public.time_entries(id),
  submitted_at timestamptz,
  requirements jsonb,
  primary key (lead_id, work_date)
);
create table public.equipment_preparation_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.user_profiles(id),
  lead_id uuid not null,
  work_date date not null,
  created_at timestamptz not null default now(),
  unique (recipient_user_id, lead_id, work_date),
  foreign key (lead_id, work_date) references public.daily_equipment_preparations(lead_id, work_date)
);
alter table public.daily_equipment_preparations enable row level security;
alter table public.equipment_preparation_notifications enable row level security;
revoke all on public.daily_equipment_preparations, public.equipment_preparation_notifications from public, anon, authenticated;
grant select on public.equipment_preparation_notifications to authenticated, service_role;
create policy equipment_preparation_recipient_read on public.equipment_preparation_notifications
for select to authenticated using (recipient_user_id=(select auth.uid()));

create function private.equipment_preparation_day() returns date
language sql stable set search_path='' as $$
  select (now() at time zone 'America/Los_Angeles')::date
$$;

create function private.equipment_preparation_lead(p_job uuid) returns uuid
language sql stable security definer set search_path='' as $$
  select case when j.assigned_crew_id is null then a.lead_id else c.crew_lead_id end
  from public.jobs j
  left join public.crews c on c.id=j.assigned_crew_id and c.status='Active' and c.archived_at is null
  left join public.solo_job_equipment_leads a on a.job_id=j.id and a.technician_id=j.assigned_employee_id
  where j.id=p_job and j.archived_at is null and j.status not in ('Cancelled','Archived')
$$;

-- Older clients may still call this when opening a job checklist.
create or replace function public.inventory_begin_preparation(p_job uuid) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if not private.inventory_kit_custodian() or public.current_employee_id() is distinct from private.inventory_job_worker(p_job) then
    raise exception 'Assigned verifier required' using errcode='42501';
  end if;
  return null;
end $$;

create function private.equipment_preparation_requirements(p_job uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_kit text; specialties text[]; result jsonb; begin
 select s.kit_id,s.specialty_items into v_kit,specialties from public.job_inventory_kit_scope s where s.job_id=p_job;
 if v_kit is null then
 select d.id into v_kit from public.technician_kit_definitions d join public.jobs j on j.id=p_job and j.division='Residential' and j.service_name=any(d.service_names);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('key',x.key,'name',x.name,'minimum',x.minimum,'target',x.target,'threshold',x.threshold,'unit',x.unit,'version',x.version) order by x.key),'[]'::jsonb) into result from (
 select i.item_key as key,i.item_name as name,coalesce(m.minimum_quantity,i.target) as minimum,i.target,i.restock_at as threshold,i.unit,i.standard_version as version
 from public.technician_kit_standard_items i left join public.technician_kit_members m on m.item_key=i.item_key and m.kit_id=v_kit
 where (m.item_key is not null or i.item_key=any(coalesce(specialties,'{}'))) and i.item_key<>'microfiber'
 union all
 select i.item_key,i.item_name,1,i.target,i.restock_at,i.unit,i.standard_version from public.technician_kit_standard_items i
 where i.stock_state='clean' and exists(select 1 from public.technician_kit_members where kit_id=v_kit and item_key='microfiber')
 union all
 select 'catalog:'||c.item_name,c.item_name,1,1,null,'each','existing-catalog'
 from public.equipment_checklist_catalog c join public.jobs j on j.id=p_job
 where v_kit is null and c.active and (
  c.service_type='General'
  or (j.service_name ilike '%pressure%' and c.service_type='Pressure Washing')
  or (j.service_name ilike '%construction%' and c.service_type='Post-Construction')
  or (j.service_name ilike '%commercial%' and c.service_type='Commercial')
  or (j.service_name ilike '%move%' and c.service_type='Move-In/Out')
 )
 union all select 'safety:labels','Chemical containers correctly identified and labeled',1,1,null,'confirmation','1'
 union all select 'safety:function','Equipment functional and safe for this assignment',1,1,null,'confirmation','1'
 union all select 'safety:adequate','Supplies sufficient for assigned scope of work',1,1,null,'confirmation','1'
 ) x;
 return result;
end $$;

create or replace function public.inventory_job_requirements(p_job uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.inventory_manager() and not (
    private.inventory_kit_custodian() and coalesce(public.current_employee_id()=private.inventory_job_worker(p_job),false)
  ) then raise exception 'Assigned equipment verifier required' using errcode='42501'; end if;
  return private.equipment_preparation_requirements(p_job);
end $$;

create function private.equipment_preparation_jobs(p_lead uuid,p_day date) returns setof uuid
language sql stable security definer set search_path='' as $$
  select j.id from public.jobs j
  where j.scheduled_date=p_day and j.archived_at is null and j.status in ('Scheduled','Crew Assigned')
    and private.equipment_preparation_lead(j.id)=p_lead
  order by j.start_time nulls last,j.id
$$;

create function private.equipment_preparation_checklist(p_lead uuid,p_day date) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(item order by item->>'name',item), '[]'::jsonb)
  from (
    select distinct item
    from private.equipment_preparation_jobs(p_lead,p_day) j(id)
    cross join lateral jsonb_array_elements(private.equipment_preparation_requirements(j.id)) as r(item)
  ) as items
$$;

create function public.get_daily_equipment_preparation() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare lead uuid:=public.current_employee_id(); day date:=private.equipment_preparation_day();
        prep public.daily_equipment_preparations;
begin
  if coalesce(public.current_user_role(),'') not in ('Crew Lead','Manager','Master Admin') or not private.inventory_kit_custodian() then
    return null;
  end if;
  select * into prep from public.daily_equipment_preparations where lead_id=lead and work_date=day;
  if prep.submitted_at is not null then return null; end if;
  if prep.time_entry_id is not null then
    return jsonb_build_object('clockedIn',true,'requirements',private.equipment_preparation_checklist(lead,day));
  end if;
  if not exists(select 1 from private.equipment_preparation_jobs(lead,day)) then return null; end if;
  return jsonb_build_object('clockedIn',false);
end $$;

create function public.clock_in_daily_equipment_preparation() returns jsonb
language plpgsql security definer set search_path='' as $$
declare lead uuid:=public.current_employee_id(); day date:=private.equipment_preparation_day();
        prep public.daily_equipment_preparations; entry public.time_entries_operational_safe;
begin
  if coalesce(public.current_user_role(),'') not in ('Crew Lead','Manager','Master Admin') or not private.inventory_kit_custodian() then
    raise exception 'Crew Lead access is required.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('job-payroll-employee:'||lead::text,0));
  select * into prep from public.daily_equipment_preparations where lead_id=lead and work_date=day;
  if prep.submitted_at is not null then return null; end if;
  if prep.time_entry_id is null then
    if not exists(select 1 from private.equipment_preparation_jobs(lead,day)) then
      raise exception 'No jobs are assigned to you for equipment preparation today.';
    end if;
    select * into entry from public.clock_in_operational(lead,null,null,'Other',now(),'Paid equipment preparation');
    insert into public.daily_equipment_preparations(lead_id,work_date,time_entry_id)
      values(lead,day,entry.id);
  end if;
  return public.get_daily_equipment_preparation();
end $$;

create function public.submit_daily_equipment_preparation(p_checked jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare lead uuid:=public.current_employee_id(); day date:=private.equipment_preparation_day();
        prep public.daily_equipment_preparations; entry public.time_entries; expected jsonb;
begin
  if coalesce(public.current_user_role(),'') not in ('Crew Lead','Manager','Master Admin') or not private.inventory_kit_custodian() then
    raise exception 'Crew Lead access is required.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('job-payroll-employee:'||lead::text,0));
  select * into prep from public.daily_equipment_preparations where lead_id=lead and work_date=day for update;
  if not found then raise exception 'Clock in for equipment preparation first.'; end if;
  if prep.submitted_at is not null then return; end if;
  expected:=private.equipment_preparation_checklist(lead,day);
  if p_checked is distinct from expected then raise exception 'The checklist changed. Reload it before submitting.'; end if;
  select * into entry from public.time_entries where id=prep.time_entry_id for update;
  if entry.archived_at is not null or entry.status not in ('Open','Completed','Approved') then
    raise exception 'The preparation time card needs management review.';
  end if;
  if entry.status='Open' then
    perform public.clock_out_operational(entry.id,now(),0);
  end if;
  update public.daily_equipment_preparations
    set submitted_at=now(),requirements=expected where lead_id=lead and work_date=day;
  insert into public.equipment_preparation_notifications(recipient_user_id,lead_id,work_date)
    select p.id,lead,day from public.user_profiles p
    left join public.employees e on e.id=p.employee_id
    where p.is_active and (
      p.role='Master Admin'
      or (p.role='Manager' and coalesce(to_jsonb(e)->>'job_title','') ilike '%operations manager%')
    )
    on conflict (recipient_user_id,lead_id,work_date) do nothing;
end $$;

-- Only the dedicated dashboard action may open prep time. Job starts reuse the day's clearance.
create or replace function private.inventory_require_ready(p_job uuid) returns void
language plpgsql security definer set search_path='' as $$
declare lead uuid:=private.equipment_preparation_lead(p_job); day date;
begin
  select scheduled_date into day from public.jobs where id=p_job;
  if auth.uid() is null or lead is null then
    raise exception 'Assign an equipment clearance Crew Lead before starting this job.' using errcode='42501';
  end if;
  if day is distinct from private.equipment_preparation_day() then
    raise exception 'Start Job requires equipment clearance for today. Check the scheduled date.';
  end if;
  if not exists (
    select 1 from public.daily_equipment_preparations p
    join public.time_entries t on t.id=p.time_entry_id
    where p.lead_id=lead and p.work_date=day and p.submitted_at is not null
      and t.archived_at is null and t.clock_out is not null
  ) then raise exception 'The assigned Crew Lead must complete daily equipment preparation before Start Job.'; end if;
  if exists(
    select 1 from public.technician_equipment_assets a
    join public.technician_inventory_locations l on l.id=a.location_id
    join public.jobs j on j.id=p_job
    where (l.employee_id in (lead,j.assigned_employee_id) or l.crew_id=j.assigned_crew_id)
      and a.condition in ('needs_maintenance','out_of_service','missing')
  ) then raise exception 'Resolve unsafe or missing assigned equipment before start.'; end if;
end $$;

revoke all on function private.equipment_preparation_day(), private.equipment_preparation_lead(uuid),
  private.equipment_preparation_requirements(uuid), private.equipment_preparation_jobs(uuid,date),
  private.equipment_preparation_checklist(uuid,date)
  from public,anon,authenticated;
revoke all on function public.get_daily_equipment_preparation(),public.clock_in_daily_equipment_preparation(),
  public.submit_daily_equipment_preparation(jsonb) from public,anon,authenticated;
grant execute on function public.get_daily_equipment_preparation(),public.clock_in_daily_equipment_preparation(),
  public.submit_daily_equipment_preparation(jsonb) to authenticated;


create function private.confirm_daily_preparation_custody(p_job uuid) returns void
language plpgsql security definer set search_path='' as $$
declare j public.jobs; assignment_id uuid; lead_user uuid;
begin
 select * into j from public.jobs where id=p_job for update;
 if not found then raise exception 'Job not found.'; end if;
 if j.status='In Progress' then return; end if;
 perform private.inventory_require_ready(p_job);
 if j.assigned_crew_id is not null then
   perform public.confirm_job_equipment_responsibility_before_inventory(p_job);
   return;
 end if;
 if public.current_employee_id() is distinct from j.assigned_employee_id then
   raise exception 'Assigned technician required.' using errcode='42501';
 end if;
 select p.id into lead_user from public.user_profiles p
  where p.employee_id=private.equipment_preparation_lead(p_job) and p.is_active and p.role in ('Crew Lead','Manager','Master Admin')
  order by p.id limit 1;
 if lead_user is null then raise exception 'The assigned equipment Crew Lead is no longer active.'; end if;
 if exists(select 1 from public.job_equipment_handoffs where job_id=p_job and acknowledged_at is null) then raise exception 'Acknowledge outstanding equipment handoffs first'; end if;
 if exists(select 1 from public.job_equipment_assignments where job_id=p_job and employee_id<>j.assigned_employee_id and released_at is null) then raise exception 'Resolve existing custody before solo assignment'; end if;
 select id into assignment_id from public.job_equipment_assignments where job_id=p_job and employee_id=j.assigned_employee_id and released_at is null;
 if assignment_id is null then
 insert into public.job_equipment_assignments(job_id,employee_id,assigned_by_user_id) values(p_job,j.assigned_employee_id,lead_user) returning id into assignment_id;
 insert into public.job_equipment_assignment_audit(assignment_id,action,actor_user_id,details) values(assignment_id,'Assigned',lead_user,jsonb_build_object('reason','Solo technician accepted equipment custody after inspection'));
 end if;
 insert into public.job_equipment_responsibility_tasks(job_id,responsible_employee_id,status,assigned_at) values(p_job,j.assigned_employee_id,'Assigned',now())
 on conflict(job_id) do update set responsible_employee_id=excluded.responsible_employee_id,status='Assigned',assigned_at=now(),revision=public.job_equipment_responsibility_tasks.revision+1,updated_at=now();
 update public.jobs set equipment_responsibility_confirmed_at=now(),equipment_responsibility_confirmed_by=lead_user where id=p_job;

end $$;
revoke all on function private.confirm_daily_preparation_custody(uuid) from public,anon,authenticated;

create or replace function public.start_operational_job(p_job_id uuid) returns public.jobs_operational_safe language plpgsql security definer set search_path='' as $$ begin
 perform id from public.jobs where id=p_job_id for update;
 perform private.confirm_daily_preparation_custody(p_job_id);
 if exists(select 1 from public.jobs where id=p_job_id and assigned_crew_id is null and assigned_employee_id=public.current_employee_id()) then
 perform private.require_job_start_gps(p_job_id);
 return public.start_operational_job_before_equipment(p_job_id);
 end if;
 return public.start_operational_job_before_inventory(p_job_id);
end $$;
create or replace function public.start_operational_job_with_presence(p_job_id uuid,p_presence jsonb) returns public.jobs_operational_safe language plpgsql security definer set search_path='' as $$ begin
 perform id from public.jobs where id=p_job_id for update;
 perform private.confirm_daily_preparation_custody(p_job_id);
 return public.start_operational_job_with_presence_before_inventory(p_job_id,p_presence);
end $$;

create or replace function private.guard_lead_equipment_job_start() returns trigger language plpgsql security definer set search_path='' as $$
declare worker uuid; begin
 if new.status='In Progress' and old.status is distinct from new.status then
 perform private.inventory_require_ready(new.id);
 worker:=private.inventory_job_worker(new.id);
 if not exists(select 1 from public.job_equipment_responsibility_tasks t join public.user_profiles u on u.id=new.equipment_responsibility_confirmed_by
 where t.job_id=new.id and t.responsible_employee_id=worker and u.employee_id=private.equipment_preparation_lead(new.id) and new.equipment_responsibility_confirmed_at is not null
 and ((new.assigned_crew_id is null and new.assigned_employee_id=worker and t.crew_id is null)
 or exists(select 1 from public.crews c where c.id=new.assigned_crew_id and c.status='Active' and c.archived_at is null
 and c.crew_lead_id=worker and t.crew_id=c.id and t.crew_lead_employee_id=worker))
 and exists(select 1 from public.job_equipment_assignments a where a.job_id=new.id and a.employee_id=worker and a.released_at is null)
 and not exists(select 1 from public.job_equipment_assignments a where a.job_id=new.id and a.employee_id<>worker and a.released_at is null)
 and not exists(select 1 from public.job_equipment_handoffs h where h.job_id=new.id and h.acknowledged_at is null)) then raise exception 'Assigned verifier must confirm equipment custody before starting'; end if;
 end if;
 return new;
end $$;
