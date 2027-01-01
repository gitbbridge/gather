import { getAppUser } from "@/lib/auth";
import MarketplaceCatalogue from "./marketplace-catalogue";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";
export const dynamic = "force-dynamic";
export const metadata = { title: "Supplier Marketplace | Gather" };
export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string;organization?:string;auction?:string }>;
}) {
  const params = await searchParams;
  const user=await getAppUser();
  const context=user?await organizerContext(params):null;
  return (
    <OrganizerRouteShell context={context} activeItem="Marketplace" optional><MarketplaceCatalogue
      signedIn={Boolean(user)}
      partnerSlug={params.partner}
      initialOrganizationId={context?.organizationId||""}
    /></OrganizerRouteShell>
  );
}
