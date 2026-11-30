-- New invoices only: use approved contractor payment schedules, retaining payment instructions.
alter table public.contractor_companies alter column payment_terms set default 'Net 7';
update public.contractor_companies set payment_terms='Net 7',updated_at=now() where status='Active' and name in ('BRAVA Home Cleaning','Rose Company');
update public.contractor_companies set payment_terms='Net 45',updated_at=now() where status='Active' and name='LJ Facility Services LLC' and payment_terms is distinct from 'Net 45';
create or replace function private.apply_contractor_invoice_payment_terms() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  v_terms text;
  v_agreement_terms text;
  v_days integer;
begin
  select c.payment_terms into v_terms from public.contractor_companies c where c.client_id=new.client_id and c.status='Active' order by c.updated_at desc limit 1;
  if v_terms is null or v_terms !~* '^Net (7|15|30|45)$' then return new; end if;
  if new.service_agreement_id is not null then
    select a.payment_terms into v_agreement_terms from public.service_agreements a where a.id=new.service_agreement_id;
    if v_agreement_terms is not null and v_agreement_terms !~* '^Net (7|15|30|45)$' then return new; end if;
    if v_agreement_terms ~* '^Net (7|15|30|45)$' then v_terms:=v_agreement_terms; end if;
  end if;
  v_days:=substring(v_terms from '[0-9]+')::integer;
  new.due_date:=new.issue_date+v_days;
  if coalesce(new.terms,'') ~* 'net[[:space:]]+[0-9]+' then
    new.terms:=regexp_replace(new.terms,'net[[:space:]]+[0-9]+','Net '||v_days,'gi');
  else
    new.terms:=concat_ws(E'\n',nullif(new.terms,''),'Payment terms: Net '||v_days||'.');
  end if;
  return new;
end;
$$;
revoke all on function private.apply_contractor_invoice_payment_terms() from public,anon,authenticated;
create trigger contractor_invoice_payment_terms before insert on public.invoices for each row execute function private.apply_contractor_invoice_payment_terms();
