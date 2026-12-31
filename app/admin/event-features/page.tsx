import { requireAppUser } from "@/lib/auth";
import { managedAuction } from "@/lib/organizer-access";
import { OrganizerShell } from "@/components/organizer-shell";
import { EventFeatureExplorer } from "@/components/event-feature-workspace";
export const dynamic="force-dynamic";
export const metadata={title:"Explore Event Features | Gather"};
export default async function Page({searchParams}:{searchParams:Promise<{auction?:string}>}){
  const {auction=""}=await searchParams;
  await requireAppUser(`/admin/event-features?auction=${encodeURIComponent(auction)}`);
  const access=auction?await managedAuction(auction):null;
  if(!access)return <main className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-semibold">Choose an event you manage</h1><p className="mt-3">Open your organizer dashboard and select the auction whose workspace you want to arrange.</p><a href="/admin" className="mt-5 inline-flex min-h-12 items-center rounded-lg border px-4 font-semibold">Open my events</a></main>;
  return <OrganizerShell auctionId={auction} auctionName={access.auction.name} organizationId={access.nonprofit?.id||""} organizationName={access.nonprofit?.name||access.auction.organization} nonprofitSlug={access.nonprofit?.slug} activeItem="Explore event features"><EventFeatureExplorer auctionId={auction} organizationId={access.nonprofit?.id||""}/></OrganizerShell>;
}
