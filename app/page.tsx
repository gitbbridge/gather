import AuctionApp from './auction-app-client';
import { LandingPage } from './landing-page';
import { organizerContext } from '@/lib/organizer-context';
import { OrganizerRouteShell } from '@/components/organizer-route-shell';

export default async function Home({ searchParams }: { searchParams: Promise<{ auction?: string; view?: string }> }) {
  const { auction, view } = await searchParams;
  const initialView = view && ["Overview", "Manage items", "Nonprofit page", "Settings"].includes(view) ? view : "Explore auction";
  if (!auction) return <LandingPage />;
  const context = initialView !== "Explore auction" ? await organizerContext({auction}) : null;
  return <OrganizerRouteShell context={context} activeItem={initialView === "Manage items" ? "Items" : initialView === "Settings" ? "Event details" : initialView === "Nonprofit page" ? "Settings" : "Overview"} optional><AuctionApp auctionId={auction} initialView={initialView}/></OrganizerRouteShell>;
}
