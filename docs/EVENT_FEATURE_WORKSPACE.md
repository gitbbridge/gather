# Focused organizer workspace

The organizer shell now has **Your auction** and **Explore event features**. Core event details, items, auction-page editing and payments stay available. Advanced navigation contains email/receipt configuration and past auctions. The explorer describes all optional tools, their purpose and remaining setup, and offers **Add to my auction**, **Hide from workspace**, and direct Open links.

These are navigation preferences, not feature activation. Adding Tickets does not enable sales. Adding live auction does not start a session. Hiding a tool never deletes records, disables sales, cancels campaigns or changes event settings. Existing direct URLs remain authorized by their original modules; navigation is not a permission system.

Suggestions use the event format, planned live-auction capability and closed-event phase. In-use ticketing/admissions, sponsor records, invoices, supplier links and non-archived run-sheet tasks keep their tools visible. Existing live sessions stay visible. The current page also stays in the menu even if unpinned. If usage probes fail, all tools remain available with an explanatory message rather than guessing that no feature is needed.

Preferences are stored in the existing D1 auction JSON as `workspaceFeatures` and `workspaceFeatureRevision`; no new database migration is required. The owner/admin-only `/api/event-features` endpoint scopes all reads to the authorized event. Writes require same-origin authentication, rate limits and a preference revision. Version-checked updates retry concurrent unrelated auction activity without overwriting it. Preferences are removed from the public auction projection.

This first pass focuses the shared OrganizerShell and adds discovery to the dashboard setup checklist. Existing individual modules retain their settings and any module-specific navigation. Optional selections do not add checks to launch readiness. Broader conditional field presentation and onboarding questions can use this pattern in subsequent work.

Run `node --test tests/event-features.integration.mjs` for focused configuration, authorization, scoping, concurrency, privacy and preservation checks.

AI idea for the deferred pass: explain which tools fit an organizer’s stated plan and suggest a small starting set, with explicit review before saving choices. The rules-based suggestions already work without an AI call or AI cost.
