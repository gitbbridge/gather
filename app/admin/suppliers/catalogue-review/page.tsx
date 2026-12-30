import ModuleAssistant from "@/components/module-assistant";
import Image from "next/image";
import { requireAppUser } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { jewelsCatalogue } from "@/lib/jewels-catalogue";
import { MarketplaceLayout } from "@/components/marketplace/forms";
import ImportJewelsButton from "./import-jewels-button";
import ProductPhotoAssistant from "@/components/marketplace/product-photo-assistant";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Jewels With a Purpose Catalogue Review | Gather",
};
export default async function CatalogueReview() {
  const user = await requireAppUser("/admin/suppliers/catalogue-review");
  if (!isPlatformAdmin(user))
    return (
      <main className="p-8">
        <h1 className="text-2xl">Gather administrator access required</h1>
      </main>
    );
  return (
    <MarketplaceLayout
      title="Jewels With a Purpose"
      description="Gather's Exclusive Jewelry Partner. Review the supplied descriptions and photographs before catalogue publication."
    >
      <section className="mb-8 rounded-2xl border bg-white p-6">
        <h2 className="text-xl font-semibold">Supplier catalogue review</h2>
        <p className="mt-3 leading-7">
          18 auction lots across four collections, with 31 supplied photographs.
          Catalogue drafts have no entered prices, stock allocation, or
          commercial terms. Supplier activation and agreement confirmation are
          required before reservations.
        </p>
        <div className="mt-5">
          <ImportJewelsButton />
        </div>
      </section>
      {[
        "everyday-elegance",
        "mother-of-pearl",
        "santorini-faith",
        "modern-elegance",
      ].map((slug) => (
        <section key={slug} className="mb-12">
          <h2 className="mb-6 text-2xl font-semibold">
            {
              jewelsCatalogue.find((row) => row.collectionSlug === slug)
                ?.collectionName
            }
          </h2>
          <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-3">
            {jewelsCatalogue
              .filter((row) => row.collectionSlug === slug)
              .map((row) => (
                <article
                  key={row.sku}
                  className="rounded-2xl border bg-white p-5"
                >
                  <Image
                    unoptimized
                    width={1200}
                    height={1200}
                    src={row.images[0]}
                    alt={row.title}
                    className="aspect-square w-full rounded-xl object-contain"
                  />
                  <h3 className="mt-5 text-xl font-semibold">{row.title}</h3>
                  <p className="mt-2 font-medium text-[#526b5e]">
                    {row.auctionType === "live"
                      ? "Live auction package"
                      : "Silent auction lot"}
                  </p>
                  <p className="mt-4 whitespace-pre-wrap leading-7">
                    {row.description}
                  </p>
                  {row.images.length > 1 && (
                    <details className="mt-5">
                      <summary className="cursor-pointer font-semibold">
                        Additional supplier photograph
                      </summary>
                      {row.images.slice(1).map((image) => (
                        <Image
                          unoptimized
                          width={1200}
                          height={1200}
                          key={image}
                          src={image}
                          alt={`${row.title}, additional supplier view`}
                          className="mt-4 w-full rounded-xl object-contain"
                        />
                      ))}
                    </details>
                  )}
                  <ModuleAssistant selection={{module:"supplier",supplierId:"jewels-with-a-purpose",sku:row.sku}} label="Improve this listing with AI"/>
                <ProductPhotoAssistant
                    supplierId="jewels-with-a-purpose"
                    sku={row.sku}
                    title={row.title}
                    images={row.images}
                  />
                </article>
              ))}
          </div>
        </section>
      ))}
    </MarketplaceLayout>
  );
}
