import { OrganizerPageFrame } from "@/components/organizer-page-frame";
import { requireAppUser } from "@/lib/auth";
import CheckInClient from "./check-in-client";
export const dynamic = "force-dynamic";
export const metadata = { title: "Guest Check-in | Gather" };
export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ auction?: string }> }) {
  const { auction = "" } = await searchParams;
  await requireAppUser(`/admin/check-in?auction=${encodeURIComponent(auction)}`);
  return <OrganizerPageFrame params={{auction}} activeItem="Guest check-in"><CheckInClient auctionId={auction}/></OrganizerPageFrame>;
}
