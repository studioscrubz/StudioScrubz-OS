-- A successful onsite check verifies the current registered geofence for future jobs.
create function private.jobsite_has_verified_gps(p_property_id uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
  select 1
  from private.resolve_jobsite_geofence(p_property_id) target
  join public.jobs previous_job on previous_job.property_id is not null
  join public.jobsite_arrival_checks check_result on check_result.job_id=previous_job.id
  cross join lateral private.resolve_jobsite_geofence(previous_job.property_id) previous
  where previous.property_id=target.property_id
    and check_result.result='Within Radius'
    and check_result.checked_at>=target.updated_at
    and check_result.radius_meters=target.radius_meters
 )
$$;
revoke all on function private.jobsite_has_verified_gps(uuid) from public,anon,authenticated;

create or replace function public.get_jobsite_arrival_summary(p_job_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); employee uuid; job public.jobs;
 setting public.jobsite_geofence_settings; latest public.jobsite_arrival_checks; can_manage boolean;
begin
 select p.employee_id into employee from public.user_profiles p where p.id=actor and p.is_active;
 if not found then raise exception 'Active account required.' using errcode='42501'; end if;
 select * into job from public.jobs j where j.id=p_job_id and j.archived_at is null;
 if not found then raise exception 'Job not found.'; end if;
 can_manage:=private.jobsite_manager(actor);
 if not can_manage and (employee is null or not private.jobsite_employee_authorized(job,employee)) then
  raise exception 'Job access denied.' using errcode='42501';
 end if;
 select * into setting from private.resolve_jobsite_geofence(job.property_id);
 if employee is not null then
  select * into latest from public.jobsite_arrival_checks c
    where c.job_id=p_job_id and c.employee_id=employee
    order by c.checked_at desc,c.id desc limit 1;
 end if;
 return jsonb_build_object(
   'configured',setting.property_id is not null,
   'siteVerified',private.jobsite_has_verified_gps(job.property_id),
   'radiusMeters',setting.radius_meters,
   'lastCheck',case when latest.id is null then null else
    jsonb_build_object('result',latest.result,'checkedAt',latest.checked_at,
      'distanceMeters',round(latest.distance_meters::numeric,1),
      'accuracyMeters',latest.reported_accuracy_meters) end,
   'manager',can_manage,
   'employeeChecks',case when can_manage then (
     select coalesce(jsonb_agg(jsonb_build_object(
       'employeeId',c.employee_id,'result',c.result,'checkedAt',c.checked_at,
       'distanceMeters',round(c.distance_meters::numeric,1),'accuracyMeters',c.reported_accuracy_meters
     ) order by c.checked_at desc),'[]'::jsonb)
     from public.jobsite_arrival_checks c where c.job_id=p_job_id
   ) else '[]'::jsonb end,
   'exceptions',case when can_manage then (
     select coalesce(jsonb_agg(jsonb_build_object('employeeId',x.employee_id,'approvedAt',x.approved_at)
       order by x.approved_at desc),'[]'::jsonb)
     from public.jobsite_arrival_exceptions x where x.job_id=p_job_id
   ) else '[]'::jsonb end
 );
end $$;

create or replace function private.require_job_start_gps(p_job_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_property uuid;
begin
 select j.property_id into v_property from public.jobs j where j.id=p_job_id and j.archived_at is null;
 if v_property is null then raise exception 'A linked property is required before job start'; end if;
 if not exists(select 1 from private.resolve_jobsite_geofence(v_property)) then
  raise exception 'Property GPS must be registered before starting this job';
 end if;
 if not private.jobsite_has_verified_gps(v_property) then
  raise exception 'Verify the site on-site using GPS before starting its first job';
 end if;
end $$;
revoke all on function private.require_job_start_gps(uuid) from public,anon,authenticated;
