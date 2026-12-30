# Organizer guest arrival desk

Open **Guest check-in** in the organizer navigation, or **Open guest check-in** from Tickets or Event day. The route is `/admin/check-in?auction=EVENT_UUID`.

The event owner or platform administrator can search admissions by guest, purchaser, email or exact ticket number. Each admission is a separate row, including admissions purchased together. Search does not check anyone in; verify the guest and explicitly select Check in. A keyboard scanner can enter an existing printed ticket number. This release does not create QR credentials or provide camera scanning.

Paid and complimentary orders can admit an active ticket. Partially refunded orders can admit only remaining active tickets. Unpaid, expired, failed, cancelled or refunded orders, and void/cancelled/refunded or inconsistent ticket states, are blocked. Payment is rechecked inside the same database transaction as the admission update and audit insert.

Repeated requests reuse a request key; new attempts against an already checked-in admission return an explicit duplicate result. If a network/server error leaves the outcome uncertain, retry the same request. Never admit again solely because the browser showed an error.

**Correct check-in** requires a reason and the current admission revision. It returns an eligible checked-in ticket to active status and retains the original arrival and correction. This operation does not change payment, inventory, ticket purchaser, or marketing consent. Recent activity shows the latest 30 records and actor account identifiers; the database retains the full audit history.

## Sandbox release prerequisite

Apply `supabase/migrations/202612300001_event_admission_checkin.sql` using authorized SQL access to sandbox Supabase project **ysxbxhfvmuvrnmaujqha**. The functions are service-only; public/authenticated client execution is revoked. Do not apply to production under the current authorization.

The migration has been applied through the sandbox SQL Editor. Live service-role roster access returns HTTP 200; anonymous access is rejected, and the mutation function rejects invalid actors. The signed-in organizer walkthrough is recorded in `EVENT_DAY_SANDBOX_WALKTHROUGH.md`. The isolated PostgreSQL tests execute the actual migration and cover admission eligibility, duplicate requests, scoped search, stale corrections, audit rollback and API authorization. Run them with `node --test tests/admissions.integration.mjs`.

## AI idea for a later pass

An optional assistant could summarize arrival counts and draft a staff handoff from aggregate data. Keep admission decisions manual and exclude guest contact details from prompts. AI activation/testing remains on the deferred checklist.
