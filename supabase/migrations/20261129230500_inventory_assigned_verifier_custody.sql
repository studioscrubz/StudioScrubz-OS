create or replace function public.inventory_job_requirements(p_job uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_kit text; specialties text[]; result jsonb; begin
 if not private.inventory_manager() and not (private.inventory_kit_custodian() and public.current_employee_id()=private.inventory_job_worker(p_job)) then raise exception 'Assigned equipment verifier required' using errcode='42501'; end if;
 select s.kit_id,s.specialty_items into v_kit,specialties from public.job_inventory_kit_scope s where s.job_id=p_job;
 if v_kit is null then
 select d.id into v_kit from public.technician_kit_definitions d join public.jobs_operational_safe j on j.id=p_job and j.division='Residential' and j.service_name=any(d.service_names);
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
 from public.get_job_equipment_catalog(p_job) c where v_kit is null
 union all select 'safety:labels','Chemical containers correctly identified and labeled',1,1,null,'confirmation','1'
 union all select 'safety:function','Equipment functional and safe for this assignment',1,1,null,'confirmation','1'
 union all select 'safety:adequate','Supplies sufficient for assigned scope of work',1,1,null,'confirmation','1'
 ) x;
 return result;
end $$;

create or replace function public.inventory_begin_preparation(p_job uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare payroll public.time_entries; crew uuid; begin
 if not private.inventory_kit_custodian() or public.current_employee_id() is distinct from private.inventory_job_worker(p_job) then raise exception 'Assigned verifier required' using errcode='42501'; end if;
 select assigned_crew_id into crew from public.jobs where id=p_job for update;
 perform public.ensure_employee_platform_active(public.current_employee_id());
 payroll:=public.open_job_payroll_entry(p_job,public.current_employee_id(),crew,now());
 insert into public.technician_inventory_audit(table_name,record_id,actor,after_row) values('inventory_paid_preparation',p_job::text,auth.uid(),jsonb_build_object('payroll_entry_id',payroll.id));
 return payroll.id;
end $$;

create or replace function public.inventory_end_preparation(p_job uuid) returns void language plpgsql security definer set search_path='' as $$ begin
 if not private.inventory_kit_custodian() or public.current_employee_id() is distinct from private.inventory_job_worker(p_job) then raise exception 'Assigned verifier required' using errcode='42501'; end if;
 perform id from public.jobs where id=p_job and status in ('Scheduled','Crew Assigned') for update;
 if not found then raise exception 'Use the existing end-job procedure for a started job'; end if;
 if exists(select 1 from public.time_entries where job_id=p_job and status='Open' and clock_out is null and archived_at is null and employee_id<>public.current_employee_id()) then raise exception 'Management must reconcile other open job payroll entries'; end if;
 perform public.close_job_payroll_entries(p_job,now());
 update public.jobs set equipment_responsibility_confirmed_at=null,equipment_responsibility_confirmed_by=null where id=p_job;
end $$;

create or replace function public.inventory_submit_inspection(p_id uuid,p_job uuid,p_requirements jsonb,p_results jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare expected jsonb; req jsonb; entry jsonb; session_id uuid; payroll_id uuid; passed boolean:=true; previous public.job_inventory_inspections; quantity numeric; begin
 if not private.inventory_kit_custodian() or public.current_employee_id() is distinct from private.inventory_job_worker(p_job) then raise exception 'Assigned verifier required' using errcode='42501'; end if;
 perform id from public.jobs where id=p_job for update;
 perform pg_advisory_xact_lock(hashtextextended('inspection:'||p_id::text,0));
 select * into previous from public.job_inventory_inspections where id=p_id;
 if found then
 if previous.job_id<>p_job or previous.actor<>auth.uid() or previous.requirements<>p_requirements or previous.results<>p_results then raise exception 'Inspection key already used'; end if;
 return previous.ready;
 end if;
 select id into session_id from public.employee_work_sessions where employee_id=public.current_employee_id() and clock_out is null order by clock_in desc limit 1;
 if session_id is null then raise exception 'Clock in for compensated preparation before checking equipment'; end if;
 select id into payroll_id from public.time_entries where employee_id=public.current_employee_id() and job_id=p_job and status='Open' and clock_out is null and archived_at is null order by clock_in desc limit 1;
 if payroll_id is null then raise exception 'Begin paid equipment preparation; platform presence alone is not payable'; end if;
 expected:=public.inventory_job_requirements(p_job);
 if expected<>p_requirements then raise exception 'Kit requirements changed. Reload the checklist'; end if;
 if jsonb_typeof(p_results)<>'array' or jsonb_array_length(p_results)<>jsonb_array_length(expected) or
 (select count(distinct x->>'key') from jsonb_array_elements(p_results) x)<>jsonb_array_length(expected) then raise exception 'Complete each mandatory item exactly once'; end if;
 for req in select * from jsonb_array_elements(expected) loop
 select x into entry from jsonb_array_elements(p_results) x where x->>'key'=req->>'key';
 if entry is null or entry->>'status' is null or entry->>'status' not in ('checked','missing','insufficient','damaged','defective') then raise exception 'Mandatory items cannot be marked Not Needed'; end if;
 if entry->>'status'<>'checked' then
 passed:=false;
 if nullif(btrim(entry->>'notes'),'') is null then raise exception 'Describe each equipment exception'; end if;
 else
 quantity:=(entry->>'quantity')::numeric;
 if quantity is null or quantity::text in ('NaN','Infinity','-Infinity') or quantity<(req->>'minimum')::numeric then passed:=false; end if;
 end if;
 end loop;
 if exists(select 1 from public.technician_equipment_assets a join public.technician_inventory_locations l on l.id=a.location_id
 join public.jobs j on j.id=p_job where (l.employee_id=public.current_employee_id() or l.crew_id=j.assigned_crew_id)
 and a.condition in ('needs_maintenance','out_of_service','missing')) then passed:=false; end if;
 insert into public.job_inventory_inspections(id,job_id,employee_id,actor,work_session_id,payroll_entry_id,requirements,results,ready)
 values(p_id,p_job,public.current_employee_id(),auth.uid(),session_id,payroll_id,expected,p_results,passed);
 update public.jobs set equipment_responsibility_confirmed_at=null,equipment_responsibility_confirmed_by=null where id=p_job;
 return passed;
end $$;

create or replace function public.confirm_job_equipment_responsibility(p_job_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare latest public.job_inventory_inspections; j public.jobs; assignment_id uuid; begin
 if not private.inventory_kit_custodian() or public.current_employee_id() is distinct from private.inventory_job_worker(p_job_id) then raise exception 'Assigned verifier required' using errcode='42501'; end if;
 perform id from public.jobs where id=p_job_id for update;
 select i.* into latest from public.job_inventory_inspections i join public.employee_work_sessions s on s.id=i.work_session_id and s.clock_out is null
 where i.job_id=p_job_id and i.employee_id=public.current_employee_id() order by i.inspection_sequence desc limit 1;
 if latest.id is null or not latest.ready or latest.requirements<>public.inventory_job_requirements(p_job_id) then raise exception 'Complete a safe, current equipment inspection during paid working time'; end if;
 select * into j from public.jobs where id=p_job_id;
 if j.assigned_crew_id is not null then
 perform public.confirm_job_equipment_responsibility_before_inventory(p_job_id);
 else
 if exists(select 1 from public.job_equipment_handoffs where job_id=p_job_id and acknowledged_at is null) then raise exception 'Acknowledge outstanding equipment handoffs first'; end if;
 if exists(select 1 from public.job_equipment_assignments where job_id=p_job_id and employee_id<>j.assigned_employee_id and released_at is null) then raise exception 'Resolve existing custody before solo assignment'; end if;
 select id into assignment_id from public.job_equipment_assignments where job_id=p_job_id and employee_id=j.assigned_employee_id and released_at is null;
 if assignment_id is null then
 insert into public.job_equipment_assignments(job_id,employee_id,assigned_by_user_id) values(p_job_id,j.assigned_employee_id,auth.uid()) returning id into assignment_id;
 insert into public.job_equipment_assignment_audit(assignment_id,action,actor_user_id,details) values(assignment_id,'Assigned',auth.uid(),jsonb_build_object('reason','Solo technician accepted equipment custody after inspection'));
 end if;
 insert into public.job_equipment_responsibility_tasks(job_id,responsible_employee_id,status,assigned_at) values(p_job_id,j.assigned_employee_id,'Assigned',now())
 on conflict(job_id) do update set responsible_employee_id=excluded.responsible_employee_id,status='Assigned',assigned_at=now(),revision=public.job_equipment_responsibility_tasks.revision+1,updated_at=now();
 update public.jobs set equipment_responsibility_confirmed_at=now(),equipment_responsibility_confirmed_by=auth.uid() where id=p_job_id;
 end if;
end $$;
