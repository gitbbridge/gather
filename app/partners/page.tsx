import MarketplaceCatalogue from "@/app/marketplace/marketplace-catalogue";
export const metadata = { title: "Our Partners | Gather" };
export default function PartnersPage() {
  return <MarketplaceCatalogue signedIn={false} directory />;
}
