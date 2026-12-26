# Supplier marketplace implementation and launch review

The marketplace uses Gather's existing D1 database, Supabase authentication and nonprofit verification, auction JSON/version checks, email service, and Stripe Connect client. Supplier obligations have their own private ledger. Marketplace auction lots remain ordinary Gather auction items, with supplier references retained in private D1 links.

## Entry points

| Route | Intended user |
| --- | --- |
| `/suppliers/onboarding` | Public seven-step supplier application |
| `/partners` and `/partners/[slug]` | Approved public partner profiles |
| `/marketplace` | Public catalogue and authenticated nonprofit requests, reservations, and settlement |
| `/vendors` | Individual supplier accounts and Gather inventory administrators |
| `/vendors/activate` | Email-bound, expiring supplier invitation acceptance |
| `/admin/suppliers` | Application, supplier, agreement, verification, and catalogue administration |
| `/admin/suppliers/catalogue-review` | Protected review of the actual Jewels With a Purpose materials |

The organizer sidebar links to the marketplace. Authentication preserves Vendor Portal and marketplace return paths. Approved marketing and About pages retain their existing implementation.

## Data and migrations

`db/marketplace-schema.ts`, exported through the existing schema, defines supplier applications, suppliers, individual memberships, invitations, immutable agreement versions, collections, catalogue products and revisions, pricing access, reservations, private auction links, settlements, payments, private assets, append-only audit events, and notification delivery records.

`drizzle/0015_illegal_mach_iv.sql` creates these tables and their indexes. Database triggers enforce atomic stock allocation, single release/restocking, immutable accepted snapshots and audit history, and one active supplier payment per settlement. It also records product revisions. Apply it using the established Sites deployment workflow. The earlier D1-compatible readiness backfill is retained from the verified sandbox release.

`supabase/migrations/202612170001_supplier_private_storage.sql` provisions the private `supplier-private` bucket with an 8 MB limit and JPEG, PNG, WebP, and PDF MIME types. The authenticated server validates signatures and extensions, checks supplier or application ownership, and returns private attachments. Publication of authorized images is a separate action using the existing `auction-images` bucket.

The protected application API is `app/api/marketplace/route.ts`. Domain validation and projections are in `lib/marketplace.ts`. Organization scoping, audited writes, catalogue persistence, and durable email delivery are in `lib/marketplace-store.ts`. Auction integration, supplier billing, manual reconciliation, Stripe collection, and refunds are in `lib/marketplace-settlement.ts`.

## Confidentiality and commercial controls

- Public catalogue responses use an explicit field projection. They exclude nonprofit acquisition prices, source costs, internal procurement costs, agreement records, contacts, and private documents.
- Private pricing requires an owned nonprofit, an explicit recorded pricing-interest request approved by Gather, and live `organizations.verification_status='verified'` in the existing Supabase database. Revocation blocks future pricing access. Transaction-scoped historical records remain accessible to their participants.
- Supplier users are scoped by active organization membership. Gather-operated inventory is managed by platform administrators without an external supplier application.
- External jewelry and Gather-sourced jewelry require an explicit exclusivity-change reference unless the supplier is Jewels With a Purpose. Existing nonprofit-owned auction item entry remains available.
- Product revisions, effective promotions, rates, agreement version, and fulfillment terms are snapshotted when the nonprofit accepts an offer. Supplier confirmation rechecks stock atomically and preserves that snapshot.
- Each package becomes its own auction draft. The nonprofit explicitly chooses the starting bid, increment, and public item value. Supplier costs never determine those fields automatically.
- Linked supplier lots cannot be duplicated or removed through generic item actions. Supplier-authorized release is available before bidding or sale and retains the historical supplier link.
- Physical shipment quantities, discrepancies, return tracking, receipt, condition, restock quantity, and exceptions are recorded. Inventory is credited only after inspection. Supplier payment and physical returns have independent completion checks.
- Paid consignment sales generate a single private settlement. Failed, unpaid, or partially refunded bidder obligations require resolution. Unsold consignment creates no acquisition debt. Agreed shipping is recorded separately.
- An expressly approved committed-inventory agreement may require payment at confirmation. Those goods cannot enter the auction until the supplier payment is confirmed. Donated acquisition charges require explicit agreement authorization.

## Supplier payments

The existing nonprofit auction proceeds flow is preserved. Supplier Checkout creates a separate direct charge on the supplier's connected Stripe account. It uses the installed Stripe API's `allowed_payment_method_types` filter for card or US bank account collection. Stripe-hosted onboarding collects identity and banking details. Electronic collection requires a recorded administrator funds-flow approval, accepted payment method, and an eligible supplier account/capability.

Verified webhook processing checks account, session, mode, currency, and amount. It retrieves current provider state before confirming a delayed ACH result and records actual processing fees when available. Pending payments prevent another active payment. Refunds and disputes are recorded through verified provider events. A provider-rejected checkout attempt can be released for an agreed manual alternative. An open unpaid checkout can be cancelled only after Stripe confirms expiration.

Paper-check records track reference, mailed, received, and cleared dates. The supplier or an authorized Gather administrator confirms clearance. External payments and completed manual refunds require payee verification and audit references. Checks are mailed directly to the accepted payee/address. Financial exceptions remain disputed while the underlying obligation is unresolved.

Stripe integration references are [direct charges](https://docs.stripe.com/connect/direct-charges) and [Checkout Session creation](https://docs.stripe.com/api/checkout/sessions/create).

## Jewels With a Purpose materials

The supplied archives contain 18 actual auction lots and 31 photographs. `data/jewels-catalogue.json` contains the supplier's descriptions and image mappings. `public/suppliers/jewels-with-a-purpose` contains the supplied photographs.

| Collection | Auction lots | Auction suitability |
| --- | --- | --- |
| Everyday Elegance | 12 | Silent |
| Elegant Mother-of-Pearl | 2 | Silent |
| Santorini Faith | 3 | Silent |
| Modern Elegance | 1 package | Live |

The protected catalogue-review screen imports these records as drafts. Repeating that import preserves existing products. The supplied pricing paragraphs and original Word documents are excluded from the public catalogue data and static assets.

Confidential nonprofit rates were extracted into the ignored local file `.supplier-materials/jewels-pricing.private.json`. An administrator can preview and confirm that file through the private rate-import API after creating the draft products. It must remain outside Git, public assets, build artifacts, and public documentation.

## Sandbox walkthrough and acceptance

1. Apply the D1 marketplace migration and provision the private Supabase bucket in the isolated sandbox.
2. Sign in with an existing Gather administrator account and open `/admin/suppliers/catalogue-review`.
3. Review all four collections and their supplied descriptions/photos. Prepare the 18 drafts and privately import the supplied rates.
4. Review the supplier application, record approved content permissions, and issue an individual invitation when the intended recipient and sending authorization are confirmed. Approval, account activation, and publication are separate.
5. Enter the actual signed agreement/version, ship and return responsibilities, lead time, return deadline, payment terms, payee details, and verified stock. Select the applicable agreement on each product. Approve the partner profile, collections, and initial products for publication.
6. Verify the intended nonprofit through the existing verification field, record its interest, approve pricing access, and confirm that public/bidder requests still receive no rates. Revoke access and repeat the denied request.
7. Request a lot or collection, confirm the reservation as the supplier, and explicitly configure its auction draft. Dispatch and receive the physical inventory with actual quantities.
8. Use the established auction and winner-payment flows. Reconcile actual sales, generate the distinct supplier settlement, verify check clearance or the configured Stripe test payment, return unsold inventory, inspect it, and close the reservation.
9. As a Gather administrator, create or duplicate a Gather-owned product, receive stock with a reason/procurement reference, publish it after authorization, and repeat reservation and fulfillment through the same workflow.
10. Inspect the private audit/payment export and notification delivery records. Due-return and settlement reminders can be sent from the supplier overview. Retry pending notifications without resubmitting the underlying application or order.

`tests/marketplace.integration.mjs` exercises the actual API/domain code using SQLite migrations and controlled authentication, mail, Supabase, and Stripe adapters. Its payment tests verify state handling without moving money. Real Stripe onboarding, ACH/card checkout, provider webhooks/refunds, email delivery, authenticated browser layout, and the actual supplier walkthrough remain environment-dependent acceptance checks.

## Remaining launch prerequisites

- Confirm the supplier's designated individual users and approve sending their invitations.
- Obtain and record the actual signed commercial agreement, shipping and return rules, payment deadlines, exception policy, and verified stock allocation.
- Approve the public partner profile and initial catalogue. The provided permission covers item descriptions and photographs. Public partner biography/logo/website permissions should be recorded during supplier approval.
- Complete supplier Stripe onboarding and document the separate funds flow if electronic collection is desired. Validate real test-mode card/ACH success, failure, delayed confirmation, fees, and refunds. An agreed manual/check path can be used where electronic configuration is pending.
- Finish the isolated sandbox walkthrough with Scott, resolve security/regression findings, and obtain the required production deployment approval.

The Day 2 target is a release objective. Supplier materials, configuration, commercial agreement, inventory confirmation, and deployment approval determine operational launch readiness.

## AI product photo assistant

The catalogue review and physical-product Vendor Portal cards offer **Ask your AI assistant to add more product photos**. Choose 2, 4, 6, 8 or 10 images, select individual guided suggestions or all, and upload actual private supplier references for otherwise unseen views. These suggestions are source-aware templates; image generation uses the actual OpenAI Images edits API. Selected AI-ready views share the explicitly chosen output count, with variations when appropriate. Selecting more ready views than the count requires an explicit quantity change.

Apply `drizzle/0016_supplier_photo_jobs.sql`. Set server-only `OPENAI_API_KEY` in the intended environment; optionally override `OPENAI_IMAGE_MODEL` (default `gpt-image-2.6-sunburst`). Without a key, shot planning and supplier request copying remain available, and generation is disabled. Consult the [Images edit API reference](https://developers.openai.com/api/reference/resources/images/methods/edit) for provider access and billing. The existing private supplier bucket is required. Private uploaded references are shared using short-lived signed URLs; source descriptions and photographs are sent to the provider, never confidential supplier costs.

Each output has a persistent job, explicit generation action, private image storage and human accuracy review. Approval and adding to the catalogue are separate actions. Publication also checks supplier consent and rights. Image provenance is retained in catalogue `imageNotes`; existing supplier photographs are preserved. Real ruler photographs remain supplier-only, and hidden angles, fastening details and scale require actual supplier references. AI output must be compared with the original product before approval; prompts cannot guarantee physical accuracy.

A duplicate batch key reuses its jobs. Processing claims a queued job once, so refreshing or an interrupted connection does not automatically repeat a potentially billed provider call. Recovery only checks an already stored image. Generation failures require an explicit new attempt. Focused tests mock provider responses and verify these controls without paid calls. Live provider access and output quality require configured credentials and a supplier acceptance walkthrough.
