export const journeyStatuses = ["Not Tested", "Passed", "Failed", "Blocked"] as const;
export type JourneyStatus = typeof journeyStatuses[number];

export const journeyRoles = [
  "Nonprofit Organizer",
  "Donor / Bidder",
  "Give Holidays Fulfillment Manager",
  "Gather Platform Administrator",
] as const;
export type JourneyRole = typeof journeyRoles[number];

export type JourneyStep = {
  id: string;
  title: string;
  instruction: string;
  href: string;
  modules: string[];
};

export type JourneyDefinition = {
  role: JourneyRole;
  summary: string;
  steps: JourneyStep[];
};

export const userJourneys: JourneyDefinition[] = [
  {
    role: "Nonprofit Organizer",
    summary: "Validate the complete organizer workflow from registration through financial closeout.",
    steps: [
      { id: "organizer-register", title: "Register and create an organization", instruction: "Create or sign in with the sandbox organizer account and create an organization.", href: "/auth?return_to=%2Fonboarding", modules: ["Authentication", "Organizations"] },
      { id: "organizer-onboarding", title: "Complete organization onboarding", instruction: "Complete the required organization profile and confirm the draft persists.", href: "/onboarding", modules: ["Onboarding", "Organizations"] },
      { id: "organizer-create-auction", title: "Create a fundraising auction", instruction: "Create an auction and verify it appears in the organizer workspace.", href: "/onboarding", modules: ["Onboarding", "Auctions"] },
      { id: "organizer-items", title: "Add items and configure bidding", instruction: "Add auction items, starting bids, increments, and bidding dates.", href: "/admin", modules: ["Auctions", "Items"] },
      { id: "organizer-payments", title: "Configure payments and delivery", instruction: "Review sandbox payment processing and winner-delivery settings without collecting live money.", href: "/admin/settlement", modules: ["Payments", "Fulfillment"] },
      { id: "organizer-publish", title: "Publish and open the auction", instruction: "Publish the auction and confirm the public sandbox page opens.", href: "/admin", modules: ["Auctions", "Auction Page Builder"] },
      { id: "organizer-manage", title: "Manage bidding and event activity", instruction: "Review bids, messages, supporters, and event activity for the selected auction.", href: "/admin", modules: ["Auctions", "Messages", "Supporters"] },
      { id: "organizer-close", title: "Close auction and review finances", instruction: "Run sandbox closeout and verify winner and financial records.", href: "/closeout", modules: ["Closeout", "Payments", "Reports"] },
    ],
  },
  {
    role: "Donor / Bidder",
    summary: "Validate discovery, bidding, notifications, winner payment, and receipt history.",
    steps: [
      { id: "bidder-discover", title: "Discover a public auction", instruction: "Open a seeded public auction from the sandbox directory.", href: "/testing#page-directory", modules: ["Public Auction"] },
      { id: "bidder-register", title: "Register or sign in", instruction: "Sign in with a sandbox bidder account and return to the auction.", href: "/auth?return_to=%2Faccount", modules: ["Authentication", "Bidder Access"] },
      { id: "bidder-browse", title: "Browse auction items", instruction: "Search, filter, and open an item detail page.", href: "/testing#page-directory", modules: ["Public Auction", "Items"] },
      { id: "bidder-watch", title: "Add an item to the watchlist", instruction: "Watch an item and confirm it is retained in the bidder account.", href: "/account", modules: ["Watchlist", "Bidder Account"] },
      { id: "bidder-bid", title: "Place a bid", instruction: "Place a sandbox bid and confirm the bid history and high-bid state.", href: "/account", modules: ["Bidding", "Bidder Account"] },
      { id: "bidder-notifications", title: "Receive bid-status notifications", instruction: "Verify the sandbox notification record for bid or outbid status.", href: "/account", modules: ["Notifications", "Bidding"] },
      { id: "bidder-result", title: "Win or lose at auction close", instruction: "Close the test auction and verify the bidder result.", href: "/my-wins", modules: ["Closeout", "My Wins"] },
      { id: "bidder-payment", title: "Complete winner payment", instruction: "Complete Stripe test-mode winner checkout with no live charge.", href: "/my-wins", modules: ["Winner Checkout", "Payments"] },
      { id: "bidder-receipt", title: "View receipt and My Wins", instruction: "Verify the paid record and receipt are visible in My Wins.", href: "/my-wins", modules: ["Receipts", "My Wins"] },
    ],
  },
  {
    role: "Give Holidays Fulfillment Manager",
    summary: "Validate travel-package assignment, certificate handling, redemption, booking, and completion.",
    steps: [
      { id: "travel-catalog", title: "View the travel package catalog", instruction: "Review active sandbox travel packages and their terms.", href: "/admin/give-holidays", modules: ["Give Holidays"] },
      { id: "travel-associate", title: "Associate a package with an auction", instruction: "Add a travel package to a sandbox auction.", href: "/admin/give-holidays", modules: ["Give Holidays", "Auctions"] },
      { id: "travel-sale", title: "Receive completed-sale notification", instruction: "Verify the sold package appears in fulfillment after test closeout.", href: "/admin/give-holidays/fulfillments", modules: ["Give Holidays", "Notifications"] },
      { id: "travel-winner", title: "Review winner information", instruction: "Open the fulfillment record and verify the correct sandbox winner.", href: "/admin/give-holidays/fulfillments", modules: ["Give Holidays", "Supporters"] },
      { id: "travel-certificate", title: "Issue the travel certificate", instruction: "Issue a sandbox certificate and preserve its audit record.", href: "/admin/give-holidays/fulfillments", modules: ["Give Holidays", "Fulfillment"] },
      { id: "travel-redemption", title: "Track redemption request", instruction: "Record a sandbox redemption request and verify status history.", href: "/admin/give-holidays/fulfillments", modules: ["Give Holidays", "Fulfillment"] },
      { id: "travel-booking", title: "Coordinate travel booking", instruction: "Update booking coordination notes without initiating real fulfillment.", href: "/admin/give-holidays/fulfillments", modules: ["Give Holidays", "Fulfillment"] },
      { id: "travel-complete", title: "Confirm fulfillment", instruction: "Mark the sandbox fulfillment complete and verify the final record.", href: "/admin/give-holidays/fulfillments", modules: ["Give Holidays", "Fulfillment"] },
    ],
  },
  {
    role: "Gather Platform Administrator",
    summary: "Validate platform oversight, access control, issues, payments, and audit evidence.",
    steps: [
      { id: "admin-access", title: "Access platform administration", instruction: "Open the protected administrator workspace.", href: "/admin/module-planner", modules: ["Platform Administration"] },
      { id: "admin-organizations", title: "Review nonprofit organizations", instruction: "Review sandbox organizations and their selected auctions.", href: "/admin/auctions", modules: ["Organizations", "Auctions"] },
      { id: "admin-auctions", title: "Monitor active auctions", instruction: "Review active, paused, and closed sandbox auctions.", href: "/admin/auctions", modules: ["Auctions"] },
      { id: "admin-payments", title: "Review bidding and payments", instruction: "Review sandbox financial and bidding records without live processing.", href: "/admin/settlement", modules: ["Bidding", "Payments"] },
      { id: "admin-issues", title: "Review reported issues", instruction: "Review the existing sandbox issue queue and annotation evidence.", href: "/testing#report-issue", modules: ["Sandbox Testing Center"] },
      { id: "admin-permissions", title: "Verify roles and permissions", instruction: "Confirm platform-admin and nonprofit-level access boundaries.", href: "/admin/security", modules: ["Authentication", "Security"] },
      { id: "admin-audit", title: "Review audit and activity history", instruction: "Review preserved Module Planner and testing history.", href: "/admin/module-planner", modules: ["Audit", "Module Planner"] },
    ],
  },
];

export function journeyForRole(role: string) {
  return userJourneys.find((journey) => journey.role === role) || null;
}

export function stepForRole(role: string, stepId: string) {
  return journeyForRole(role)?.steps.find((step) => step.id === stepId) || null;
}

export function latestStepResults<T extends { stepId: string; testedAt: number; createdAt?: number }>(rows: T[]) {
  const latest = new Map<string, T>();
  for (const row of rows) {
    const existing = latest.get(row.stepId);
    if (!existing || row.testedAt > existing.testedAt || (row.testedAt === existing.testedAt && (row.createdAt || 0) > (existing.createdAt || 0))) latest.set(row.stepId, row);
  }
  return latest;
}

export function journeyProgress(stepIds: string[], rows: Array<{ stepId: string; status: JourneyStatus; testedAt: number; createdAt?: number }>) {
  const latest = latestStepResults(rows);
  const counts = { passed: 0, failed: 0, blocked: 0, untested: 0 };
  for (const stepId of stepIds) {
    const status = latest.get(stepId)?.status || "Not Tested";
    if (status === "Passed") counts.passed += 1;
    else if (status === "Failed") counts.failed += 1;
    else if (status === "Blocked") counts.blocked += 1;
    else counts.untested += 1;
  }
  return { ...counts, total: stepIds.length, percent: stepIds.length ? Math.round((counts.passed / stepIds.length) * 100) : 0, verified: counts.passed === stepIds.length && counts.failed === 0 && counts.blocked === 0 && counts.untested === 0 };
}

export function journeyStepHref(href: string, context: { runId: string; role: JourneyRole; stepId: string }) {
  const [path, hash = ""] = href.split("#", 2);
  const url = new URL(path, "https://sandbox.gatherforgood.bid");
  url.searchParams.set("journeyRun", context.runId);
  url.searchParams.set("journeyRole", context.role);
  url.searchParams.set("journeyStep", context.stepId);
  return `${url.pathname}${url.search}${hash ? `#${hash}` : ""}`;
}
