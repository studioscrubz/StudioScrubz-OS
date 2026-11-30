create table if not exists public.contractor_payment_agreements (
 company_id uuid primary key references public.contractor_companies(id) on delete restrict,
 version text not null, terms text not null, payment_days integer not null check(payment_days between 1 and 45),
 issued_at timestamptz not null default now(), issued_by uuid not null,
 studio_signer text not null, studio_signed_at timestamptz not null default now(),
 partner_signer text, partner_signed_at timestamptz, partner_user_id uuid,
 check ((partner_signer is null and partner_signed_at is null and partner_user_id is null) or (partner_signer is not null and partner_signed_at is not null and partner_user_id is not null))
);
alter table public.contractor_payment_agreements enable row level security;
revoke all on public.contractor_payment_agreements from anon, authenticated;
grant select,insert,update on public.contractor_payment_agreements to service_role;
create table if not exists public.contractor_payment_controls (
 company_id uuid primary key references public.contractor_companies(id) on delete restrict,
 manual_hold boolean not null default false, exception_until timestamptz, exception_reason text, updated_by uuid not null, updated_at timestamptz not null default now(),
 check (exception_until is null or exception_reason is not null)
);
alter table public.contractor_payment_controls enable row level security;
revoke all on public.contractor_payment_controls from anon, authenticated;
grant select,insert,update on public.contractor_payment_controls to service_role;