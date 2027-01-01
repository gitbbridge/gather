import { requireAppUser } from "@/lib/auth";
import MessagesClient from "./messages-client";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Messages | Gather",
  description: "Private auction conversations and organizer updates.",
};
export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams(
    Object.entries(params).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  ).toString();
  await requireAppUser(`/messages${query ? `?${query}` : ""}`);
  const context=params.auction||params.organization?await organizerContext(params):null;
  const scoped=context?{...params,organization:context.organizationId,auction:context.auctionId}:params;
  return <OrganizerRouteShell context={context} activeItem="Messages" optional><MessagesClient params={scoped}/></OrganizerRouteShell>;
}
