# Gather production-readiness remediation

**Updated:** November 12, 2026
**Source audit:** `GATHER_PRODUCTION_READINESS_AUDIT.md` (November 10, 2026)

This file tracks the eight audit findings that caused failed or blocked scenarios. A finding is resolved only when its correction and verification evidence both exist. Production is not changed by this work.

| ID | Why it was blocked or failed | Required correction | Current status and evidence |
| --- | --- | --- | --- |
| AUD-001 | Auth, database, email, and payment testing shared external resources, so mutations were unsafe. | Isolated staging hosting, Supabase, D1, Stripe test mode, test-only email, role accounts, and fixtures. | **In progress.** Sandbox hosting is separate and public; the staging isolation validator passes; Sites exposes a separate `DB` binding with the expected D1 tables; staging Supabase and organizer/bidder accounts exist. Disposable authenticated auctions, registrations, bids, homepage publishing, and closeout records now execute against staging Auth plus local D1. Hosted D1 fixture seeding and payment/travel fixtures remain. |
| AUD-002 | Integration scripts used the retired `/signin-with-chatgpt` route and a hard-coded origin. | Use staging Supabase Auth, a configurable origin, disposable local D1 state, and deterministic fixtures. | **Resolved.** The staging-only session helper authenticates through Supabase and prepares explicit organizer/supporter roles. The configurable-origin integration suite passes nonprofit isolation, anonymous browsing, registration, bidding, homepage publishing, and closeout scenarios without production access. |
| AUD-003 | TypeScript reported unsafe live-lot values, an incompatible Stripe setup field, sandbox form types, a fee-policy compatibility warning, and an old regex target. | Correct the types and preserve runtime validation. | **Resolved.** `npx tsc --noEmit --incremental false` exits 0 at commit `f63fca0`; 29 affected tests passed. |
| AUD-004 | ESLint scanned design references and treated intentional Vinext navigation and async loader patterns as release errors, alongside real unsafe types and impure render calls. | Scope the application gate, fix correctness findings, and retain advisory warnings. | **Resolved as a release gate.** `npm run lint` exits 0 with no errors at commit `7a3b4ca`. Advisory warnings remain visible for incremental cleanup. |
| AUD-005 | The Gather Live projector treated permanent 404/403 responses like temporary network failures. | Stop polling on permanent failures and render a terminal error with a safe exit. | **Resolved.** Commit `856b6a5`; focused lint, TypeScript, and eight live-display tests pass. |
| AUD-006 | No maintained browser E2E suite or reliable mobile role fixtures existed. | Add staging-backed browser tests for public, organizer, bidder, administrator, payments, and mobile layouts. | **In progress.** A production-refusing Playwright suite covers the approved homepage, About Give Holidays navigation, help/legal/support availability, signed-out organizer routing, authenticated organizer/supporter/platform-administrator routing, the Give Holidays catalog and travel-fulfillment pages, and overflow at desktop and mobile sizes. The authenticated role suite passes on desktop and mobile. Payment browser coverage remains and depends on Stripe Connect activation. |
| AUD-007 | Hosted production URL, Supabase, Stripe, Resend, redirects, webhook, and MFA settings were not compared with an explicit manifest. | Verify non-secret hosting values and external provider settings; document promotion checks. | **In progress.** A no-secret baseline/launch validator and provider checklist now define the production manifest. Production `APP_URL` and the approved Supabase project match; Stripe remains in test mode. Supabase redirects, Resend sender verification, Stripe live webhook, live keys, and MFA enrollment still require provider-side confirmation before the strict launch gate can pass. |
| AUD-008 | Checkout, signed webhooks, retries, refunds, idempotency, and fulfillment lacked a disposable full-stack path. | Seed staging invoices/Connect data and execute Stripe test-mode lifecycle assertions. | **In progress.** Webhook intake now atomically claims events, suppresses concurrent/processed duplicates, retries failed events, and recovers abandoned processing leases. The organizer onboarding routes now use the Stripe Express Connect API supported by the configured account, and connection-state tests pass. A test-mode API probe confirmed the code reaches Stripe, but Stripe rejects connected-account creation until Connect is activated for the platform. Full checkout, signed delivery, refund, settlement, and fulfillment execution still depends on Connect activation and staging payment/travel fixtures. |

## Repair order

1. Apply the forward-only pgcrypto search-path migration to staging and confirm auction synchronization (`AUD-001`).
2. Seed hosted D1 invoice and travel fixtures (`AUD-001`).
3. Add authenticated browser/mobile role coverage (`AUD-006`).
4. Activate Stripe Connect for the platform, then execute test checkout, webhook duplication, failure, retry, refund, settlement, and fulfillment (`AUD-008`).
5. Finish provider-side production configuration verification (`AUD-007`).
6. Repeat the audit and retain evidence before any real-money launch decision.

## Required external action

Apply `202611120001_fix_pgcrypto_function_resolution.sql` to the isolated staging Supabase project. Do not apply it to production until staging synchronization has been verified and a separate production migration is explicitly authorized.

Activate Connect in the Stripe Dashboard for the configured platform account at `https://dashboard.stripe.com/connect`. This is required before Stripe permits Gather to create even test-mode Express connected accounts. No live-mode keys or payments are required for this staging step.

## Organizer event workflow milestone

The organizer overview now derives setup checks from the selected event: organization mission, valid dates and physical venue, bidder-visible item details, live versus test payment connection, and pickup or shipping. It offers a next action without publishing the event or claiming production approval. Closed events lead to payment and fulfillment review.

The dashboard distinguishes scheduled, open, paused and closed events, offers a selector when the organizer has multiple events, and preserves the event ID when opening item management or organization settings. A new organizer gets an event-creation screen instead of demo event statistics. Loading failures show retry and workspace navigation.

Remaining organizer milestones include richer event-day task coordination, consolidated ticket/payment/channel totals from authoritative financial records, and the authenticated cross-module acceptance walkthrough. These are not represented as completed by the setup checklist. JWAP supplier activation and its client walkthrough remain deferred to launch preparation.

## Event-day coordination milestone

`/admin/event-day?auction=...` is an organizer-owned, event-specific run sheet, linked from the organizer navigation and dashboard. It saves preparation, event-day and closeout tasks in D1. Organizers can create and edit tasks, record an optional responsible-person name and deadline, complete/reopen tasks, and archive/restore them. Filters cover phase, status and text search; overdue indicators exclude completed or archived tasks. Deadlines display in the device's local time zone.

Suggested checklists are explicitly added and adapted to online versus live/hybrid events. They assume no dates or assignees. Unique event/template keys prevent repeat additions from duplicating or overwriting customized or archived tasks. Each event retains at most 200 tasks, including archived tasks. Completing tasks never updates auction bidding, payment or fulfillment records. A responsible-person label is a planning note, not an account invitation or delegation of access.

Migration `0017_event_operations.sql` adds task and activity tables. API requests verify the current auction owner on every read/write, enforce same-origin mutations and per-user rate limits, validate bounded inputs, and use revision-based updates to reject stale saves. Changes and their activity entries are written together. Explicit task IDs make retried creation idempotent. Activity history records the actor and change details privately.

`tests/event-operations.integration.mjs` runs the real API against SQLite with controlled authentication and rate limits. It covers ownership, cross-event isolation, duplicate requests, checklist preservation, completion/reopening, stale concurrent updates, archiving, input limits, capacity and overdue rules. Authenticated browser/mobile acceptance remains a separate check. Reminders, volunteer logins, notifications, automated task completion and financial totals are outside this milestone.

AI brainstorm: propose a reviewed run sheet from actual event dates and chosen modules, explain outstanding tasks, and draft a team briefing for organizer approval. Do not infer responsibilities, commercial commitments or payment completion, and do not send messages without explicit authorization.

## Consolidated payment reporting milestone

`/admin/financial-report?auction=...` provides a read-only event or organization payment report, and the organizer dashboard now shows a live event payment summary. Event scope includes winner invoices and ticket orders. Organization scope includes those channels across its events plus direct offers, whose records are not attributed to an individual event. Reports include transaction filters, source coverage, reconciliation warnings, an all-records CSV download and refresh controls.

The report distinguishes paid transactions, successful refunds, recorded processing fees, open/failed auction invoices and pending ticket/direct-offer checkouts. Complimentary orders, draft/void invoices, expired/cancelled checkouts, bids and donation commitments are not collected payments. Donation commitments and recorded sponsorship commitments/receipts appear separately and are excluded from payment totals, as are CRM historical giving, fee-sponsor charges and supplier settlement obligations. Payment totals can include tax, optional Gather support and supplier costs; they are **not nonprofit net proceeds or bank payouts**. Processing fees are the stored amounts, not an assertion that all fee data has been reconciled.

Every API request verifies organizer access to the event. Organization-wide reports additionally verify organization access; each provider query is organization-scoped, with event filters where applicable. The read-only source queries select no payer names or email addresses. Reports are private/no-store and rate limited. Source queries were checked against the isolated sandbox Supabase schema without retrieving financial records.

Exact provider counts and stable ID pagination verify payment and refund coverage independently, including smaller provider page limits. Missing mirrors, failed queries, malformed or unsupported-currency records, changing counts, unverifiable pages, payment or refund sources above 10,000 records make the affected source unavailable. Missing sources or inconsistent refund/payment references suppress the combined total and display a known reconciled subtotal. Duplicate charge references require reconciliation rather than increasing collected payments. Only successful refund records reduce payments; contradictory refund statuses are flagged. CSV exports retain coverage labels and neutralize spreadsheet formulas in text fields.

`tests/financial-report.integration.mjs` executes the real report API, access helpers, source loader and financial aggregation against controlled D1/provider fixtures. Its 13 focused tests cover money arithmetic, refunds, commitments, scope isolation, duplicate records/references, pagination and limits, absent credentials/schema mirrors, malformed amounts, private summaries, CSV escaping and read-only behavior. No charges, refunds or financial mutations are performed. Authenticated browser/mobile acceptance and bank/payout reconciliation remain separate work.

AI brainstorm: explain reconciliation warnings in plain language and draft a closeout narrative from the selected report, citing its records and coverage. Calculations remain deterministic; AI should not invent missing payments, change transactions or present an incomplete report as reconciled.

## Module AI assistance and AI usage dashboard

See [AI_ASSISTANCE.md](./AI_ASSISTANCE.md) for module coverage, source projections, spending reservations, caching, image attempt caps, administrative pause controls, migration/configuration requirements and the provider-credit acceptance blocker. The AI usage/cost dashboard is distinct from the organizer event overview.
