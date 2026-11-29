alter table public.employee_background_screenings
  alter column provider set default 'Backgrounds Online';

-- Move cases that have not reached provider authorization or invitation.
update public.employee_background_screenings
set provider = 'Backgrounds Online', updated_at = now()
where provider = 'Checkr'
  and status in ('not_started', 'conditional_offer_issued', 'authorization_pending')
  and authorization_recorded_at is null
  and invitation_at is null
  and provider_reference is null;
