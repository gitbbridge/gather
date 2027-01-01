import type { ReactNode } from "react";
import { OrganizerShell } from "@/components/organizer-shell";
import type { OrganizerContext } from "@/lib/organizer-context";

export function OrganizerRouteShell({ context, activeItem, children, optional = false }: { context: OrganizerContext; activeItem: string; children: ReactNode; optional?: boolean }) {
  if (!context && optional) return <>{children}</>;
  return <OrganizerShell auctionId={context?.auctionId || ""} auctionName={context?.auctionName || "Select an event"} organizationId={context?.organizationId || ""} organizationName={context?.organizationName || "Your nonprofit"} nonprofitSlug={context?.nonprofitSlug} activeItem={activeItem}>
    {context ? children : <section className="rounded-xl border bg-white p-6"><h1 className="text-2xl font-semibold">Choose an event you manage</h1><p className="mt-3 text-muted-foreground">Open your organizer dashboard and select the event or nonprofit for this page.</p><a href="/admin" className="mt-5 inline-flex min-h-12 items-center rounded-lg border px-4 font-semibold text-[#175b47]">Open my events</a></section>}
  </OrganizerShell>;
}
