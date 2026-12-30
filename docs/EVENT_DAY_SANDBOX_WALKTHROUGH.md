# Signed-in event-day sandbox walkthrough

Verified against sandbox version **26**, application commit `91dac75ccaf76349397662b130373c87cdfa1b6d`, using the existing **Organizer Journey Verification Auction**. Production was not accessed or changed. AI testing stayed deferred.

## Results

- The signed-in organizer dashboard opened both new desks with the selected event preserved.
- Guest check-in showed unpaid and refunded admissions as requiring review, with no Check in action. The zero-value paid-status QA admission checked in through the UI, then showed Already checked in. A repeated live database command returned `already_checked_in`. Undo required a reason, returned the admission to active and retained checked-in, duplicate-scan and correction events.
- Pickup completed through the signed-in UI and persisted as fulfilled.
- Delivery required a reference, moved to in progress after dispatch, and required a separate confirmation to become fulfilled. The recorded `QA-NO-SHIPMENT-123` reference persisted.
- Live database commands rejected release when the QA invoice was open or refunded. The signed-in screen showed Do not release and removed the pickup action while the invoice was open.
- A fulfillment correction with a reason and a follow-up note were saved through live database commands and appeared in the private activity data. These two actions were verified at the RPC level rather than through their browser forms. Fulfillment idempotency and stale-update behavior remain covered by the targeted local database/API suite.
- Event day displayed exactly **1 of 3 invoiced items completed, 2 awaiting fulfillment, 0 needing payment review** after correction, matching the database roster.

## Fixture safety and cleanup

All fixtures were explicitly labeled QA ONLY and had zero monetary value. No Stripe checkout, payment intent, email, message, shipping label or real shipment was created. No authentication account or security setting was changed.

Temporary tickets, ticket orders/types, invoice, invoice lines, fulfillment rows and their temporary operational activity were removed using their exact generated IDs. The Event day summary returned to **0 of 0** invoiced items.

Three unpublished QA item rows and their append-only item history remain in this test event. Cleanup encountered the intentional item-version foreign key and append-only trigger; those protections were preserved. The retained items are Supabase-only QA records, not published bidder listings. Do not weaken audit controls to remove them.

This verifies the named organizer flows, not real payment processing, mobile/accessibility acceptance, every role combination or supplier commercial readiness. Those should be evaluated separately before production launch.
