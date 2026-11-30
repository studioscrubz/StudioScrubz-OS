-- Keep existing callers on the four-argument overload.
create function public.create_contractor_consolidated_invoice(
  p_client_id uuid,
  p_job_ids uuid[],
  p_issue_date date,
  p_due_date date,
  p_customer_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if char_length(p_customer_notes) > 4000 then
    raise exception 'Invoice Notes must be 4,000 characters or fewer.';
  end if;

  -- The existing function checks caller permissions and source invoice eligibility.
  result := public.create_contractor_consolidated_invoice(p_client_id, p_job_ids, p_issue_date, p_due_date);

  update public.invoices
  set customer_notes = nullif(btrim(p_customer_notes), '')
  where id = (result->>'invoice_id')::uuid
    and client_id = p_client_id
    and status = 'Draft';
  if not found then
    raise exception 'Invoice Notes could not be saved.';
  end if;

  return result;
end;
$$;

revoke all on function public.create_contractor_consolidated_invoice(uuid, uuid[], date, date, text)
from public, anon, authenticated;
grant execute on function public.create_contractor_consolidated_invoice(uuid, uuid[], date, date, text)
to authenticated;
