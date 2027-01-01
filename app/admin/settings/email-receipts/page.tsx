import { requireAppUser } from "@/lib/auth";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";
import EmailReceiptsClient from "./email-receipts-client";
export const dynamic="force-dynamic";
export const metadata={title:"Email & Receipts | Gather"};
export default async function Page({searchParams}:{searchParams:Promise<{auction?:string;organization?:string;email?:string;verified?:string}>}){
 const params=await searchParams;
 const query=new URLSearchParams(Object.entries(params).filter((entry):entry is [string,string]=>typeof entry[1]==="string"));
 await requireAppUser("/admin/settings/email-receipts"+"?"+query);
 const context=await organizerContext(params);
 return <OrganizerRouteShell context={context} activeItem="Email & receipts"><EmailReceiptsClient organizationId={context?.organizationId || params.organization || ""} verified={params.verified === "1"}/></OrganizerRouteShell>;
}
