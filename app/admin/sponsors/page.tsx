import { requireAppUser } from "@/lib/auth";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";
import SponsorsClient from "./sponsors-client";
export const dynamic="force-dynamic";
export const metadata={title:"Event Sponsors | Gather"};
export default async function Page({searchParams}:{searchParams:Promise<{auction?:string;organization?:string;email?:string;verified?:string}>}){
 const params=await searchParams;
 const query=new URLSearchParams(Object.entries(params).filter((entry):entry is [string,string]=>typeof entry[1]==="string"));
 await requireAppUser("/admin/sponsors"+"?"+query);
 const context=await organizerContext(params);
 return <OrganizerRouteShell context={context} activeItem="Sponsors"><SponsorsClient organizationId={context?.organizationId || params.organization || ""} auctionId={context?.auctionId || params.auction || ""}/></OrganizerRouteShell>;
}
