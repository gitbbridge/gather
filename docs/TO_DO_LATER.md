# To do later

## AI activation and live acceptance testing — deferred by request

The AI module integrations and usage dashboard are implemented. Live acceptance remains incomplete; do not describe it as passed or let it block unrelated development.

- [ ] Add API credit when ready; the last provider check reported `credit_balance_exhausted`.
- [ ] Run one funded text-generation smoke test in sandbox.
- [ ] Walk through authenticated module assistants using actual authorized event/supplier data.
- [ ] Verify actual usage reporting, cached responses, monthly allowances, pause/resume, and error recovery.
- [ ] Test product-photo generation against supplier references; verify product fidelity, private review, and explicit publication approval.
- [ ] Check mobile layout, keyboard accessibility, and cross-account access restrictions.
- [ ] Review monthly spending settings before enabling AI for customers.

Resume these checks before launching live AI assistance. Keep keys in environment secrets, never this checklist.

## Guest arrival desk — release prerequisites

- [x] Apply `supabase/migrations/202612300001_event_admission_checkin.sql` to sandbox Supabase (`ysxbxhfvmuvrnmaujqha`) using authorized SQL access.
- [x] Complete a sandbox organizer walkthrough: paid-status QA admission, duplicate check-in, correction with reason, and unpaid/refunded admissions blocked. See `EVENT_DAY_SANDBOX_WALKTHROUGH.md` for scope.
- [x] Publish arrival-desk code to sandbox (version 26, `91dac75`); production remains excluded.

## Winner fulfillment — sandbox activation

- [x] Apply `supabase/migrations/202612300002_winner_fulfillment_desk.sql` to sandbox Supabase (`ysxbxhfvmuvrnmaujqha`).
- [x] Walk through pickup, unpaid/refund blocks, delivery and corrections using zero-value QA records in sandbox. Browser and live-RPC verification scope is recorded in `EVENT_DAY_SANDBOX_WALKTHROUGH.md`; fulfillment duplicate retry remains covered by the local suite.
- [x] Publish the accumulated code to sandbox and verify deployment (version 26, `91dac75`). Production waits until sandbox is fully tested and ready.

Both migrations succeeded through the sandbox SQL Editor. Live roster functions return HTTP 200 for service access and reject anonymous access; mutation functions reject invalid actors. The signed-in organizer walkthrough is recorded in `EVENT_DAY_SANDBOX_WALKTHROUGH.md`, including cleanup and retained unpublished audit fixtures.
