alter table public.job_applications
  add column mailing_address jsonb,
  add column applicant_references jsonb;
