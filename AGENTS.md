# Gather Project Instructions

These instructions apply to all work in this repository and must be followed for every Gather development task.

## AI productivity review

- After each module addition, briefly brainstorm with the user how AI could assist that module's users and improve productivity.

## Canonical project and version history

- The only authorized active development directory is `C:\Users\inboxblake\development\CAL\gather-work`.
- The official GitHub repository and version history is `https://github.com/gitbbridge/gather`.
- The production website is `https://gatherforgood.bid`.
- Do not develop, edit, build for deployment, or deploy from `gather-production`, a temporary Sites checkout, or any other directory.
- Temporary or historical checkouts may be inspected for recovery, but they must never become independent development projects or deployment sources.
- Never silently switch branches, projects, directories, repositories, or deployment sources.

## Approved baseline and protected frontend

- Commit `584e8c4` is the approved marketing restoration baseline.
- The marketing homepage in `app/landing-page.tsx` and the About Give Holidays page in `app/about/give-holidays/page.tsx` are approved design assets.
- Preserve the approved pages' content, styling, layout, imagery, and navigation.
- Never redesign or modify either approved page unless the user explicitly requests changes to that page.
- Preserve all existing approved designs and application functionality.

## Organizer layout contract

- Authenticated nonprofit organizer screens use `OrganizerShell` or `OrganizerRouteShell`, with the dashboard as the layout reference.
- Align page content with the shell's left padding and use the available main-column width. Do not add another centered, padded, maximum-width page container inside the shell; retain narrower widths for readable text where useful.
- Modules shared with public or bidder routes use the organizer module wrappers so their standalone layouts remain intact. Public marketing, bidder pages, vendor workspaces, and full-screen stage displays retain their appropriate layouts.
- Carry the selected auction and nonprofit through navigation. Nonprofit profile settings live at `/admin/settings`; event settings remain distinct.
- Review changed organizer screens at desktop and mobile sizes, including navigation, loading states, and page-specific actions.
- Use the shared breadcrumb header in `OrganizerShell` on every organizer screen. Resolve the organizer frame on the server before client data loads, and avoid duplicate module headers.
- Page transitions and initial data/code loading use `WorkspaceLoading`: the closeout-style spinning circle and a message naming the destination. Keep the header and sidebar visible; never render demo data while a real event loads.

## Change discipline

- Before editing, confirm the working directory, inspect the current Git branch and HEAD, and run `git status`.
- Preserve all existing uncommitted work. Do not overwrite, discard, stage, or commit unrelated user changes.
- Never modify onboarding or backend systems during a frontend-only task.
- Never introduce unrelated functionality or broad cleanup into a focused task.
- Make focused commits containing only completed, intended work.
- Never reset, force-push, rewrite history, or perform destructive Git operations without explicit user authorization.
- Never overwrite existing commits or newer work.

## Deployment controls

- Never deploy without the user's explicit approval for that deployment.
- Before every production deployment:
  1. Confirm the source directory is `C:\Users\inboxblake\development\CAL\gather-work`.
  2. Identify and report the exact Git commit proposed for deployment.
  3. Confirm the approved marketing homepage and About Give Holidays page are present.
  4. Run one production build when required for deployment. Use risk-based verification:
     - **Cosmetic, copy, navigation, and styling changes:** No automated tests required. Verify only the changed element and perform a basic live-page check after deployment.
     - **Localized functional changes:** Run only directly affected tests.
     - **Payments, authentication, bidding, databases, security, and fulfillment:** Run relevant targeted tests and essential integration checks.
     - **Major releases:** Run comprehensive regression tests when warranted by the changes.
     - Never rerun previously successful checks unless the code or environment has materially changed.
  5. Report failures from checks actually performed. Do not run additional tests solely to discover pre-existing failures unrelated to the requested change.
  6. Verify that only intended changes are included in the proposed deployment.
  7. Obtain the user's explicit authorization to deploy.
- Every deployment must identify its source commit.
- After deployment, report the production version and exact Git commit deployed.

