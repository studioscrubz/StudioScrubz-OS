-- An approved proposal from a reviewed walkthrough owns its final pricing.
CREATE OR REPLACE FUNCTION private.proposal_approval_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  valid_review boolean;
  reviewed_walkthrough boolean := false;
  source_id uuid;
  e public.estimates;
  new_snapshot jsonb;
  old_snapshot jsonb;
BEGIN
 valid_review := current_setting('studioscrubz.proposal_review_rpc',true)='on'
   AND current_user=(SELECT pg_catalog.pg_get_userbyid(proowner) FROM pg_catalog.pg_proc
     WHERE oid='public.review_proposal_approval(uuid,text,text)'::pg_catalog.regprocedure);
 IF tg_op='INSERT' THEN
   IF new.status <> 'Draft' OR new.approval_status <> 'Not Submitted'
      OR new.approved_at IS NOT NULL OR new.approved_by IS NOT NULL
      OR new.sent_at IS NOT NULL OR new.client_access_token IS NOT NULL THEN
     RAISE EXCEPTION 'New proposals must begin unapproved and unsent' USING ERRCODE='42501';
   END IF;
   IF new.approved_pricing_snapshot IS NOT NULL THEN
     RAISE EXCEPTION 'Cannot forge a proposal approval snapshot' USING ERRCODE='42501';
   END IF;
   RETURN new;
 END IF;
 -- Compute approved pricing snapshots inline because this SECURITY INVOKER
 -- trigger cannot EXECUTE private snapshot helpers revoked from authenticated users.
 new_snapshot := pg_catalog.jsonb_build_object(
    'result',new.result,'notes',new.notes,'frequency',new.frequency,
    'expiration_date',new.expiration_date,'estimate_id',new.estimate_id,
    'walkthrough_id',new.walkthrough_id);
 old_snapshot := pg_catalog.jsonb_build_object(
    'result',old.result,'notes',old.notes,'frequency',old.frequency,
    'expiration_date',old.expiration_date,'estimate_id',old.estimate_id,
    'walkthrough_id',old.walkthrough_id);
 IF NOT valid_review AND (new.approved_pricing_snapshot IS DISTINCT FROM old.approved_pricing_snapshot
    OR (new.approval_status='Approved' AND old.approval_status IS DISTINCT FROM new.approval_status)
    OR new.approved_at IS DISTINCT FROM old.approved_at) THEN
   RAISE EXCEPTION 'Proposal approval must be recorded by an authorized reviewer' USING ERRCODE='42501';
 END IF;
 IF old.approval_status='Pending Approval'
    AND new_snapshot IS DISTINCT FROM old_snapshot THEN
   RAISE EXCEPTION 'Pending approval cannot be edited. Request changes first.';
 END IF;
 IF old.approval_status='Approved'
    AND new_snapshot IS DISTINCT FROM old_snapshot
    AND new.status NOT IN ('Accepted','Declined','Archived') THEN
   RAISE EXCEPTION 'Approved proposal pricing is immutable. Create a new draft revision and request approval.';
 END IF;
 IF (new.client_delivery_snapshot IS DISTINCT FROM old.client_delivery_snapshot
       OR (new.status='Sent' AND old.status IS DISTINCT FROM 'Sent')) THEN
   IF new.approval_status<>'Approved' OR new.approved_pricing_snapshot IS NULL
     OR new.approved_pricing_snapshot IS DISTINCT FROM new_snapshot THEN
     RAISE EXCEPTION 'Proposal pricing version has not been approved' USING ERRCODE='42501';
   END IF;
   source_id:=new.estimate_id;
   IF new.walkthrough_id IS NOT NULL THEN
     SELECT w.estimate_id,
            w.status IN ('Completed', 'Proposal Ready')
              AND w.pricing_reviewed_at IS NOT NULL
              AND w.pricing_review IS NOT NULL
              AND w.client_id IS NOT DISTINCT FROM new.client_id
              AND w.property_id IS NOT DISTINCT FROM new.property_id
              AND (new.estimate_id IS NULL OR new.estimate_id IS NOT DISTINCT FROM w.estimate_id)
       INTO source_id, reviewed_walkthrough
       FROM public.walkthroughs w WHERE w.id=new.walkthrough_id;
     IF new.estimate_id IS NOT NULL AND source_id IS NOT NULL AND new.estimate_id<>source_id THEN
       RAISE EXCEPTION 'Proposal linked estimate references disagree';
     END IF;
     source_id:=coalesce(new.estimate_id,source_id);
   END IF;
   IF source_id IS NOT NULL AND NOT coalesce(reviewed_walkthrough, false) THEN
     SELECT * INTO e FROM public.estimates WHERE id=source_id FOR SHARE;
     IF NOT FOUND OR e.approval_status<>'Approved' OR e.approved_pricing_snapshot IS NULL
       OR e.approved_pricing_snapshot IS DISTINCT FROM pg_catalog.jsonb_build_object(
           'client_id',e.client_id,'property_id',e.property_id,
           'customer_first_name',e.customer_first_name,'customer_last_name',e.customer_last_name,
           'customer_address',e.customer_address,'customer_email',e.customer_email,
           'frequency',e.frequency,'service_name',e.service_name,
           'result',e.result,'notes',e.notes,'terms',e.terms
       ) THEN
       RAISE EXCEPTION 'Source estimate requires approval of its current pricing' USING ERRCODE='42501';
     END IF;
   END IF;
 END IF;
 RETURN new;
END $function$
;

-- Close the source estimate in the same transaction that creates the proposal.
CREATE FUNCTION private.convert_walkthrough_source_estimate()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  UPDATE public.estimates e
  SET status = 'Converted', updated_at = statement_timestamp()
  FROM public.walkthroughs w
  WHERE w.id = new.walkthrough_id
    AND w.status IN ('Completed', 'Proposal Ready')
    AND w.pricing_reviewed_at IS NOT NULL
    AND w.pricing_review IS NOT NULL
    AND (new.estimate_id IS NULL OR new.estimate_id = w.estimate_id)
    AND e.id = w.estimate_id
    AND e.client_id IS NOT DISTINCT FROM new.client_id
    AND e.property_id IS NOT DISTINCT FROM new.property_id
    AND w.client_id IS NOT DISTINCT FROM new.client_id
    AND w.property_id IS NOT DISTINCT FROM new.property_id
    AND e.status = 'Open' AND e.archived_at IS NULL;
  RETURN new;
END;
$function$;

REVOKE ALL ON FUNCTION private.convert_walkthrough_source_estimate() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER convert_walkthrough_source_estimate
AFTER INSERT ON public.proposals
FOR EACH ROW WHEN (new.walkthrough_id IS NOT NULL)
EXECUTE FUNCTION private.convert_walkthrough_source_estimate();

-- Repair estimates already handed off to active, current walkthrough proposals.
UPDATE public.estimates e
SET status = 'Converted', updated_at = statement_timestamp()
FROM public.walkthroughs w
JOIN public.proposals p ON p.walkthrough_id = w.id
WHERE e.id = w.estimate_id
    AND w.status IN ('Completed', 'Proposal Ready')
    AND w.pricing_reviewed_at IS NOT NULL
    AND w.pricing_review IS NOT NULL
    AND (p.estimate_id IS NULL OR p.estimate_id = w.estimate_id)
    AND e.client_id IS NOT DISTINCT FROM p.client_id
    AND e.property_id IS NOT DISTINCT FROM p.property_id
    AND w.client_id IS NOT DISTINCT FROM p.client_id
    AND w.property_id IS NOT DISTINCT FROM p.property_id
    AND p.archived_at IS NULL AND p.is_current_revision
    AND p.status NOT IN ('Declined', 'Archived')
    AND e.status = 'Open' AND e.archived_at IS NULL;
