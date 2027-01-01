export type EventSchedule = { starts: number; ends: number; paused: boolean };
export function eventPhase(event: EventSchedule, now: number) {
  if (
    !Number.isFinite(event.starts) ||
    !Number.isFinite(event.ends) ||
    event.ends <= event.starts
  )
    return "Needs dates";
  if (now >= event.ends) return "Closed";
  if (now < event.starts) return "Scheduled";
  return event.paused ? "Paused" : "Open";
}

export function organizerLinks(auctionId: string, organizationId: string) {
  const auction = encodeURIComponent(auctionId);
  const organization = encodeURIComponent(organizationId);
  return {
    overview: `/admin?auction=${auction}`,
    items: `/?view=Manage%20items&auction=${auction}`,
    settings: `/?view=Settings&auction=${auction}`,
    organization: `/?view=Nonprofit%20page&auction=${auction}`,
    homepage: `/homepage?nonprofit=${organization}&auction=${auction}`,
    tickets: `/admin/tickets?organization=${organization}&auction=${auction}`,
    messages: `/messages?organization=${organization}&auction=${auction}`,
    live: `/admin/live?auction=${auction}`,
    settlement: `/admin/settlement?auction=${auction}`,
  };
}

export type EventWorkflowInput = EventSchedule & {
  items: {
    isPublished?: boolean;
    title?: string;
    image?: string;
    description?: string;
  }[];
  timezone?: string;
  eventType?: string;
  eventStartsAt?: number;
  venueName?: string;
  venueAddress?: string;
  fulfillmentPolicy?: {
    pickupEnabled: boolean;
    pickupAddress: string;
    shippingEnabled: boolean;
  };
};
export type WorkflowCheck = {
  id: string;
  title: string;
  detail: string;
  complete: boolean;
  href: string;
};
export function organizerWorkflow(
  event: EventWorkflowInput,
  organization: { name: string; mission?: string } | null,
  payment: { status: string; livemode: boolean } | null,
  auctionId: string,
  organizationId: string,
  now: number,
) {
  const links = organizerLinks(auctionId, organizationId);
  const published = event.items.filter((item) => item.isPublished !== false);
  const missingDetails = published.filter(
    (item) =>
      !item.title?.trim() || !item.description?.trim() || !item.image?.trim(),
  ).length;
  const validDates = eventPhase(event, now) !== "Needs dates";
  const inPerson = event.eventType === "live" || event.eventType === "hybrid";
  const venueReady =
    !inPerson ||
    Boolean(
      event.eventStartsAt &&
      event.venueName?.trim() &&
      event.venueAddress?.trim(),
    );
  const fulfillment = event.fulfillmentPolicy;
  const checks: WorkflowCheck[] = [
    {
      id: "organization",
      title: "Organization details",
      complete: Boolean(
        organization?.name?.trim() && organization.mission?.trim(),
      ),
      detail:
        "Review your organization name and mission before sharing the event.",
      href: links.organization,
    },
    {
      id: "schedule",
      title: "Dates and event details",
      complete: validDates && venueReady,
      detail: !validDates
        ? "Set a closing time after the opening time."
        : !venueReady
          ? "Add the event date, venue name and address."
          : "Opening and closing times are set. Review the event time zone.",
      href: links.settings,
    },
    {
      id: "items",
      title: "Bidder-visible items",
      complete: published.length > 0 && !missingDetails,
      detail: !published.length
        ? "Add and publish your first auction item."
        : `${published.length} visible item${published.length === 1 ? "" : "s"}; ${event.items.length - published.length} draft${event.items.length - published.length === 1 ? "" : "s"}.${missingDetails ? ` ${missingDetails} visible item${missingDetails === 1 ? " needs" : "s need"} a title, description or photo.` : ""}`,
      href: links.items,
    },
    {
      id: "payments",
      title: "Payment connection",
      complete: payment?.status === "ready" && payment.livemode,
      detail:
        payment?.status === "ready"
          ? payment.livemode
            ? "Stripe reports a live payment connection. Complete your payment acceptance checks."
            : "Stripe is connected in test mode. Real-payment readiness still needs review."
          : payment?.status === "restricted"
            ? "Stripe needs updated information."
            : payment?.status === "pending"
              ? "Finish Stripe verification."
              : "Connect the nonprofit’s Stripe account.",
      href: links.overview + "#payment-connection",
    },
    {
      id: "fulfillment",
      title: "Pickup or shipping",
      complete: Boolean(
        fulfillment &&
        (fulfillment.shippingEnabled ||
          (fulfillment.pickupEnabled && fulfillment.pickupAddress?.trim())),
      ),
      detail:
        "Confirm how winners receive their items and review any pickup address or shipping charge.",
      href: links.settings,
    },
  ];
  const phase = eventPhase(event, now);
  const next = checks.find((check) => !check.complete);
  return {
    phase,
    checks,
    completed: checks.filter((check) => check.complete).length,
    next:
      phase === "Closed"
        ? { title: "Review payments and fulfillment", href: links.settlement }
        : next
          ? { title: next.title, href: next.href }
          : {
              title: "Preview the bidder experience",
              href: `/?auction=${encodeURIComponent(auctionId)}`,
            },
  };
}
