# Shared header and loading review

The organizer workspace uses the fundraiser breadcrumb header and the closeout-style spinner with a destination-specific loading message. Supplier, sponsor, invoice, and AI-usage loading panels reuse the shared spinner inside their own role layouts. Approved marketing pages and the full-screen stage display retain their designs.

## Live browser evidence

Sandbox version 31, source `c69651bb7c6d4e0a07181a4199a29d2fd4fd9c95`, was reviewed on the Mountain Paws Rescue event with read-only navigation.

| Screen | Observed result |
| --- | --- |
| Overview | Shared breadcrumb header and selected event; dashboard loaded |
| Items | Shared header; real selected event loaded without the old demo layout |
| Event day | Shared header; “Loading event day…” observed; run sheet loaded |
| Close out event | “Building your closeout report…” observed; shared header and report loaded |
| Payments | “Loading payments…” observed; settlement loaded in the shared frame |
| Financial reports | Named spinner observed; report loaded with the shared header |
| Event details | “Loading event details…” observed; selected auction settings loaded |
| Nonprofit Settings | “Loading settings…” observed; correct nonprofit profile loaded |

The auction-page editor loading announcement was observed, but its loaded state was not verified during this pass. Chrome accessibility capture then failed in two windows. Do not describe the entire visual walkthrough as complete.

## Remaining visual review

Complete the editor, check-in, fulfillment, travel experiences, marketplace, CRM views and supporter profile, email-marketing views, email receipts, tickets, sponsors, direct offers, live controls, past auctions, feature explorer, security, and mobile menu/header transitions. Check browser back/forward recovery as well. Role-specific supplier, sponsor, and invoice loading changes also need a browser pass.

## Code checks

Targeted tests cover organizer entry destinations, transition filtering and labels, authorized context resolution, and passing the same resolved event/nonprofit to the header and client module. The default event order matches the existing auction API. TypeScript, scoped lint, and the native sandbox build are checked for release. Existing unrelated lint warnings remain.

No event content, invoices, payments, messages, supplier terms, or inventory were changed during this browser review. No live AI requests were made. Production was not deployed.

## Give Holidays catalogue preparation

A 36-column CSV preparation template and field guide were created in the user's Downloads folder. The current Give Holidays platform-admin form saves one package at a time; the generic donated-item CSV importer must not be used for these controlled travel products. A dedicated preview/validate/draft bulk-import flow is still required. The user has a 25–30-package demo file ready; inspect its actual columns before designing that importer. No catalogue file has been received or imported in this pass.
