# Organizer layout

The organizer dashboard is the layout reference: a 284px desktop sidebar and a main column aligned with the shell padding. The mobile shell provides the same navigation in a closable menu.

## Shared components

- `OrganizerShell` owns navigation, organization/event identity, assistant access, and main-column spacing.
- `OrganizerRouteShell` frames server routes after resolving an authorized context through `organizerContext`. An explicit inaccessible event or mismatched nonprofit does not fall back to a different workspace.
- `OrganizerModule`, `OrganizerModuleBody`, and `StandaloneModuleHeader` allow modules to keep their standalone public layouts while removing duplicate page containers and headers when embedded.
- The shell's direct content container removes nested page-level centering. Text and form sections can still have readable widths.
- `/admin/settings` provides the nonprofit profile settings. Event details remain separate. Existing owner-only saving rules are preserved.

## Screen coverage

Organizer routes now share the shell for direct offers, live-event control, settlement, closeout, messages, marketplace, tickets, sponsors, supporter lists/profiles, email receipts, account security when opened from an event, nonprofit settings, the auction-page editor, and legacy item/event-setting screens. Existing run-sheet, check-in, fulfillment, dashboard, CRM, email-marketing, financial-report, past-auction, and feature-explorer screens inherit consistent main-column alignment.

Public marketing pages, bidder views, anonymous marketplace navigation, vendor workspaces, and full-screen stage displays retain their own layouts. No payment, authentication, pricing-access, or fulfillment APIs were changed by this layout pass.

## Validation

Five focused context tests cover inaccessible events, nonprofit mismatches, owner-only profile editing, nonprofit-only navigation, organization workspaces without events, and owner-scoped defaults. Six organizer-workflow tests cover event links and setup guidance. TypeScript and scoped lint are checked before release; the sandbox build is produced from the sandbox release branch.

Visual review should include sidebar presence and left alignment on the run sheet, marketplace, messages, live control, direct offers, settlement and closeout; nonprofit Settings navigation; preserved editor/stage actions; and mobile navigation opening and closing. Record any limits in the release report rather than implying unperformed checks passed.
