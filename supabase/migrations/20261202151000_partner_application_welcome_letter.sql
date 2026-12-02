alter table public.partner_network_applications
  add column if not exists welcome_letter_sent_at timestamptz;
