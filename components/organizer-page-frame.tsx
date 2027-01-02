import { cloneElement, type ReactElement } from "react";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerShell } from "@/components/organizer-shell";

/** Resolve the shell before client modules start fetching their data. */
export async function OrganizerPageFrame({params,activeItem,workspace,children}:{params:{auction?:string;organization?:string;nonprofit?:string};activeItem:string;workspace?:"organizer"|"emailMarketing";children:ReactElement}) {
  const context=await organizerContext({auction:params.auction,organization:params.organization||params.nonprofit});
  const auctionId=context?.auctionId||params.auction||"";
  const organizationId=context?.organizationId||params.organization||params.nonprofit||"";
  const module=cloneElement(children as ReactElement<Record<string,unknown>>,{auctionId,organizationId,initialAuctionId:auctionId});
  return <OrganizerShell auctionId={context?.auctionId||""} auctionName={context?.auctionName||"Your events"} organizationId={context?.organizationId||""} organizationName={context?.organizationName||"Your nonprofit"} nonprofitSlug={context?.nonprofitSlug} activeItem={activeItem} workspace={workspace}>{module}</OrganizerShell>;
}
