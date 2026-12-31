import { z } from "zod";

export const eventFeatureIds = ["run_sheet", "tickets", "check_in", "marketplace", "sponsors", "live", "crm", "email_marketing", "messages", "direct_offers", "reports", "fulfillment", "closeout"] as const;
export type EventFeatureId = typeof eventFeatureIds[number];
export const featureCommand = z.object({ auctionId: z.string().uuid(), feature: z.enum(eventFeatureIds), enabled: z.boolean(), revision: z.number().int().nonnegative() }).strict();
export type WorkspacePreferences = { workspaceFeatures?: EventFeatureId[]; workspaceFeatureRevision?: number };
export type FeatureEvent = WorkspacePreferences & { eventType?: string; ends: number; plannedCapabilities?: { liveAuction?: boolean }; liveSessionStatus?: string };
export type FeatureUsage = { tickets: number; admissions: number; sponsors: number; invoices: number; supplierLinks: number; tasks: number; ticketingEnabled: boolean };
export type FeatureConfiguration = {
  auctionId: string; selected: EventFeatureId[]; recommended: EventFeatureId[]; inUse: Partial<Record<EventFeatureId, string>>;
  revision: number; usageUnavailable: boolean;
};
export const eventFeatures: { id: EventFeatureId; label: string; nav: string; group: string; description: string; setup: string }[] = [
  { id: "run_sheet", label: "Event run sheet", nav: "Event day", group: "Run your event", description: "Coordinate preparation, event-day work and closeout with a saved task checklist.", setup: "Add tasks, responsibilities and deadlines. Task completion does not change payments or fulfillment." },
  { id: "tickets", label: "Ticket sales", nav: "Tickets", group: "Run your event", description: "Offer paid or complimentary admission, including group tickets.", setup: "Create ticket types and explicitly enable sales when ready. Adding this tool does not turn sales on." },
  { id: "check_in", label: "Guest check-in", nav: "Guest check-in", group: "Run your event", description: "Find issued admissions, prevent duplicate entry and record arrivals.", setup: "Uses issued admission tickets. Online bidder registration alone does not issue an admission." },
  { id: "live", label: "Live auction", nav: "Gather Live", group: "Run your event", description: "Coordinate an auctioneer-led live auction and its event display.", setup: "Review live items and session controls before starting. Adding this tool never starts live bidding." },
  { id: "marketplace", label: "Supplier marketplace", nav: "Marketplace", group: "Build your fundraiser", description: "Find supplier products and collections to offer at your auction.", setup: "Confidential pricing requires nonprofit verification and approval. Inventory and commercial terms must be confirmed." },
  { id: "sponsors", label: "Sponsorships", nav: "Sponsors", group: "Build your fundraiser", description: "Manage event sponsors, recognition and sponsorship commitments.", setup: "Create sponsorship tiers and confirm commitments. A commitment is not a collected payment." },
  { id: "direct_offers", label: "Direct fundraising offers", nav: "Direct offers", group: "Build your fundraiser", description: "Offer supported fundraising products outside competitive bidding.", setup: "Review each offer’s availability, terms and payment requirements before sharing it." },
  { id: "crm", label: "Donor contacts", nav: "Donor CRM", group: "Reach your supporters", description: "Keep donor relationships, activity and follow-up organized.", setup: "Review contact accuracy and communication permissions before using your audience." },
  { id: "email_marketing", label: "Email campaigns", nav: "Email Marketing", group: "Reach your supporters", description: "Prepare invitations, campaigns and approved supporter audiences.", setup: "Review recipients and copy before sending. Adding this tool does not send messages or start an automation." },
  { id: "messages", label: "Event messages", nav: "Messages", group: "Reach your supporters", description: "Prepare event announcements and communicate with participants.", setup: "Review the selected audience and message before sending." },
  { id: "reports", label: "Financial reports", nav: "Financial reports", group: "Finish your event", description: "Review recorded payments, refunds and outstanding amounts.", setup: "Use authoritative payment records; commitments and collected funds are shown separately." },
  { id: "fulfillment", label: "Winner pickup and delivery", nav: "Winner fulfillment", group: "Finish your event", description: "Track individual invoiced items through pickup or delivery.", setup: "Verify payment before handing over items. Travel fulfillment uses its specialist workflow." },
  { id: "closeout", label: "Event closeout", nav: "Close out event", group: "Finish your event", description: "Review winners, create combined invoices and plan follow-ups.", setup: "Invoice creation requires closed items and a ready payment connection. Review the actual closeout steps before proceeding." },
];
export function featureHref(id: EventFeatureId, auctionId: string, organizationId: string) {
  const a = encodeURIComponent(auctionId), o = encodeURIComponent(organizationId), query = `organization=${o}&auction=${a}`;
  return { run_sheet: `/admin/event-day?${query}`, tickets: `/admin/tickets?${query}`, check_in: `/admin/check-in?${query}`, marketplace: `/marketplace?organization=${o}`, sponsors: `/admin/sponsors?${query}`, live: `/admin/live?auction=${a}`, crm: `/admin/crm?${query}`, email_marketing: `/admin/email-marketing?${query}`, messages: `/messages?${query}`, direct_offers: `/admin/direct-offers?organization=${o}`, reports: `/admin/financial-report?${query}`, fulfillment: `/admin/fulfillment?${query}`, closeout: `/closeout?auction=${a}` }[id];
}
export function featureConfiguration(auctionId: string, event: FeatureEvent, usage: FeatureUsage | null, now = Date.now()): FeatureConfiguration {
  const recommended: EventFeatureId[] = ["run_sheet"];
  if (["live", "hybrid"].includes(event.eventType || "")) recommended.push("check_in");
  if (event.eventType === "live" || event.plannedCapabilities?.liveAuction) recommended.push("live");
  if (Number.isFinite(event.ends) && event.ends <= now) recommended.push("reports", "fulfillment", "closeout");
  const inUse: FeatureConfiguration["inUse"] = {};
  if (usage) {
    if (usage.ticketingEnabled || usage.tickets > 0) inUse.tickets = "Ticket sales or ticket types already exist for this event.";
    if (usage.admissions > 0) inUse.check_in = "Admissions have already been issued for this event.";
    if (usage.sponsors > 0) inUse.sponsors = "This event already has sponsor records.";
    if (usage.invoices > 0) { inUse.reports = "This event has invoices to reconcile."; inUse.fulfillment = "This event has invoiced items to review."; inUse.closeout = "This event has winner invoices."; }
    if (usage.supplierLinks > 0) inUse.marketplace = "Supplier inventory is linked to this auction.";
    if (usage.tasks > 0) inUse.run_sheet = "This event already has run-sheet tasks.";
  }
  if (event.liveSessionStatus && event.liveSessionStatus !== "not_started") inUse.live = "This event has an existing live-auction session.";
  const selected = event.workspaceFeatures === undefined ? recommended : z.array(z.enum(eventFeatureIds)).max(eventFeatureIds.length).parse(event.workspaceFeatures);
  return { auctionId, selected: [...new Set(selected)], recommended, inUse, revision: event.workspaceFeatureRevision || 0, usageUnavailable: !usage };
}
export function workspaceNavigationVisible(label: string, activeItem: string, config: FeatureConfiguration | null) {
  if (label === activeItem || !config || config.usageUnavailable) return true;
  const feature = eventFeatures.find(f => f.nav === label);
  return !feature || config.selected.includes(feature.id) || Boolean(config.inUse[feature.id]);
}
export function updateWorkspacePreference<T extends WorkspacePreferences>(event: T, selected: EventFeatureId[], feature: EventFeatureId, enabled: boolean): T {
  return { ...event, workspaceFeatures: enabled ? [...new Set([...selected, feature])] : selected.filter(id => id !== feature), workspaceFeatureRevision: (event.workspaceFeatureRevision || 0) + 1 };
}
