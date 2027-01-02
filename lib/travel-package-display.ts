import type { TravelPackageDetails } from "@/components/travel-package-layout";

export type CataloguePackage = TravelPackageDetails & {
  id: string; category: string; cardDescription: string;
  fairMarketValueCents: number; suggestedStartingBidCents: number;
  minimumStartingBidCents: number; buyNowPriceCents: number;
  packagesAvailable: number; demo: boolean;
};

/** An explicit allowlist: never serialize wholesale, markup, costs or internal notes. */
export function cataloguePackage(row: Record<string, unknown>): CataloguePackage {
  const text = (value: unknown) => typeof value === "string" ? value : "";
  const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : 0;
  const terms = row.terms && typeof row.terms === "object" ? row.terms as Record<string, unknown> : {};
  return {
    id: text(row.id), title: text(row.title), category: text(row.category),
    destination: text(row.destination), region: text(row.region),
    description: text(row.full_description) || text(row.summary),
    cardDescription: text(row.card_description) || text(row.summary),
    image: text(row.hero_image_url) || text(row.image_url),
    galleryUrls: Array.isArray(row.gallery_urls) ? row.gallery_urls.filter((x): x is string => typeof x === "string") : [],
    included: text(row.included), notIncluded: text(row.not_included),
    stayLength: text(row.stay_length), occupancy: text(row.occupancy), roomType: text(row.room_type),
    namedHotels: text(terms.namedHotels), blackoutDates: text(terms.blackoutDates),
    restrictions: text(terms.restrictions), bookingTerms: text(terms.bookingTerms),
    expirationTerms: text(terms.validity), expirationDate: text(row.expiration_date),
    bookingLeadTimeDays: number(row.booking_lead_time_days) || null,
    cancellationTerms: text(row.cancellation_terms), refundTerms: text(row.refund_terms),
    redemptionInstructions: text(row.redemption_instructions),
    fairMarketValueCents: number(row.fair_market_value_cents),
    suggestedStartingBidCents: number(row.suggested_starting_bid_cents),
    minimumStartingBidCents: number(row.minimum_sale_floor_cents),
    buyNowPriceCents: number(row.buy_now_price_cents),
    packagesAvailable: number(row.packages_available), demo: terms.demo === true && row.status === "draft",
  };
}
