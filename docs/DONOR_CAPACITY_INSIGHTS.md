# Donor Capacity Insights

Donor Capacity Insights combines Gather-owned affinity evidence, aggregate public economic context, conservative nonprofit-leadership matching, and optional licensed enrichment. It does not assert an individual's income or net worth.

## Product boundary

- Gather's authoritative giving and participation records remain unchanged.
- IRS SOI ZIP data is labeled aggregate neighborhood context.
- IRS Form 990/990-PF leadership candidates require conservative matching and review.
- Individual FEC contributor records are prohibited.
- Protected and unrelated demographic attributes must not be requested, stored, inferred, or sent to Brew.
- Paid providers remain disabled until an organization enables them and a platform administrator configures an explicit budget.
- Product packages live in `capacity_product_packages`; prices and allowances are configuration, not application constants.
- A future purchase record must snapshot package terms so later pricing changes do not alter an existing purchase.

## Current implementation

- `capacity_profiles` stores the current explainable affinity/capacity summary.
- `capacity_facts` stores source-linked evidence and review status.
- `capacity_identity_matches` holds candidate IRS/provider identity matches.
- `capacity_enrichment_jobs` and `capacity_provider_calls` support metering, budgets, retries, and auditability.
- `capacity_suppressions` prevents future enrichment for a contact.
- `capacity_zip_statistics` and `capacity_nonprofit_leaders` are server-only public-data indexes.
- `/api/capacity-insights` loads, refreshes, suppresses, and restores a contact's free profile.
- The supporter profile renders the explanation and a sanitized Brew campaign brief.

Paid Melissa, RentCast, BatchData, or HouseCanary calls are not enabled until credentials, pricing, fundraising use, SaaS display/redistribution, retention, correction, and deletion terms are approved.

## Importing IRS ZIP statistics

After applying the database migration:

```powershell
npm run capacity:import -- zip https://www.irs.gov/pub/irs-soi/23zpallagi.csv 2023
```

The importer aggregates IRS SOI rows by ZIP, calculates average AGI and high-income-return share, and derives a national ZIP percentile. These are neighborhood statistics only.

## Importing nonprofit leadership records

The leadership importer accepts normalized JSONL extracted from IRS Form 990/990-PF XML:

```powershell
npm run capacity:import -- leaders C:\secure-data\irs-990-leaders.jsonl
```

Each line requires:

```json
{"filing_id":"...","ein":"...","organization_name":"...","person_name":"...","normalized_person_name":"...","title":"Trustee","city":"Denver","state":"CO","tax_year":2025,"source_url":"https://..."}
```

## Brew boundary

Brew receives an abstract audience strategy, organization/campaign facts, organizer-approved interests, tone, and ask guidance. It never receives a property address, property value, household-income band, raw provider response, or the reason a person was classified as higher capacity.
