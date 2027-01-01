import { OrganizerPageFrame } from "@/components/organizer-page-frame";
import { requireAppUser } from "@/lib/auth";
import AuctionsClient from "./auctions-client";

export const dynamic = "force-dynamic";

export default async function PastAuctionsPage({searchParams}:{searchParams:Promise<{auction?:string;organization?:string}>}) {
  await requireAppUser("/admin/auctions");
  return <OrganizerPageFrame params={await searchParams} activeItem="Past auctions"><AuctionsClient/></OrganizerPageFrame>;
}
