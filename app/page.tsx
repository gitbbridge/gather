import AuctionApp from './auction-app-client';
import { LandingPage } from './landing-page';

export default async function Home({ searchParams }: { searchParams: Promise<{ auction?: string; view?: string }> }) {
  const { auction, view } = await searchParams;
  const initialView = view && ["Overview", "Manage items", "Nonprofit page", "Settings"].includes(view) ? view : "Explore auction";
  return auction ? <AuctionApp auctionId={auction} initialView={initialView} /> : <LandingPage />;
}
