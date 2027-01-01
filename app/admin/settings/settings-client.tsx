"use client";
import { useRouter } from "next/navigation";
import { NonprofitSettings } from "@/app/nonprofit-settings";
import type { NonprofitPublic } from "@/lib/nonprofits";
export default function OrganizationSettingsClient({nonprofit,auctionId,owner}:{nonprofit:NonprofitPublic|null;auctionId?:string;owner:boolean}) {
  const router=useRouter();
  return <div className="w-full">{!owner&&<p className="mb-5 rounded-lg border bg-amber-50 p-4">Only this nonprofit’s owner can save changes to its profile.</p>}<NonprofitSettings nonprofit={nonprofit} auctionId={auctionId} owner={owner} onSaved={()=>router.refresh()}/></div>;
}
