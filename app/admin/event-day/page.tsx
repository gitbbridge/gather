import { requireAppUser } from "@/lib/auth";
import EventDayClient from "./event-day-client";
export const dynamic = "force-dynamic";
export const metadata = { title: "Event Day | Gather" };
export default async function EventDayPage({
  searchParams,
}: {
  searchParams: Promise<{ auction?: string }>;
}) {
  const { auction = "" } = await searchParams;
  await requireAppUser(
    `/admin/event-day?auction=${encodeURIComponent(auction)}`,
  );
  return <EventDayClient auctionId={auction} />;
}
