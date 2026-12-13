create function private.invoice_notes_with_lj_work_orders(
  p_invoice_id uuid, p_client_id uuid, p_job_id uuid, p_notes text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  work_orders text;
  work_order_label constant text := '^[[:blank:]]*LJ work order number:[[:blank:]]*';
  work_order_pattern constant text := '([A-Z0-9]+(?:-[A-Z0-9]+){2,})[[:blank:]]*\r?$';
begin
  if not exists (
    select 1 from public.contractor_companies company
    where company.client_id = p_client_id
      and lower(btrim(company.name)) = 'lj facility services llc'
  ) then
    return p_notes;
  end if;

  with linked_jobs as (
    select p_job_id as id where p_job_id is not null
    union
    select line.job_id from public.invoice_job_lines line
    where line.invoice_id = p_invoice_id
  ), work_order_numbers as (
    select distinct upper(found.parts[1]) as number
    from linked_jobs
    join public.jobs job on job.id = linked_jobs.id and job.client_id = p_client_id
    cross join lateral regexp_matches(job.internal_notes, work_order_label || work_order_pattern, 'gin') found(parts)
  )
  select string_agg('LJ work order number: ' || job_order.number, E'\n' order by job_order.number)
  into work_orders
  from work_order_numbers job_order
  where not exists (
    select 1
    from regexp_matches(p_notes, work_order_label || work_order_pattern, 'gin') existing(parts)
    where upper(existing.parts[1]) = job_order.number
  );

  if work_orders is null then
    return p_notes;
  end if;

  return concat_ws(E'\n', nullif(btrim(
    regexp_replace(p_notes, work_order_label || E'\\r?\\n', '', 'gin'),
    E' \t\r\n'
  ), ''), work_orders);
end;
$$;

create function private.add_lj_work_orders_to_invoice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.archived_at is null and new.status in ('Draft', 'Open') and new.sent_at is null then
    new.customer_notes := private.invoice_notes_with_lj_work_orders(
      new.id, new.client_id, new.job_id, new.customer_notes
    );
  end if;
  return new;
end;
$$;

create function private.add_lj_work_orders_after_invoice_job_lines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  with notes as materialized (
    select invoice.id, private.invoice_notes_with_lj_work_orders(
      invoice.id, invoice.client_id, invoice.job_id, invoice.customer_notes
    ) as customer_notes
    from public.invoices invoice
    where invoice.id in (select invoice_id from added_lines)
      and invoice.archived_at is null and invoice.status in ('Draft', 'Open')
      and invoice.sent_at is null
  )
  update public.invoices invoice
  set customer_notes = notes.customer_notes
  from notes
  where invoice.id = notes.id and invoice.customer_notes is distinct from notes.customer_notes;
  return null;
end;
$$;

revoke all on function private.invoice_notes_with_lj_work_orders(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function private.add_lj_work_orders_to_invoice() from public, anon, authenticated;
revoke all on function private.add_lj_work_orders_after_invoice_job_lines() from public, anon, authenticated;

create trigger add_lj_work_orders_to_invoice
before insert or update of customer_notes, job_id, client_id on public.invoices
for each row execute function private.add_lj_work_orders_to_invoice();

create trigger add_lj_work_orders_after_invoice_job_lines
after insert on public.invoice_job_lines
referencing new table as added_lines
for each statement execute function private.add_lj_work_orders_after_invoice_job_lines();

-- Fill existing unsent invoices where a linked LJ job already has its work order number.
with notes as materialized (
  select invoice.id, private.invoice_notes_with_lj_work_orders(
    invoice.id, invoice.client_id, invoice.job_id, invoice.customer_notes
  ) as customer_notes
  from public.invoices invoice
  where invoice.archived_at is null and invoice.status in ('Draft', 'Open')
    and invoice.sent_at is null and invoice.client_access_token is null
    and exists (
      select 1 from public.contractor_companies company
      where company.client_id = invoice.client_id
        and lower(btrim(company.name)) = 'lj facility services llc'
    )
)
update public.invoices invoice
set customer_notes = notes.customer_notes
from notes
where invoice.id = notes.id and invoice.customer_notes is distinct from notes.customer_notes;
