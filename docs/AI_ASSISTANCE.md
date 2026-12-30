# Gather module AI assistance

Live AI activation and acceptance testing are deferred by request. Track the remaining checks in [To do later](TO_DO_LATER.md); no funded live acceptance result is claimed.

The AI usage dashboard is `/admin/ai-usage`, restricted to platform administrators. It is separate from the organizer event dashboard. Module assistance is implemented first; the usage/cost dashboard follows it in the same release. Approved marketing pages remain unchanged.

## Module coverage

| Module | Assistance | Entry point |
| --- | --- | --- |
| Organizer onboarding | Setup review, event-description draft, next steps | `/onboarding` |
| Supplier onboarding | Introduction draft, application-material review | `/suppliers/onboarding` |
| Event settings | Explain gaps and draft instructions | Auction settings editor |
| Auction items | Description improvements and missing-information review | Item management |
| Auction-page branding | Page-copy drafts and publication/content review | `/homepage` and nonprofit editor |
| Event day | Team briefing and run-sheet drafts | `/admin/event-day` |
| Financial reports | Explain reconciliation warnings and draft a financial narrative | `/admin/financial-report` and settlement |
| Closeout | Follow-up drafts and outstanding-work suggestions | `/closeout` |
| Donor CRM | Aggregate stewardship suggestions and message drafts | CRM workspace |
| Email marketing | Campaign-copy drafts and campaign planning | Email Marketing workspace |
| Messages | Event reminder drafts and clarity review | `/messages` and email settings |
| Tickets | Ticket-description drafts and recorded-availability explanations | Ticket workspace |
| Sponsors | Invitation drafts and tier/setup review | Sponsor workspace |
| Direct offers | Offer-copy drafts and promotion planning | Direct Offers workspace |
| Gather Live | Auctioneer briefings and run-sheet drafts | Live organizer workspace |
| Marketplace | Supplier enquiries and sourcing plans | Signed-in nonprofit marketplace |
| Vendor catalogue | Product-description improvements and photo/listing tasks | Vendor Portal and JWAP review |
| Module Planner | Explain documented blockers and draft handoffs | Protected Module Planner |
| Help/support | Workflow explanations and support-enquiry drafts | `/support` and personal messages |

These are task-specific text assistants, not autonomous operators. Users review the authorized context, choose a task, optionally add instructions and explicitly request assistance. Results are structured drafts with source references, missing-information flags and copy controls. No messages are sent, content published, records applied, scores changed, payments altered or tasks completed by the assistant. Public onboarding/support users must sign in for AI access. A selected event or authorized organization is required for private organizer context.

## Data boundaries

Every preview and generation verifies access on the server. Event context uses the established managed-auction access rules; organization-only context uses managed-organization access; supplier products are checked against supplier membership and ownership; Module Planner context requires a platform administrator. Preview hashes must still match current source facts at generation time. Sources are bounded samples with explicit warnings. Provider/schema failures are unavailable data, never invented zeroes or readiness.

Context projections exclude donor identities, contact lists, CRM private notes, bank details, supplier costs, nonprofit rates and commercial terms. Common email/phone/API-secret patterns are redacted, and users review the exact displayed context. Redaction is not a general-purpose guarantee that arbitrary free text contains no sensitive information. Do not enter personal contact details or credentials. Text requests do not include image pixels and must not claim to inspect images. Product descriptions and alt-text suggestions require human verification against the real product.

Financial assistants receive deterministic report summaries and coverage, not payer records. They explain existing figures without recalculating them or treating commitments as cash. CRM assistance uses aggregate counts and workload information, with no inferred donor wealth or sensitive traits.

## Spending and request controls

Text uses the fixed `gpt-6.1-terra` Standard configuration through the Responses API, with low reasoning, `store:false`, no tools and at most 1,800 billed output tokens. Request JSON is limited to 26,000 UTF-8 bytes. Model/rate changes require a code and cost-bound review. The [model documentation](https://developers.openai.com/api/docs/models/gpt-6.1-terra) and [pricing reference](https://developers.openai.com/api/docs/pricing) were checked during implementation: $1 per million input tokens and $5 per million output tokens. Recorded estimates conservatively charge all input tokens at the uncached rate and add a 25% allowance buffer. These are application estimates, not an OpenAI invoice or a cap on usage through other applications using the same key.

Each provider attempt atomically reserves $0.06 from both the global monthly allowance and the authorized workspace allowance before the provider call. The default global text allowance is $25/month, organization/supplier allowance $2/month and personal-workspace allowance $0.50/month, with additional request-count and rate limits. Valid reported token usage releases unused reservation. Uncertain requests retain their reservation and never automatically replay. Unexpected model/usage data freezes further text allowance. A provider credit rejection releases its known unbilled reservation and shows a funding error. A genuinely interrupted request remains uncertain because its billing cannot be assumed.

An unchanged, previously successful draft is reused privately for the same user and source fingerprint for up to 30 days without a new provider request. This cache window is not a deletion/retention policy for audit records. Raw instructions and source payloads are not stored in the request ledger; generated output, hashes, token metadata, request identifiers and usage events are private. The admin usage dashboard excludes source contents, prompts and generated drafts.

Image generation retains the existing private-review/publication workflow. Its separate default quota is 20 provider attempts per UTC month globally and 10 per supplier. Atomic generation claims enforce the cap, and a dedicated start timestamp prevents later reviews from consuming a new month's attempt count. Image costs vary with inputs/model/quality and are not covered by the text-dollar allowance. Administrators can pause new text or image attempts independently. Already-sent provider requests may still finish.

## Usage dashboard

`/admin/ai-usage` reports conservative text allowance consumption, known model-cost estimates, held reservations, module/status totals, workspace allowances, recent request/provider identifiers and image attempt counts. The month selector changes reporting; controls apply to current/future requests. Administrators can pause/resume text/images and lower the monthly text allowance. They cannot raise it beyond the deployment-configured ceiling. Changes require same-origin authenticated administrator requests, revisions and atomic audit entries. Pausing is rechecked when a reserved text request or image job is claimed.

## Configuration and rollout

Set `OPENAI_API_KEY` as a server-only secret in the isolated sandbox. `.env.example` lists text/image allowance variables. Do not expose the key to client bundles or source control. Apply migrations `0018_module_assistants.sql`, `0019_image_attempt_allowances.sql` and `0020_ai_usage_controls.sql`. Controls default enabled; the environment-level text kill switch is `AI_TEXT_ENABLED=false`.

The user-provided local `.env` key was configured only in Gather Sandbox. Model access succeeded, but the live provider probe returned `credit_balance_exhausted`; API credits must be available before generation can be accepted as live-working. One bounded live fixture smoke attempt was interrupted and was not automatically retried. A subsequent minimal connectivity diagnostic returned the credit error without token usage. No financial records, messages or content were modified by live verification. Keep this limitation visible until a successful funded-provider walkthrough is recorded.

`tests/module-assistant.integration.mjs` runs the real API/context/budget/dashboard logic against isolated SQLite and provider fixtures, including all 19 contexts, access/privacy boundaries, source review, caching, quota concurrency, interrupted requests, reconciliation freezes, administrator controls and credit rejection. `tests/marketplace.integration.mjs` additionally covers image quotas, parallel claims, pause controls and the existing publication gates. The live smoke is opt-in only (`GATHER_AI_LIVE_SMOKE=1`) and must not be retried automatically. Authenticated desktop/mobile acceptance remains a separate check.

The sandbox also records the last known credit-exhaustion warning as non-secret runtime metadata (`AI_PROVIDER_CREDIT_WARNING` and `AI_PROVIDER_CREDIT_CHECKED_AT`). Module previews and the usage dashboard display it; a successful later request clears the displayed warning without treating the metadata as a live account-balance API. Funding the provider account is an owner action, not an automated application operation.
