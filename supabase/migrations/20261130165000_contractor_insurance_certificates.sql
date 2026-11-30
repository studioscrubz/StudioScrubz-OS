create table public.contractor_insurance_certificates (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.contractor_companies(id),
 certificate_holder text not null, insurance_type text not null, provider text not null, policy_number text,
 effective_date date not null, expires_date date not null check(expires_date>=effective_date),
 additional_insured boolean not null default false, storage_path text not null unique, file_name text not null,
 uploaded_by uuid not null, created_at timestamptz not null default now(), archived_at timestamptz
);
alter table public.contractor_insurance_certificates enable row level security;
revoke all on public.contractor_insurance_certificates from public,anon,authenticated;
grant select,insert,update,delete on public.contractor_insurance_certificates to service_role;
create index contractor_insurance_company_idx on public.contractor_insurance_certificates(company_id,archived_at);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('contractor-insurance-private','contractor-insurance-private',false,3145728,array['application/pdf']);
