import MarketplaceCatalogue from "@/app/marketplace/marketplace-catalogue";
export const dynamic = "force-dynamic";
export const metadata = { title: "Partner Profile | Gather" };
export default async function PartnerProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <MarketplaceCatalogue signedIn={false} directory partnerSlug={slug} />;
}
