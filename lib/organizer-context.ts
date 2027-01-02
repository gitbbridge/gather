import { getAppUser } from "@/lib/auth";
import { managedAuction, managedOrganization } from "@/lib/organizer-access";
import { database, type Nonprofit } from "@/lib/nonprofits";

export type OrganizerContext = { auctionId:string; auctionName:string; organizationId:string; organizationName:string; nonprofitSlug?:string; nonprofit:Nonprofit|null; canEditOrganization:boolean } | null;

export async function organizerContext({ auction, organization }: { auction?: string; organization?: string } = {}):Promise<OrganizerContext> {
  const user = await getAppUser();
  if (!user) return null;
  if (auction) {
    const access = await managedAuction(auction);
    if (!access || organization && access.row.nonprofit_id !== organization) return null;
    return { auctionId: auction, auctionName: access.auction.name, organizationId: access.nonprofit?.id || "", organizationName: access.nonprofit?.name || access.auction.organization, nonprofitSlug: access.nonprofit?.slug, nonprofit: access.nonprofit, canEditOrganization: access.nonprofit?.owner === user.userId };
  }
  if (organization) {
    const access = await managedOrganization(organization);
    if (!access) return null;
    const row = await database().prepare("SELECT id FROM auctions WHERE nonprofit_id=? ORDER BY json_extract(state,'$.starts') DESC,id LIMIT 1").bind(organization).first<{id:string}>();
    if (row) return organizerContext({auction:row.id,organization});
    return { auctionId: "", auctionName: "Organization workspace", organizationId: organization, organizationName: access.nonprofit.name, nonprofitSlug: access.nonprofit.slug, nonprofit: access.nonprofit, canEditOrganization: access.nonprofit.owner === user.userId };
  }
  // Match the auction API's default event so header identity and client data agree.
  const row = await database().prepare("SELECT id FROM auctions WHERE owner=? ORDER BY rowid DESC LIMIT 1").bind(user.userId).first<{id:string}>();
  if (row) return organizerContext({auction:row.id});
  const nonprofit = await database().prepare("SELECT id FROM nonprofits WHERE owner=? ORDER BY name,id LIMIT 1").bind(user.userId).first<{id:string}>();
  return nonprofit ? organizerContext({organization:nonprofit.id}) : null;
}
