# Database dependency manifest

One-time Proposal deposits use `prepare_proposal_deposit_agreement_email` (service role only) from `20261110173044_one_time_proposal_deposit_agreement.sql`. It creates or reuses the linked Agreement and Zelle deposit record using the approved delivery snapshot. Apply this migration and `20261110171401_invoice_deposit_checkout.sql` before releasing the matching application.

2026-11-01 Expired Proposal renewal: the authenticated, role-guarded `renew_expired_proposal` RPC is defined by `20261101090000_renew_expired_proposal_as_draft_revision.sql`. It creates a new unapproved Draft revision with a future expiration date while preserving the expired approved source and its history; it does not reopen the source proposal.


2026-10-15 Digital signing addition: `create_in_person_agreement_signing_session`, `get_in_person_agreement_signing_session`, `complete_in_person_agreement_signature`, and the service-role-only `register_validated_agreement_signature` are defined by `20261015141753_in_person_digital_agreement_signing.sql`. The migration adds the locked-down `service_agreement_in_person_signing_sessions` audit relation, the short-lived `service_agreement_validated_signatures` validation-receipt relation, replaces the online acceptance RPC with its five-argument drawn-signature form, and extends immutable Agreement signing provenance.

2026-10-17 inventory refresh: the current application references 192 statically named RPCs and 93 Data API/Realtime relations. All 192 RPCs have a Git-tracked SQL source (170 in migrations and 22 in tracked standalone SQL), and all 93 relations are named by tracked migrations. The representative-signing dependencies `representative_sign_service_agreement` and `get_representative_agreement_signature_by_token` are defined by `20261016140042_representative_agreement_esignatures.sql`. The employee-email relations `employee_email_deliveries` and `employee_email_provider_submissions` are created by `20261017162512_employee_email_communications.sql`. Internal calendar invitation RPCs `respond_to_internal_schedule_invitation` and `get_internal_schedule_invitation_statuses`, plus relations `internal_schedule_event_invitation_deliveries` and `internal_schedule_event_invitation_provider_submissions`, are defined by `20261017181925_internal_schedule_attendee_calendar_invitations.sql`.

2026-10-14 Physical signing addition: `finalize_physical_service_agreement` is defined by the production-aligned `20261014170443_physical_signed_agreements.sql`. The same migration adds `service_agreement_physical_signing_events`, `service_agreement_physical_files`, and the private `signed-agreements` Storage bucket.

2026-10-07 Job deletion eligibility addition: `get_archived_job_permanent_delete_eligibility` is defined by `20261007193000_job_permanent_delete_eligibility.sql`.

2026-10-07 Proposal revision additions: `create_proposal_revision` and `prepare_proposal_delivery` are defined by the unapplied forward migration `20261007194500_proposal_revision_foundation.sql`; that migration also replaces `mark_proposal_sent_for_delivery`, `get_proposal_by_token`, and `accept_proposal_by_token` with revision-aware definitions.

2026-10-09 Proposal activity additions: `record_proposal_view_by_token`, `decline_proposal_by_token`, and the service-role-only `consume_proposal_public_rate_limit` are defined by `20261009100000_proposal_activity_tracker.sql`; that migration also extends `get_proposal_by_token` so a declined proposal remains securely readable through its existing token.

2026-10-06 Crew Presence Phase 0B addition: `start_operational_job_with_presence`, `confirm_job_crew_arrival`, `correct_job_crew_presence`, and `mark_job_crew_left_early` are defined by `20261006152000_job_crew_presence_phase_0b.sql`. These RPCs provide the migration-backed crew presence, arrival, correction, early-departure, and presence-aware Job Start workflow.

2026-10-06 Labor Budget + Tech Performance additions: `calculate_employee_performance_review`, `finalize_employee_performance_review`, and `get_employee_performance_reviews` are defined by `20261006190000_employee_performance_scoring_engine_v1.sql`. `get_employee_performance_workflow`, `respond_to_employee_performance_review`, `create_employee_coaching_record`, and `respond_to_employee_coaching` are defined by `20261006191000_performance_review_workflow_coaching_phase_5.sql`. `job_labor_threshold_events` is defined by `20261006183000_job_labor_threshold_events_phase_2d.sql`. `employee_teamwork_events`, `get_job_employee_participation`, `get_job_performance_evidence`, and `record_job_compliance` are defined by `20261006185000_job_compliance_teamwork_attribution_phase_3def.sql`. These are part of the migration-backed Labor Budget + Tech Performance workflow.

2026-10-05 Communications recovery addition: `communications_email_provider_submissions` is defined by `20261005204522_communications_email_provider_submission_recovery.sql` as a service-role-only durable Resend acceptance journal.

2026-10-02 Phase 3 refresh: Lead Representative weekly payout operations are defined by `20261002160000_lead_representative_weekly_payouts_phase_3.sql`: `get_my_lead_representative_payouts`, `get_lead_commission_payout_management`, `generate_weekly_lead_commission_payouts`, `discard_lead_commission_payout_batch`, `approve_lead_commission_payout_batch`, `mark_lead_commission_payout_paid`, `hold_lead_commission_entry`, `release_lead_commission_entry_hold`, and `create_lead_commission_payout_adjustment`.

2026-10-02 repository refresh: the static application dependency inventory was recomputed from current tracked source and classified against Git-tracked SQL. Recent tracked coverage includes Lead Representative eligibility and self-service (`is_current_lead_representative_eligible`, `get_my_lead_representative_leads`, `get_my_lead_representative_commissions`), Sales Schedule access (`get_sales_schedule_jobs`), and Manager/Crew Lead walkthrough assignment (`get_eligible_walkthrough_assignees`).

2026-09-26 Post-Construction sales-assessment additions: `assessment_history` and `transition_post_construction_assessment` are defined by `20260926031557_post_construction_sales_assessment_workflow.sql`. The migration extends the existing `walkthroughs` Assessment and secure photo-access records rather than introducing competing sales or upload systems.

2026-09-25 Marketing Materials additions: `register_marketing_material_version`, `set_marketing_material_active`, `update_marketing_material_metadata`, `prepare_marketing_material_delivery`, `retry_marketing_material_delivery`, and `mark_marketing_material_delivery` are defined by `20260925131341_marketing_material_deliveries.sql`. The same migration adds the locked-down `marketing_materials`, `marketing_material_versions`, and `marketing_material_deliveries` relations plus the private `marketing-materials-private` Storage bucket.

2026-09-24 Assessment archive addition: `archive_sales_assessment` is defined by `20260924162216_archive_sales_assessment.sql`.

2026-09-24 recruiting additions: `get_job_applications` and `update_job_application` are defined by `20260924142944_lead_generator_applications.sql`. The same migration adds the application relations `job_applications` and `job_application_events`.

2026-09-23 forward-migration additions: `confirm_post_construction_deposit`, `refresh_post_construction_deposit_instructions`, `reverse_post_construction_deposit`, `reopen_post_construction_deposit`, and `mark_service_agreement_sent_for_delivery` are defined by `20260923200258_post_construction_deposit_workflow.sql`. The same migration adds the application relation `proposal_deposit_requirements`; `proposal_deposit_events` is its immutable database audit relation.

Static inventory, regenerated from the repository on 2026-10-17. This is a repository-provenance document, not evidence of the live database state. No remote or local database was queried.

2026-10-07 Master Admin Assessment cleanup addition: `master_admin_permanently_delete_assessment` is defined by `20261007180000_master_admin_permanent_assessment_delete.sql`. It preserves retained downstream business and communication history while detaching optional Assessment provenance.

2026-10-23 Sales approval write-path refresh: the current application references 196 statically named RPCs and 94 Data API/Realtime relations. The service-role-only `service_save_sales_estimate` writer and authenticated `submit_proposal_for_approval` transition are defined by `20261023132000_sales_estimate_approval_guards.sql`. Classification totals are 174 RPCs from tracked migrations, 22 from tracked standalone SQL, and 94 relations from tracked migrations.

2026-10-18 Geoapify route-optimization refresh: the application referenced 194 statically named RPCs and 94 Data API/Realtime relations. The new tracked-migration dependencies were the service-role-only RPCs `claim_porter_geo_provider_request` and `complete_porter_geo_provider_request`, plus the `porter_property_geocodes` relation, all defined by the unapplied forward migration `20261018144352_porter_route_geoapify.sql`.

2026-10-22 Equipment responsibility refresh: the current application references 210 statically named RPCs and 95 Data API/Realtime relations. Equipment workflow RPCs `get_job_equipment_assignments`, `set_job_equipment_responsibility`, `get_job_equipment_confirmation`, `confirm_job_equipment_responsibility`, `get_open_job_equipment_exceptions`, `resolve_job_equipment_exception`, `get_job_equipment_catalog`, `get_job_equipment_responsibility`, `get_my_equipment_responsibility_tasks`, `handoff_job_equipment`, `get_my_equipment_notifications`, `acknowledge_equipment_handoff`, `submit_job_equipment_clearance`, `get_my_job_equipment_checklist`, `save_job_equipment_checklist_progress`, and `get_my_pending_equipment_signouts` are defined by the tracked equipment migrations culminating in `20261022132515_automatic_equipment_responsibility_assignment.sql`. The new Realtime relation `job_equipment_responsibility_tasks` is created by that forward migration. Classification totals are 188 RPCs from tracked migrations, 22 from tracked standalone SQL, and 95 relations from tracked migrations.

2026-10-25 Workforce time-off refresh: the current application references 220 statically named RPCs and 97 Data API/Realtime relations. Time-off RPCs `submit_employee_time_off_request`, `cancel_employee_time_off_request`, `review_employee_time_off_request`, `get_my_employee_time_off_requests`, `get_employee_time_off_review_queue`, `get_approved_employee_absences`, `get_my_time_off_notifications`, `schedule_job_with_time_off_protection`, `update_job_schedule_with_time_off_protection`, and `assign_job_worker_with_time_off_protection`, plus relations `employee_time_off_requests`, `employee_time_off_events`, `employee_time_off_notifications`, and `employee_time_off_schedule_overrides`, are defined by `20261025145923_workforce_time_off_phase_1.sql`. Classification totals are 198 RPCs from tracked migrations, 22 from tracked standalone SQL, and 97 application relations from tracked migrations.

## Classification

- **Tracked migration**: at least one definition is in `supabase/migrations/` and tracked by Git.
- **Tracked standalone only**: the application dependency is defined only in a tracked top-level `supabase/*.sql` script. A fresh migration-only reset cannot reproduce it.
- **Untracked SQL only**: the only definition is in an untracked SQL file.
- **Missing entirely**: application code references the object but no definition was found.
- **Superseded / override**: more than one definition exists; the later intended definition must be established before Phase 2 creates a forward-only migration.

The scan covers statically named `.rpc(...)`, Data API `.from(...)`, Storage bucket constants, and Realtime table registrations in `app/`, `components/`, and `lib/`. Dynamic SQL object construction was not found.

## RPC inventory (212)

### Tracked migration (190)

`accept_proposal_by_token`, `accept_service_agreement_by_token`, `acknowledge_employee_teamwork_event`, `acknowledge_required_announcement`, `add_change_request_item`, `add_field_discovery_media`, `add_job_evidence_media`, `add_porter_visit_photo`, `admin_create_user_profile`, `admin_update_user_profile`, `approve_lead_commission_payout_batch`, `archive_operational_job`, `archive_sales_assessment`, `begin_prospect_enrichment_provider_call`, `calculate_employee_performance_review`, `can_perform_scheduled_walkthrough`, `cancel_job_gps_trip`, `cancel_operational_job`, `classify_job_time_entry_labor`, `complete_in_person_agreement_signature`, `complete_in_progress_job`, `complete_prospect_enrichment_provider_call`, `confirm_post_construction_deposit`, `consume_proposal_public_rate_limit`, `correct_completed_job_master_time`, `create_change_request`, `create_completed_job_invoice`, `create_contractor_consolidated_invoice`, `create_direct_operational_job_v2`, `create_direct_operational_job_with_custom_scope`, `create_employee_coaching_record`, `create_field_discovery`, `create_in_person_agreement_signing_session`, `create_job_evidence`, `create_job_from_accepted_proposal`, `create_job_from_service_occurrence`, `create_job_quality_callback`, `create_lead_commission_payout_adjustment`, `create_porter_route`, `create_porter_visit_v3`, `create_post_construction_draft_agreement`, `create_proposal_revision`, `decide_change_request_by_token`, `decline_proposal_by_token`, `delete_porter_visit`, `delete_property_service_plan`, `delete_unsent_draft_service_agreement`, `discard_lead_commission_payout_batch`, `evaluate_job_labor_thresholds`, `finalize_employee_performance_review`, `finalize_job_scope_completion`, `finalize_physical_service_agreement`, `finish_job_gps_trip`, `generate_due_porter_notifications`, `generate_weekly_lead_commission_payouts`, `get_active_employee_work_sessions`, `get_active_scrub_technicians`, `get_archived_job_permanent_delete_eligibility`, `get_archived_operational_jobs`, `get_assigned_field_walkthroughs`, `get_calendar_completed_history`, `get_change_request_by_token`, `get_company_mileage_rate`, `get_contractor_invoice_eligible_jobs`, `get_current_internal_schedule_access_level`, `get_eligible_job_tech_options`, `get_eligible_walkthrough_assignees`, `get_employee_performance_reviews`, `get_employee_performance_workflow`, `get_financially_handed_off_job_ids`, `get_in_person_agreement_signing_session`, `get_internal_schedule_attendee_options`, `get_invoice_by_token`, `get_job_applications`, `get_job_employee_participation`, `get_job_gps_mileage`, `get_job_gps_trips`, `get_job_live_labor_burn`, `get_job_performance_evidence`, `get_job_performance_rows`, `get_job_quality_evidence`, `get_lead_commission_payout_management`, `get_lead_representatives`, `get_my_lead_representative_commissions`, `get_my_lead_representative_leads`, `get_my_lead_representative_payouts`, `get_my_work_session`, `get_operational_job_ids`, `get_operational_jobs`, `get_or_create_service_label`, `get_porter_assignment_options`, `get_porter_routes`, `get_porter_visits`, `get_proposal_by_token`, `get_proposal_pricing_photos`, `get_proposal_revision_history_by_token`, `get_public_lead_representatives`, `get_reopenable_archived_cancelled_job_ids`, `get_representative_agreement_signature_by_token`, `get_sales_job_proposal_ids`, `get_sales_schedule_jobs`, `get_service_agreement_by_token`, `get_upcoming_client_jobs`, `hold_lead_commission_entry`, `initiate_job_on_my_way`, `is_current_lead_representative_eligible`, `is_public_lead_representative`, `mark_lead_commission_payout_paid`, `mark_marketing_material_delivery`, `mark_messages_read`, `mark_proposal_sent_for_delivery`, `mark_service_agreement_sent_for_delivery`, `master_admin_permanently_delete_archived_record`, `master_admin_permanently_delete_assessment`, `master_admin_permanently_delete_cancelled_job`, `mutate_porter_route`, `mutate_porter_visit`, `prepare_marketing_material_delivery`, `prepare_proposal_delivery`, `reclassify_customer_credit_as_tip`, `record_employee_teamwork_event`, `record_invoice_payment_v2`, `record_job_compliance`, `record_job_customer_feedback`, `record_job_quality_employee_attribution`, `record_proposal_view_by_token`, `record_square_invoice_payment_v2`, `refresh_post_construction_deposit_instructions`, `register_marketing_material_version`, `register_validated_agreement_signature`, `release_lead_commission_entry_hold`, `remove_proposal_pricing_photo`, `reopen_post_construction_deposit`, `representative_sign_service_agreement`, `respond_to_employee_coaching`, `respond_to_employee_performance_review`, `restore_and_reopen_cancelled_job`, `restore_non_archived_cancelled_job`, `retry_marketing_material_delivery`, `return_walkthrough_pricing_to_assessment`, `reverse_post_construction_deposit`, `save_internal_schedule_event`, `save_job_quality_inspection`, `save_mileage_entry_with_stops`, `save_porter_visit_issue`, `save_property_service_plan`, `send_change_request`, `send_company_announcement`, `send_direct_message`, `set_company_mileage_rate`, `set_invoice_job_photo_visibility`, `set_job_worker_assignment`, `set_marketing_material_active`, `set_operational_photos`, `set_proposal_pricing_photo_caption`, `start_direct_conversation`, `start_job_gps_trip`, `start_my_work`, `start_operational_job`, `start_operational_job_with_presence`, `start_or_clock_in_to_job`, `stop_my_work`, `submit_assigned_field_walkthrough`, `update_change_request_draft`, `update_field_discovery_status`, `update_job_application`, `update_marketing_material_metadata`, `update_operational_job`.

Current migration homes are the feature migrations dated `20260827` through `20261017`. Definitions with known later standalone overrides are called out under “Overrides requiring adjudication.”

### Tracked standalone only (22) — forward migration coverage still required

| RPCs | Current source |
| --- | --- |
| `get_estimate_by_token`, `mark_estimate_sent_for_delivery` | `supabase/estimate_proposal_delivery.sql` |
| `request_estimate_walkthrough_by_token` | `supabase/estimate_walkthrough_request.sql` |
| `add_operational_crew_member`, `admin_operational_create_employee`, `admin_operational_update_employee`, `admin_set_user_active`, `manage_operational_crew`, `remove_operational_crew_member`, `review_operational_time_entry`, `save_operational_time_entry` | `supabase/role_permissions.sql` |
| `restore_archived_operational_job` | `supabase/job_lifecycle_operational_rpcs.sql` |
| `get_business_settings_public`, `get_business_settings_workflow`, `get_crew_directory`, `get_crew_members_directory`, `get_employee_directory`, `get_operational_time_entries` | `supabase/security_definer_hardening_phase_a.sql` |
| `create_contract_agreement_invoice` | `supabase/weekly_biweekly_contract_billing_and_recurring_operations.sql` |
| `get_invoice_payment_confirmation_by_token` | `supabase/public_invoice_links.sql` |
| `get_operational_photos` | `supabase/operational_photo_storage.sql` |
| `add_proposal_owned_photo` | `supabase/invoice_operational_photo_snapshot_handoff.sql`; newer untracked override noted below |

### Untracked SQL only (0)

No statically referenced application RPC remains sourced only from untracked SQL.

### Missing RPCs

None of the 210 inventoried RPC names is missing from all Git-tracked repository SQL. This does not mean the migration chain can create all 210; 22 remain standalone-only.

## Data API and Realtime relation inventory (95)

This includes tables and views used through `.from(...)` plus Realtime-only tables.

### Tracked migration (95)

`announcement_acknowledgments`, `assessment_history`, `assessment_photo_access`, `attention_item_states`, `attention_push_checkpoints`, `attention_push_deliveries`, `authorized_vehicles_safe`, `browser_push_subscriptions`, `business_settings`, `change_request_approvals_operational`, `change_request_items`, `change_requests`, `change_requests_operational`, `client_communications`, `clients`, `communications_email_provider_submissions`, `conversation_members`, `conversations`, `crew_members`, `crews`, `customer_credits`, `employee_directory_company_safe`, `employee_email_deliveries`, `employee_email_provider_submissions`, `employee_teamwork_events`, `employee_work_sessions`, `employees`, `estimates`, `expenses`, `field_discoveries`, `field_discoveries_operational`, `field_discovery_media`, `google_calendar_connections`, `internal_schedule_event_attendees`, `internal_schedule_event_google_syncs`, `internal_schedule_events`, `invoice_job_lines`, `invoice_job_photos`, `invoices`, `job_applications`, `job_calendar_syncs`, `job_evidence`, `job_evidence_media`, `job_labor_threshold_events`, `job_scope_operational_items`, `jobs`, `jobs_operational_safe`, `marketing_material_deliveries`, `marketing_material_versions`, `marketing_materials`, `message_read_states`, `messages`, `messaging_push_deliveries`, `messaging_user_directory_safe`, `mileage_entries`, `mileage_stops`, `notification_preferences`, `payments`, `personal_email_settings`, `porter_notification_events`, `properties`, `property_service_plan_areas`, `property_service_plans`, `property_service_route_stops`, `property_service_routes`, `property_service_visit_issues`, `property_service_visit_photos`, `property_service_visits`, `proposal_deposit_requirements`, `proposal_history`, `proposals`, `prospects`, `recurring_pricing_rules`, `scope_snapshot_items`, `scope_snapshots`, `scope_snapshots_operational`, `service_addon_links`, `service_addons`, `service_agreement_documents`, `service_agreement_physical_files`, `service_agreement_physical_signing_events`, `service_agreements`, `service_label_assignments`, `service_labels`, `service_occurrences`, `service_price_tiers`, `services`, `square_checkout_attempts`, `time_entries`, `user_profiles`, `vehicles`, `walkthroughs`.

### Tracked standalone only (0)

Every statically referenced Data API relation is named by at least one tracked migration.

### Untracked SQL dependency (0)

No statically referenced Data API relation remains sourced only from untracked SQL.

### Missing entirely (0)

No statically referenced Data API relation is missing from the forward migration chain. `employee_directory_company_safe` is restored by `20260919161425_restore_employee_directory_company_safe.sql`; the previously applied empty migration remains unchanged.

## Storage dependencies

| Bucket | Provenance | Required controls |
| --- | --- | --- |
| `operational-photos` | Tracked standalone `supabase/operational_photo_storage.sql`; later feature migrations extend its helpers/policies | Private bucket, MIME/size limits, scoped read/upload/delete policies, path-validation helpers |
| `agreement-documents` | Tracked standalone `supabase/service_agreement_documents.sql` | Private bucket and agreement-parent scoped read/upload/delete policies |
| `signed-agreements` | Migration `20261014170443_physical_signed_agreements.sql` | Private bucket with server-only upload and short-lived signed-download access |

Both bucket definitions and their baseline Storage policies still require migration-chain coverage.

## Triggers, policies, grants, and Realtime publication

Application code does not reference trigger names, policy names, or grant statements directly. They are nevertheless required enforcement dependencies of the RPCs, relations, Storage buckets, and Realtime subscriptions above.

- Migration-backed feature objects carry their local trigger/policy/grant definitions in their listed feature migrations.
- Baseline relation grants and RLS policies currently live primarily in `auth_security_hardening.sql`, `role_permissions.sql`, `role_visibility_adjustments.sql`, `security_definer_hardening_phase_a.sql`, and `security_definer_hardening_phase_b.sql`.
- Baseline update/snapshot/history triggers live beside their standalone table scripts, including `clients.sql`, `employees_crews.sql`, `estimates.sql`, `expenses.sql`, `jobs.sql`, `proposals.sql`, `time_entries.sql`, `vehicles_mileage.sql`, `walkthroughs.sql`, and the agreement/invoice scripts.
- Realtime membership is required for every table in `OPERATIONAL_TABLES`. Messaging has tracked publication migrations, while the broad baseline publication review remains a tracked standalone script: `operational_realtime_publication_review_only.sql`.
- Live verification on 2026-09-19 found `invoice_job_photos` absent from every publication even though `OperationalRealtimeProvider` subscribes to all (`*`) changes on the public table without a row filter. Migration `20260919165038_restore_invoice_job_photos_realtime.sql` resolves that mismatch by conditionally adding only `public.invoice_job_photos` to `supabase_realtime`; it leaves the table's default replica identity, RLS, policies, grants, Storage protections, and invoice behavior unchanged.
- Historical standalone files contain explicitly temporary/development policies. `remove_temporary_public_policies.sql` and the later hardening scripts are required in the current manual ordering. Those early permissive policies are **superseded** and must not be copied into Phase 2 migrations.
- Every `SECURITY DEFINER` dependency promoted in Phase 2 must carry an explicit empty `search_path`, internal authorization, `REVOKE ... FROM public, anon, authenticated`, and only the required `GRANT EXECUTE` restoration.

## Overrides requiring adjudication before Phase 2

These files appear to contain current behavior beyond an older tracked definition. Phase 2 must compare signatures and bodies and promote only the intended final definition:

- `job_financial_handoff_alignment.sql` is superseded for the current application contract. Live verification confirmed that `is_job_financially_handed_off`, `create_completed_job_invoice`, `get_operational_job_ids`, and `get_operational_jobs` match later tracked migrations rather than this standalone file. `get_financially_handed_off_job_ids` is promoted by `20260919162436_restore_job_financial_handoff_contract.sql`.
- `proposal_pricing_photo_snapshot.sql` is superseded for the three application-facing read/caption/remove RPCs. Live verification confirmed their signatures, management authorization, Draft-only mutations, JSON response shapes, and Storage cleanup handoff; `20260919163228_restore_proposal_pricing_photo_contract.sql` restores those definitions. The file still contains separate unpromoted upload helpers, triggers, and Storage policies.
- `job_finished_photos_invoice_handoff.sql` is superseded as an executable source. Its visibility RPC matches live, but its Job-`After`-only table and snapshot logic predate the verified live Walkthrough/Proposal/Job contract. `20260919164057_restore_finished_job_invoice_photo_contract.sql` restores the authoritative table, RPC, triggers, RLS, grants, and Storage-reference guards.
- `public_invoice_receipt_snapshot.sql`: `get_invoice_by_token` receipt/payment projection.
- `invoice_financial_invariant.sql` and `normalize_business_timezone.sql` are untracked migration-shaped files and need provenance confirmation; they must not be retroactively inserted into applied history.
- Earlier standalone definitions of Job lifecycle RPCs are superseded by the tracked `20260829`, `20260831`, and `20260918` migrations. The latest migration definitions are authoritative for those functions.

## Phase 2 forward-only migration set

Phase 2 should not edit existing migrations. After a separately authorized read-only live comparison, create forward-only migrations for:

1. The 21 standalone-only RPCs, grouped by authorization domain rather than copied wholesale from historical scripts.
2. No application RPC or Data API relation remains in the untracked-only category.
3. No statically referenced Data API relations remain standalone-only; keep the tracked baseline strategy current as new relations are added.
4. The `operational-photos` and `agreement-documents` buckets and their final Storage policies.
5. Final RLS, grants, trigger functions/triggers, and Realtime publication membership for every promoted object.

## Seed contract

The project has no deterministic seed dataset. `supabase/config.toml` therefore sets `[db.seed].enabled = false` and uses an empty `sql_paths` list. Local resets are migration-only until a reviewed seed is intentionally introduced.

<!-- CURRENT-APPLICATION-RPC-INVENTORY-START -->

## Historical application RPC inventory — 2026-10-06

This inventory is generated from statically named .rpc(...) calls currently present in pp/, components/, and lib/. It records application dependency names only; migration provenance remains documented in the classifications above.

`accept_proposal_by_token`, `accept_service_agreement_by_token`, `acknowledge_employee_teamwork_event`, `add_change_request_item`, `add_field_discovery_media`, `add_job_evidence_media`, `add_operational_crew_member`, `add_porter_visit_photo`, `add_proposal_owned_photo`, `admin_create_user_profile`, `admin_set_user_active`, `admin_update_user_profile`, `approve_lead_commission_payout_batch`, `archive_operational_job`, `archive_sales_assessment`, `begin_prospect_discovery`, `begin_prospect_enrichment`, `begin_prospect_enrichment_provider_call`, `cache_prospect_discovery_location`, `calculate_employee_performance_review`, `can_perform_scheduled_walkthrough`, `cancel_job_gps_trip`, `cancel_operational_job`, `complete_in_progress_job`, `complete_prospect_enrichment_provider_call`, `confirm_post_construction_deposit`, `correct_completed_job_master_time`, `create_change_request`, `create_completed_job_invoice`, `create_contract_agreement_invoice`, `create_contractor_consolidated_invoice`, `create_direct_operational_job_v2`, `create_employee_coaching_record`, `create_field_discovery`, `create_job_evidence`, `create_job_from_accepted_proposal`, `create_job_quality_callback`, `create_lead_commission_payout_adjustment`, `create_porter_route`, `create_porter_visit_v3`, `create_post_construction_draft_agreement`, `create_prospect_import_batch`, `decide_change_request_by_token`, `delete_porter_visit`, `delete_property_service_plan`, `delete_unsent_draft_service_agreement`, `discard_lead_commission_payout_batch`, `finalize_employee_performance_review`, `finalize_job_scope_completion`, `finish_job_gps_trip`, `generate_due_porter_notifications`, `generate_weekly_lead_commission_payouts`, `get_active_employee_work_sessions`, `get_archived_operational_jobs`, `get_assigned_field_walkthroughs`, `get_business_settings_workflow`, `get_change_request_by_token`, `get_company_mileage_rate`, `get_contractor_invoice_eligible_jobs`, `get_crew_directory`, `get_crew_members_directory`, `get_eligible_job_tech_options`, `get_eligible_walkthrough_assignees`, `get_employee_performance_reviews`, `get_employee_performance_workflow`, `get_estimate_by_token`, `get_financially_handed_off_job_ids`, `get_invoice_by_token`, `get_invoice_payment_confirmation_by_token`, `get_job_applications`, `get_job_employee_participation`, `get_job_gps_mileage`, `get_job_gps_trips`, `get_job_performance_evidence`, `get_job_quality_evidence`, `get_lead_commission_payout_management`, `get_my_lead_representative_commissions`, `get_my_lead_representative_leads`, `get_my_lead_representative_payouts`, `get_my_work_session`, `get_operational_job_ids`, `get_operational_jobs`, `get_operational_photos`, `get_operational_time_entries`, `get_or_create_service_label`, `get_porter_routes`, `get_porter_visits`, `get_proposal_by_token`, `get_proposal_pricing_photos`, `get_prospect_assignees`, `get_prospect_discovery_import_preview`, `get_prospect_discovery_location`, `get_prospect_discovery_results`, `get_prospect_enrichment_cache`, `get_prospect_enrichment_inputs`, `get_prospect_enrichment_review`, `get_reopenable_archived_cancelled_job_ids`, `get_sales_job_proposal_ids`, `get_sales_schedule_jobs`, `get_service_agreement_by_token`, `get_upcoming_client_jobs`, `hold_lead_commission_entry`, `import_prospect_batch_rows`, `import_prospect_discovery_results`, `initiate_job_on_my_way`, `is_current_lead_representative_eligible`, `manage_operational_crew`, `mark_estimate_sent_for_delivery`, `mark_lead_commission_payout_paid`, `mark_marketing_material_delivery`, `mark_proposal_sent_for_delivery`, `mark_service_agreement_sent_for_delivery`, `master_admin_permanently_delete_archived_record`, `master_admin_permanently_delete_cancelled_job`, `merge_prospects`, `mutate_porter_route`, `mutate_porter_visit`, `prepare_marketing_material_delivery`, `record_employee_teamwork_event`, `record_invoice_payment`, `record_job_compliance`, `record_job_customer_feedback`, `record_job_quality_employee_attribution`, `record_square_invoice_payment_v2`, `refresh_post_construction_deposit_instructions`, `register_marketing_material_version`, `release_lead_commission_entry_hold`, `remove_operational_crew_member`, `remove_proposal_pricing_photo`, `reopen_post_construction_deposit`, `request_estimate_walkthrough_by_token`, `respond_to_employee_coaching`, `respond_to_employee_performance_review`, `restore_and_reopen_cancelled_job`, `restore_archived_operational_job`, `retry_marketing_material_delivery`, `return_walkthrough_pricing_to_assessment`, `reverse_post_construction_deposit`, `review_operational_time_entry`, `save_job_quality_inspection`, `save_mileage_entry_with_stops`, `save_operational_time_entry`, `save_porter_visit_issue`, `save_property_service_plan`, `save_prospect_enrichment_decisions`, `send_change_request`, `set_company_mileage_rate`, `set_invoice_job_photo_visibility`, `set_job_worker_assignment`, `set_marketing_material_active`, `set_operational_photos`, `set_proposal_pricing_photo_caption`, `stage_prospect_discovery`, `stage_prospect_enrichment_result`, `start_job_gps_trip`, `start_my_work`, `start_operational_job`, `start_operational_job_with_presence`, `start_or_clock_in_to_job`, `stop_my_work`, `submit_assigned_field_walkthrough`, `update_change_request_draft`, `update_field_discovery_status`, `update_job_application`, `update_marketing_material_metadata`, `update_operational_job`

<!-- CURRENT-APPLICATION-RPC-INVENTORY-END -->

<!-- EXACT-APPLICATION-RPC-INVENTORY-START -->

## Exact current application RPC inventory — 2026-10-17

Generated using the same source roots, Prospect exclusion, file extensions, and RPC-matching expression used by `tests/database-dependency-manifest.test.mjs`.

Porter Hub V2 Phase 1 adds the existing authenticated `get_business_settings_public` RPC to the current application dependency set for role-safe business-timezone resolution.

`accept_proposal_by_token`, `accept_service_agreement_by_token`, `acknowledge_employee_teamwork_event`, `acknowledge_required_announcement`, `add_change_request_item`, `add_field_discovery_media`, `add_job_evidence_media`, `add_operational_crew_member`, `add_porter_visit_photo`, `add_proposal_owned_photo`, `admin_create_user_profile`, `admin_operational_create_employee`, `admin_operational_update_employee`, `admin_set_user_active`, `admin_update_user_profile`, `approve_lead_commission_payout_batch`, `archive_operational_job`, `archive_sales_assessment`, `begin_prospect_enrichment_provider_call`, `calculate_employee_performance_review`, `can_perform_scheduled_walkthrough`, `cancel_job_gps_trip`, `cancel_operational_job`, `classify_job_time_entry_labor`, `complete_in_person_agreement_signature`, `complete_in_progress_job`, `complete_prospect_enrichment_provider_call`, `confirm_post_construction_deposit`, `consume_proposal_public_rate_limit`, `correct_completed_job_master_time`, `create_change_request`, `create_completed_job_invoice`, `create_contract_agreement_invoice`, `create_contractor_consolidated_invoice`, `create_direct_operational_job_v2`, `create_direct_operational_job_with_custom_scope`, `create_employee_coaching_record`, `create_field_discovery`, `create_in_person_agreement_signing_session`, `create_job_evidence`, `create_job_from_accepted_proposal`, `create_job_from_service_occurrence`, `create_job_quality_callback`, `create_lead_commission_payout_adjustment`, `create_porter_route`, `create_porter_visit_v3`, `create_post_construction_draft_agreement`, `create_proposal_revision`, `decide_change_request_by_token`, `decline_proposal_by_token`, `delete_porter_visit`, `delete_property_service_plan`, `delete_unsent_draft_service_agreement`, `discard_lead_commission_payout_batch`, `evaluate_job_labor_thresholds`, `finalize_employee_performance_review`, `finalize_job_scope_completion`, `finalize_physical_service_agreement`, `finish_job_gps_trip`, `generate_due_porter_notifications`, `generate_weekly_lead_commission_payouts`, `get_active_employee_work_sessions`, `get_active_scrub_technicians`, `get_archived_job_permanent_delete_eligibility`, `get_archived_operational_jobs`, `get_assigned_field_walkthroughs`, `get_business_settings_workflow`, `get_calendar_completed_history`, `get_change_request_by_token`, `get_company_mileage_rate`, `get_contractor_invoice_eligible_jobs`, `get_crew_directory`, `get_crew_members_directory`, `get_current_internal_schedule_access_level`, `get_eligible_job_tech_options`, `get_eligible_walkthrough_assignees`, `get_employee_directory`, `get_employee_performance_reviews`, `get_employee_performance_workflow`, `get_estimate_by_token`, `get_financially_handed_off_job_ids`, `get_in_person_agreement_signing_session`, `get_internal_schedule_attendee_options`, `get_invoice_by_token`, `get_invoice_payment_confirmation_by_token`, `get_job_applications`, `get_job_employee_participation`, `get_job_gps_mileage`, `get_job_gps_trips`, `get_job_live_labor_burn`, `get_job_performance_evidence`, `get_job_performance_rows`, `get_job_quality_evidence`, `get_lead_commission_payout_management`, `get_lead_representatives`, `get_my_lead_representative_commissions`, `get_my_lead_representative_leads`, `get_my_lead_representative_payouts`, `get_my_work_session`, `get_operational_job_ids`, `get_operational_jobs`, `get_operational_photos`, `get_operational_time_entries`, `get_or_create_service_label`, `get_porter_assignment_options`, `get_porter_routes`, `get_porter_visits`, `get_proposal_by_token`, `get_proposal_pricing_photos`, `get_proposal_revision_history_by_token`, `get_public_lead_representatives`, `get_reopenable_archived_cancelled_job_ids`, `get_representative_agreement_signature_by_token`, `get_sales_job_proposal_ids`, `get_sales_schedule_jobs`, `get_service_agreement_by_token`, `get_upcoming_client_jobs`, `hold_lead_commission_entry`, `initiate_job_on_my_way`, `is_current_lead_representative_eligible`, `is_public_lead_representative`, `manage_operational_crew`, `mark_estimate_sent_for_delivery`, `mark_lead_commission_payout_paid`, `mark_marketing_material_delivery`, `mark_messages_read`, `mark_proposal_sent_for_delivery`, `mark_service_agreement_sent_for_delivery`, `master_admin_permanently_delete_archived_record`, `master_admin_permanently_delete_assessment`, `master_admin_permanently_delete_cancelled_job`, `mutate_porter_route`, `mutate_porter_visit`, `prepare_marketing_material_delivery`, `prepare_proposal_delivery`, `reclassify_customer_credit_as_tip`, `record_employee_teamwork_event`, `record_invoice_payment_v2`, `record_job_compliance`, `record_job_customer_feedback`, `record_job_quality_employee_attribution`, `record_proposal_view_by_token`, `record_square_invoice_payment_v2`, `refresh_post_construction_deposit_instructions`, `register_marketing_material_version`, `register_validated_agreement_signature`, `release_lead_commission_entry_hold`, `remove_operational_crew_member`, `remove_proposal_pricing_photo`, `reopen_post_construction_deposit`, `representative_sign_service_agreement`, `request_estimate_walkthrough_by_token`, `respond_to_employee_coaching`, `respond_to_employee_performance_review`, `restore_and_reopen_cancelled_job`, `restore_archived_operational_job`, `restore_non_archived_cancelled_job`, `retry_marketing_material_delivery`, `return_walkthrough_pricing_to_assessment`, `reverse_post_construction_deposit`, `review_operational_time_entry`, `save_internal_schedule_event`, `save_job_quality_inspection`, `save_mileage_entry_with_stops`, `save_operational_time_entry`, `save_porter_visit_issue`, `save_property_service_plan`, `send_change_request`, `send_company_announcement`, `send_direct_message`, `set_company_mileage_rate`, `set_invoice_job_photo_visibility`, `set_job_worker_assignment`, `set_marketing_material_active`, `set_operational_photos`, `set_proposal_pricing_photo_caption`, `start_direct_conversation`, `start_job_gps_trip`, `start_my_work`, `start_operational_job`, `start_operational_job_with_presence`, `start_or_clock_in_to_job`, `stop_my_work`, `submit_assigned_field_walkthrough`, `update_change_request_draft`, `update_field_discovery_status`, `update_job_application`, `update_marketing_material_metadata`, `update_operational_job`

<!-- EXACT-APPLICATION-RPC-INVENTORY-END -->

## 2026-10-11 Internal Schedule dependencies

- RPC: `get_current_internal_schedule_access_level`
- Data API relation: `internal_schedule_events`
- Source: `supabase/migrations/20261010150126_internal_schedule_events_phase_1a.sql`


- `get_internal_schedule_attendee_options`
- `prospects`

- `restore_non_archived_cancelled_job`
- `internal_schedule_event_attendees`

- `get_public_lead_representatives`

- `is_public_lead_representative`

- `get_proposal_revision_history_by_token`

2026-10-11 Internal Schedule Events: `save_internal_schedule_event` is introduced by migration `20261011155011_internal_schedule_google_meet_and_related_clients.sql`.

2026-10-11 Internal Schedule Events: `internal_schedule_event_google_syncs` is introduced by migration `20261011155011_internal_schedule_google_meet_and_related_clients.sql`.

2026-10-11 Calendar Completed History: `get_calendar_completed_history` is defined by migration `20261011210000_calendar_completed_history.sql`.


## 2026-10-23 Sales estimate approvals (unapplied forward migration)

- Migration source: `supabase/migrations/20261023132000_sales_estimate_approval_guards.sql`.
- New RPC: `submit_estimate_for_approval`, `review_estimate_approval`, `get_estimate_approval_history`, and `review_proposal_approval`.
- New table: `estimate_approval_history`.
- Existing RPC safeguards and triggers: `mark_estimate_sent_for_delivery`, `prepare_proposal_delivery`, and `mark_proposal_sent_for_delivery` are further restricted with approval-integrity triggers.
- Not deployed: Sales-only data redaction and production migration verification are required before merge.


2026-10-23 Sales financial read restriction (unapplied): `read_sales_estimates`, `read_sales_proposals`, `read_sales_walkthroughs`, and `read_sales_catalog` return authorized customer-facing JSON only, and restrictive Sales SELECT policies deny direct reads of raw financial table records. Source is `20261023132000_sales_estimate_approval_guards.sql`. Do not deploy until Sales write RPCs and pricing screens are adapted: PostgreSQL UPDATE with RLS also requires SELECT.

## 2026-10-25 Walkthrough GPS registration

- RPCs: `get_walkthrough_jobsite_gps`, `capture_walkthrough_jobsite_gps`.
- Source: `supabase/migrations/20261025194500_walkthrough_jobsite_gps.sql`.
- Both RPCs resolve the property from the authorized scheduled walkthrough and reuse the protected `jobsite_geofence_settings` relation.

2026-10-27 equipment action relocation: `get_my_equipment_action_jobs` and `get_my_pending_job_equipment_handoffs` are authenticated, current-employee-scoped read-only RPCs defined by `20261027190000_equipment_action_job_access.sql`. They preserve access to completed financially handed-off Jobs only while the employee has a pending Final Sign Out or incoming handoff, without changing normal operational Job visibility. The My Availability page keeps using `get_my_pending_equipment_signouts` for its server-enforced sign-out guard.

## 2026-10-29 Corporate capability profile dependencies

- `get_corporate_capability_profile` exposes only the verified capability profile JSON to authenticated Master Admin, Administrator, and Sales users.
- `save_corporate_capability_profile` validates and saves the singleton profile and is restricted to Master Admin.
- `validate_corporate_capability_profile` is an internal validator with no application execute grant.
- `business_settings.corporate_capability_profile` is intentionally excluded from the public and workflow business settings projections.
- Source: `supabase/migrations/20261029090000_corporate_capability_profile.sql`.

2026-10-29 Linked commercial quote addition: `estimate_service_pairs` is created by `20261029193000_estimate_high_dusting_pairs.sql`. Its authenticated read/insert policies use private `estimate_links_private.valid_high_dusting_estimate_pair` to require active same-client/property Commercial estimates with exactly one High Dusting estimate; each retains its own price and approval.

## 2026-10-30 Integrated profitability and travel costing

- Migration: `supabase/migrations/20261030090000_integrated_profitability_travel_costing.sql`. Apply only after validating current production migration history and testing the security contracts.
- Restricted tables: `profitability_settings`, `profitability_route_cache`, and `profitability_projections`; never place cost projections in publicly readable Estimate/Proposal `result` JSON.
- RPCs: `get_profitability_settings`, `save_profitability_settings`, `get_profitability_projection`, and `save_profitability_projection`. Database permissions enforce Master Admin access to protected financial snapshots.
- Related application dependencies: `lib/services/profitability.ts`, `app/api/profitability/travel/route.ts`, `components/estimates/ProfitabilityPanel.tsx`, `components/settings/ProfitabilitySettings.tsx`, and pricing calculators.
- Retain Corporate Capability, High Dusting, and linked-estimate migrations and features.


2026-11-03 New-job labor planning: `20261103163000_capture_job_planned_labor_from_linked_proposal.sql` adds the private insert trigger `private.capture_new_job_labor_from_proposal` to preserve accepted proposal person-hours and crew recommendation for newly created proposal/recurring jobs before the existing immutable start-time labor snapshot. The trigger never backfills jobs, changes accepted prices, or invents a budget for a legacy agreement with no proposal. Direct Job form and service require a positive total person-hour input; incomplete legacy agreement jobs remain flagged as missing in Job Performance.


2026-11-07 Contractor Management (unapplied, pending approval): `20261107160000_contractor_management_foundation.sql` adds partner companies, members, hashed invites, opportunities, offers, messages, assessments, audit, and document metadata with RLS and revoked client mutation grants. `20261107161000_contractor_invitation_job_handoff.sql` adds verified-email single-use invitation redemption, internal-guarded idempotent conversion to existing Jobs and private contractor storage. The external portal uses company-scoped server authorization and does not grant access to internal Job, Invoice, or Profitability relations. CI: `.github/workflows/contractor-postgres.yml`. No production rollout permitted without explicit approval and verification.

Contractor relation inventory (unapplied): contractor_companies, contractor_members, contractor_invitations, contractor_opportunities, contractor_offers, contractor_messages, contractor_profitability, contractor_audit_events, contractor_documents. New RPC inventory: redeem_contractor_invitation, record_contractor_offer (service role only), and convert_contractor_opportunity_to_job (in 20261107161000_contractor_invitation_job_handoff.sql); auth helper: private.contractor_is_internal (20261107160000_contractor_management_foundation.sql). These exist in Git only until approved production migration.

Contractor communications (unapplied): contractor_message_reads, contractor_contact_attempts, contractor_followups are defined and RLS-protected in 20261107160000_contractor_management_foundation.sql; server-only reads/writes are handled by the contractor API with company-scoped authorization. No production migration has been applied.

Contractor scheduled notifications (unapplied): contractor_notification_deliveries is created and RLS-protected by 20261107160000_contractor_management_foundation.sql. The CRON_SECRET-protected /api/contractors/reminders route uses provider receipt IDs, event-key uniqueness, a weekly invoice reminder cadence and daily internal operational digests. Requires production approval before Vercel cron activation.

Private contractor messaging uses the service-role-only `contractor_private_messages` table in `20261107192154_contractor_private_messages.sql`. Each row binds a contractor profile to its assigned Operations Manager, with recipient read state recorded on the row. The API keeps historical shared threads outside the private inbox.

Contractor request review uses `get_my_contractor_request_reviews` in `20261107200058_contractor_request_review.sql` to route OS Attention Center items to the assigned Operations Manager, with Master Admin fallback for unassigned requests. New requests link to an OS property and approval reuses that link.

Contractor team invitations use the service-role-only `prepare_contractor_team_invitation` RPC in `20261107205053_contractor_team_invitations.sql`. It verifies active company ownership, rotates pending teammate invitations, and records the sender against `auth.users`. Activation uses the existing `redeem_contractor_invitation` RPC.

New portal companies use the `link_new_contractor_client` insert trigger from `20261107210215_link_new_contractor_clients.sql` to link a matching Contractor client or create an active Accounts client atomically. Portal activation remains a separate status.

`20261107210843_activate_contractor_company_on_owner_redemption.sql` updates `redeem_contractor_invitation` so a verified owner activates a pending contractor company in the same transaction. Pending companies require owner redemption, and suspended or archived companies remain blocked.

`20261107211116_contractor_structured_property_addresses.sql` updates the contractor request property helper to map the portal's structured address into existing Accounts property columns. The opportunity keeps its formatted display address and legacy requests retain their previous lookup behavior.

Contractor advisory pricing: `20261109165517_advisory_contractor_profitability.sql` updates the existing Job conversion RPC and adds `offer_contractor_profitability_price` for authenticated Master Admins to send an audited counteroffer.

Job-specific crew roster integration: job_crew_technicians, job_assignment_events, set_job_crew_technicians, get_job_crew_technicians, get_visible_job_roster, set_operational_crew_capacity, delete_operational_crew, and the capacity-aware manage_operational_crew overload are defined by 20261111090000_job_specific_crew_roster_foundation.sql. Job identity gates visibility, attendance, GPS, equipment and payroll. Assignment events feed existing Attention and push infrastructure.

2026-11-19 Brava-specific six-digit email code access: `reserve_brava_email_otp` (service-role only, atomic 60-second and five-per-day send limits) and `activate_brava_email_invitation` (authenticated verified-management-email-only, existing unexpired Brava Company Admin invitation redemption) are defined in `20261119054500_brava_email_otp_access.sql`. Only this company and management email may use the dedicated entry; all normal contractor access checks remain enforced.

2026-11-22 Background Screening onboarding addition: the management-only API reads and writes `employee_background_screenings`, writes `employee_background_screening_events`, and checks authorized Operations Managers against `employee_screening_authorized_reviewers`. The migration `20261122090000_employee_background_screening.sql` also creates `employee_screening_legacy_exemptions` to grandfather existing employees and new-hire assignment screening triggers. These relations have no Data API access for anon or authenticated; only authorized server routes using a service-role connection can access screening records. No raw background reports are stored.

2026-11-22 Employee Onboarding addition: the restricted management and token-invitation endpoints read/write `employee_onboarding_cases`, `employee_onboarding_steps` and `employee_onboarding_events`. The service-role-only `complete_employee_onboarding` RPC completes final management verification and employee activation atomically. All relations are defined in migration `20261122190000_employee_onboarding.sql` with RLS enabled, no anon/authenticated grants, and no collection of I-9, W-4, banking, or background-report documents. The migration also extends `check_employee_screening_clearance` so newly created W-2 employees require approved onboarding before assignment, while preserving legacy-exempt personnel.

Contractor recurring visits use `schedule_contractor_opportunity_visits` (authenticated Operations only), defined in `20261122210000_optional_contractor_schedule.sql`.

2026-11-23 Rose Company cleaning scope: `contractor_companies.scope_catalog` is a JSONB source-of-truth checklist seeded only for the active Residential `Rose Company` record by migration `20261123150000_rose_company_scope_catalog.sql`. Internal and contractor portal opportunity creation read the company-scoped catalog and the server renders the selected Standard, Deep, or Move-In/Move-Out scope (including garage exclusion and optional-service caveat). Existing historical opportunities and financial rate cards are not modified.

2026-11-23 Existing onboarding dependency: `employee_onboarding_follow_up` is referenced by `app/api/employees/onboarding/route.ts` and defined in `supabase/migrations/20261123200000_employee_onboarding_follow_up.sql`. This manifest entry records the prior onboarding RPC dependency and does not alter its behavior.

2026-11-23 CarPlay calendar sync: the `job_crew_technicians` insert/update/delete trigger `job_crew_technicians_queue_calendar_sync`, backed by `queue_job_calendar_sync_after_roster_change()` in `20261123193000_carplay_crew_roster_calendar_sync.sql`, updates `job_calendar_syncs` to Pending for future scheduled jobs. The existing authorized job-specific processing route sends updated Google Calendar invitations to assigned personnel. Historical completed/archived/cancelled jobs remain unchanged.

2026-11-23 Direct customer service description: authorized RPC `get_direct_customer_service_description(uuid)` in `20261123201500_direct_customer_service_scope_reference.sql` reads the existing `jobs`, `clients`, and `services` tables after `can_access_job` validation, excluding `client_type='Contractor'`. Rendered separately as reference guidance in job Scope and Schedule details; locked accepted scope is never changed, and the RPC contains no financial fields.

2026-11-27 Inventory & Equipment (not applied to production): migrations 20261127122018_inventory_equipment_management.sql, 20261127124030_inventory_readiness_integration.sql and 20261127124955_inventory_training_and_kit_assignments.sql define technician_kit_standard_items, technician_towel_standards, technician_inventory_locations, technician_inventory_stock, technician_restock_requests, technician_inventory_transactions, technician_inventory_actions, technician_inventory_audit, technician_chemical_formulas, technician_equipment_assets, technician_equipment_maintenance, technician_kit_definitions, technician_kit_members, job_inventory_kit_scope, job_inventory_inspections and technician_kit_assignments. Existing employee_onboarding_steps stores inventory assessments. RPC dependencies: inventory_create_location, inventory_move, inventory_request_restock, inventory_update_request, inventory_set_standard, inventory_set_capacity, inventory_revise_formula, inventory_save_asset, inventory_acknowledge_asset, inventory_report_equipment, inventory_resolve_equipment, inventory_job_requirements, inventory_set_job_scope, inventory_submit_inspection, inventory_assign_kit, inventory_acknowledge_kit, inventory_return_kit, inventory_training_records, inventory_assess_training, inventory_acknowledge_training, inventory_chemical_authorization, inventory_configure_kit. Apply all verified migrations before deploying the matching application.

## Partner applications, contractor payments, and insurance certificates

- `20261130160000_partner_network_applications.sql` defines `partner_network_applications`, `partner_network_rate_limits`, and the service-role-only `consume_partner_network_rate_limit` RPC. The application route uses the RPC to meter submissions.
- Contractor payment workflows read `contractor_payment_agreements` and `contractor_payment_controls` through the authenticated contractor API.
- `20261130165000_contractor_insurance_certificates.sql` defines the RLS-enabled `contractor_insurance_certificates` registry and the private `contractor-insurance-private` bucket. The insurance route scopes certificate access to the company before downloading a PDF.

- `20261202235000_solo_job_equipment_lead.sql` adds `solo_job_equipment_leads`, `get_solo_job_equipment_lead` and `schedule_job_with_equipment_lead` for assigning the Crew Lead responsible for a solo technician’s equipment clearance.

- `20261203000500_daily_equipment_preparation.sql` adds `daily_equipment_preparations`, `equipment_preparation_notifications` and the daily checklist, clock-in and submission RPCs.
