# Give Holidays demo catalogue

The approved direction is the supplied **Option A**: destination hero, clear inclusions and blackout dates, named accommodation, supplied photographs, room information and booking terms, with a right-hand action widget. The widget stacks above the detailed information on mobile. Actual bidding and auction-item creation retain their existing handlers and permissions.

`/give-holidays` is an authenticated collection. Active packages come from the existing safe catalogue view. Inactive demo drafts are additionally visible only after the existing platform-administrator/MFA check succeeds. Private costs, markup, supplier references and internal notes are excluded from page props. Draft previews have no reservation, purchase or add-to-auction action. The admin editor links to the collection preview; the organizer experiences module links to it with the current event.

## Supplied demo data

The local `give-holidays-catalogue-demo-2027-01-01.csv` contains 27 `draft_demo` records. Its contents and confidential prices are not committed to source control. The CSV is authoritative for package facts; the HTML mockup supplies visual direction only. For example, Charleston remains three nights with the CSV's booking and validity terms, rather than the mockup's sample two-night terms.

The sandbox-only importer is `scripts/import-give-holidays-demo.mjs`. Supply the local CSV path with sandbox environment variables loaded. The default is a dry run; `--apply` inserts inactive drafts. It refuses any Supabase URL except the isolated sandbox, validates integer cents and cost reconciliation, rejects duplicate codes and live statuses, and never updates existing records. Repeated runs preserve imported drafts and any later photo edits. Existing conflicting or activated packages cause a stop. One atomic insert creates missing drafts. Verification checks both draft status and absence from the active catalogue.

All 27 records were inserted into sandbox and verified inactive. Eleven lack stated value and Buy Now pricing; these remain unset and display as pending. All image URLs are pending. Approved destination, named-hotel and included-experience image URLs can be entered in the existing admin editor. No mockup hotel, inclusion, expiry date, price or commercial guarantee is substituted for supplied facts. No database migration or production database change was required.

## Validation and remaining work

Focused parser, reconciliation, display-privacy and bidding tests pass. TypeScript and the deployment build are checked separately during release. No live AI requests or payment actions are needed.

Before activation: approve supplier agreements and package terms; provide approved photography; resolve missing stated values/Buy Now values where applicable; review private economics and availability; perform a real organizer and bidder acceptance walkthrough. Demo imports do not authorize activation.

AI productivity idea for later: flag missing package information and draft photo briefs from approved facts. Require human review of all commercial terms and never invent hotels, included experiences or availability. Live AI acceptance testing remains deferred.
