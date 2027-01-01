# Organizer layout

The organizer dashboard is the layout reference: a 284px desktop sidebar and a main column aligned with the shell padding. The mobile shell provides the same navigation in a closable menu.

The shared white header follows the fundraiser breadcrumb reference: selected event, current screen, AI assistance, event messages, and an auction-preview link. Organizer controls retain their own meanings rather than opening bidder donation dialogs.

## Page transitions

`OrganizerPageFrame` resolves the authorized event on the server, before client modules fetch their data. An already-framed client module does not add a second shell. Existing direct module routes continue using `OrganizerRouteShell`.

All initial organizer data and code loading uses `WorkspaceLoading`: a spinning circle in the closeout-style panel with a message naming the screen. The circle respects reduced-motion preferences and the message is a polite live status. Ordinary internal organizer links show the same treatment while navigation starts; modified clicks, new tabs, API downloads, authentication, bidder links, and external destinations retain normal behavior. Browser back/forward restoration clears the outgoing loading state.

Real auction pages do not display the demo auction while data loads. Dashboard event changes also wait for the selected event before showing its figures. Supplier, sponsor, invoice, and AI-usage loading panels reuse the same component within their respective role layouts.

Review the transition and loaded state for: overview, event details, items, travel experiences, event run sheet, guest check-in, fulfillment, auction-page editor, marketplace, CRM, supporter list/profile, email-marketing views, email receipts, payments, financial reports, tickets, sponsors, direct offers, live controls, closeout, past events, feature explorer, and nonprofit settings/security. Public marketing and full-screen event displays retain their distinct layouts.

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
