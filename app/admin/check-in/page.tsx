import { requireAppUser } from "@/lib/auth";
import CheckInClient from "./check-in-client";
export const dynamic = "force-dynamic";
export const metadata = { title: "Guest Check-in | Gather" };
export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ auction?: string }> }) {
  const { auction = "" } = await searchParams;
  await requireAppUser(`/admin/check-in?auction=${encodeURIComponent(auction)}`);
  return <CheckInClient auctionId={auction} />;
}
