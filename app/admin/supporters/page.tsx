import { requireAppUser } from "@/lib/auth";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";
import SupportersClient from "./supporters-client";
export const dynamic="force-dynamic";
export const metadata={title:"Supporters | Gather"};
export default async function Page({searchParams}:{searchParams:Promise<{auction?:string;organization?:string;email?:string;verified?:string}>}){
 const params=await searchParams;
 const query=new URLSearchParams(Object.entries(params).filter((entry):entry is [string,string]=>typeof entry[1]==="string"));
 await requireAppUser("/admin/supporters"+"?"+query);
 const context=await organizerContext(params);
 return <OrganizerRouteShell context={context} activeItem="Donor CRM"><SupportersClient organizationId={context?.organizationId || params.organization || ""} initialSearch={params.email || ""}/></OrganizerRouteShell>;
}
