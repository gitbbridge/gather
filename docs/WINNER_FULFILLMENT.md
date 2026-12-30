# Winner pickup and fulfillment

Open **Winner fulfillment** in the organizer navigation or Event day. `/admin/fulfillment?auction=EVENT_UUID` is restricted to the event owner or platform administrator. The desk displays individual invoiced items, their winner, authoritative invoice status and actual fulfillment records. Items without invoices are not included; use closeout to generate invoices first. Missing fulfillment records are shown as needing reconciliation, not as completed.

For ordinary items, staff can confirm pickup, change between pickup and delivery while pending/ready, record a dispatch reference, and explicitly confirm delivery. Notes track unclaimed items and outstanding follow-ups without sending messages. The desk does not buy labels or arrange shipping. Give Holidays records stay in their existing specialist workflow. Supplier commercial activation, inventory reconciliation and returns remain separate processes.

Release actions require a paid invoice with a paid timestamp and no pending/succeeded refund. Partial/full refunds need manual reconciliation. Invoice, existing refund rows and fulfillment are locked during mutations; an audit write failure rolls the mutation back. Retries reuse their request key. Stale revisions and invalid transitions fail closed. Corrections require a reason, preserve the audit history and cannot override a payment block. No action changes an invoice, charge, inventory allocation or marketing consent.

Event day shows invoiced, completed, awaiting and payment-review counts. Recent activity displays the latest 30 actions; the private audit table retains all records. Legacy participant-level pickup toggles now link to the item desk, and the legacy API rejects new `complete` updates; existing legacy statuses remain historical and are not the item-level source of truth. Follow-up-only legacy updates preserve unrelated statuses.

## Sandbox activation

Production remains unchanged. Apply the following files to **sandbox Supabase `ysxbxhfvmuvrnmaujqha`** using authorized SQL access:

1. `supabase/migrations/202612300001_event_admission_checkin.sql` — guest arrival desk, applied.
2. `supabase/migrations/202612300002_winner_fulfillment_desk.sql` — this module, applied.

Both migrations succeeded through the sandbox SQL Editor. Live service-role roster access returns HTTP 200; anonymous access is rejected, and mutation functions reject invalid actors. Application code is published as sandbox version 26 (`91dac75`). Authenticated organizer walkthrough remains pending: verify paid pickup, unpaid block, delivery dispatch/completion, duplicate retry, correction and refund conflict with sandbox fixtures. Local PostgreSQL tests execute the migration directly; run `node --test tests/fulfillment-desk.integration.mjs` for database/API tests.

AI idea for a later pass: summarize unclaimed items and draft staff handoff/follow-up text from authorized records. Keep payment decisions and release confirmations manual; live AI testing remains deferred.
