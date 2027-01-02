import { requireAppUser } from "@/lib/auth";
import { platformSecurityAccess } from "@/lib/security/privileged-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cataloguePackage } from "@/lib/travel-package-display";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";
import TravelCatalogue from "./catalogue-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Give Holidays collection | Gather" };

export default async function GiveHolidaysCollection({ searchParams }: { searchParams: Promise<{auction?: string; organization?: string}> }) {
  await requireAppUser("/give-holidays");
  const params = await searchParams;
  const [access, context] = await Promise.all([platformSecurityAccess(), organizerContext(params)]);
  const client = createSupabaseAdminClient();
  const { data: active, error } = await client.from("give_holidays_catalog").select("*").order("destination");
  if (error) throw new Error("Unable to load the Give Holidays collection.");
  let drafts: Record<string, unknown>[] = [];
  if (access.allowed) {
    // Select display columns only. Confidential economics stay in the admin editor.
    const result = await client.from("travel_packages").select("id,status,title,destination,region,category,summary,card_description,full_description,hero_image_url,gallery_urls,included,not_included,stay_length,occupancy,room_type,terms,expiration_date,booking_lead_time_days,cancellation_terms,refund_terms,redemption_instructions,fair_market_value_cents,suggested_starting_bid_cents,buy_now_price_cents")
      .eq("status", "draft").eq("is_active", false).contains("terms", {demo: true}).order("destination");
    if (result.error) throw new Error("Unable to load demo drafts.");
    drafts = result.data || [];
  }
  return <OrganizerRouteShell context={context} activeItem="Give Holidays Experiences" optional><TravelCatalogue auctionId={context?.auctionId} packages={[...(active || []), ...drafts].map(cataloguePackage)} canReviewDrafts={access.allowed}/></OrganizerRouteShell>;
}
