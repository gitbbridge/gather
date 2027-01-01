import { requireAppUser } from "@/lib/auth";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";
import DirectOffersClient from "./direct-offers-client";
export const dynamic="force-dynamic";
export const metadata={title:"Direct Fundraising Offers | Gather"};
export default async function Page({searchParams}:{searchParams:Promise<{auction?:string;organization?:string;email?:string;verified?:string}>}){
 const params=await searchParams;
 const query=new URLSearchParams(Object.entries(params).filter((entry):entry is [string,string]=>typeof entry[1]==="string"));
 await requireAppUser("/admin/direct-offers"+"?"+query);
 const context=await organizerContext(params);
 return <OrganizerRouteShell context={context} activeItem="Direct offers"><DirectOffersClient organizationId={context?.organizationId || params.organization || ""}/></OrganizerRouteShell>;
}
