import { requireAppUser } from "@/lib/auth";
import { organizerContext } from "@/lib/organizer-context";
import { publicNonprofit } from "@/lib/nonprofits";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";
import OrganizationSettingsClient from "./settings-client";
export const dynamic="force-dynamic";
export const metadata={title:"Nonprofit Settings | Gather"};
export default async function Page({searchParams}:{searchParams:Promise<{auction?:string;organization?:string}>}) {
  const params=await searchParams;
  await requireAppUser(`/admin/settings?${new URLSearchParams(Object.entries(params).filter((entry):entry is [string,string]=>typeof entry[1]==="string"))}`);
  const context=await organizerContext(params);
  return <OrganizerRouteShell context={context} activeItem="Settings"><OrganizationSettingsClient nonprofit={context?.nonprofit?publicNonprofit(context.nonprofit):null} auctionId={context?.auctionId} owner={!!context?.canEditOrganization}/></OrganizerRouteShell>;
}
