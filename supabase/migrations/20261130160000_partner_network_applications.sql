begin;
create table if not exists public.partner_network_applications (
 id uuid primary key default gen_random_uuid(),
 company_name text not null check (char_length(company_name) between 1 and 200),
 contact_name text not null check (char_length(contact_name) between 1 and 160),
 email text not null check (char_length(email) between 3 and 320),
 phone text not null default '',
 partnership_type text not null check (partnership_type in ('Contracting Partner','Service Partner','Vendor')),
 division text not null check (division in ('Residential','Commercial','Both','Not applicable')),
 details text not null default '',
 status text not null default 'Submitted' check (status in ('Submitted','Under Review','Approved','Declined')),
 review_notes text not null default '',
 reviewed_by uuid,
 reviewed_at timestamptz,
 created_at timestamptz not null default now()
);
alter table public.partner_network_applications enable row level security;
revoke all on public.partner_network_applications from public,anon,authenticated;
grant select,insert,update on public.partner_network_applications to service_role;
create index if not exists partner_network_applications_status_idx on public.partner_network_applications(status,created_at desc);
create table if not exists public.partner_network_rate_limits (
 fingerprint text primary key, window_start timestamptz not null, attempts integer not null
);
alter table public.partner_network_rate_limits enable row level security;
revoke all on public.partner_network_rate_limits from public,anon,authenticated;
grant select,insert,update,delete on public.partner_network_rate_limits to service_role;
create or replace function public.consume_partner_network_rate_limit(p_fingerprint text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 insert into public.partner_network_rate_limits as r values(p_fingerprint,now(),1)
 on conflict(fingerprint) do update set window_start=case when r.window_start<now()-interval '1 hour' then now() else r.window_start end,
 attempts=case when r.window_start<now()-interval '1 hour' then 1 else r.attempts+1 end
 returning attempts into n;
 delete from public.partner_network_rate_limits where window_start<now()-interval '2 days';
 return n<=8;
end; $$;
revoke all on function public.consume_partner_network_rate_limit(text) from public,anon,authenticated;
grant execute on function public.consume_partner_network_rate_limit(text) to service_role;
commit;