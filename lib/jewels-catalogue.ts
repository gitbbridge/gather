import source from "@/data/jewels-catalogue.json";
import type { CatalogueProduct } from "./marketplace";

export const jewelsCatalogue = source;
export const jewelsContentAuthorization =
  "Supplier correspondence supplied by Gather owner authorizes item descriptions and photographs for website use, excluding all pricing information.";
export function jewelsDraft(row: (typeof source)[number]): CatalogueProduct {
  return {
    sku: row.sku,
    title: row.title,
    category: "Jewelry",
    description: row.description,
    collectionId: `jwap-${row.collectionSlug}`,
    images: row.images,
    imageRights: jewelsContentAuthorization,
    type: "physical",
    packageComposition: row.packageComposition,
    packageUnits: row.packageUnits,
    auctionType: row.auctionType === "live" ? "live" : "silent",
    publicValueCents: null,
    publicValueApproved: false,
    nonprofitCostCents: null,
    acquisitionCostCents: null,
    procurementCostCents: null,
    termsId: null,
    fulfillmentOwnerId: "jewels-with-a-purpose",
    status: "draft",
    approved: false,
    availableFrom: null,
    availableUntil: null,
    blackoutDates: [],
    location: "",
    offer: null,
  };
}
