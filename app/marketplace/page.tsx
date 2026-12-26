import { getAppUser } from "@/lib/auth";
import MarketplaceCatalogue from "./marketplace-catalogue";
export const dynamic = "force-dynamic";
export const metadata = { title: "Supplier Marketplace | Gather" };
export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string }>;
}) {
  const params = await searchParams;
  return (
    <MarketplaceCatalogue
      signedIn={Boolean(await getAppUser())}
      partnerSlug={params.partner}
    />
  );
}
