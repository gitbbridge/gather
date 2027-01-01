import type { ReactNode } from "react";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerShell } from "@/components/organizer-shell";

/** Resolve the shell before client modules start fetching their data. */
export async function OrganizerPageFrame({params,activeItem,workspace,children}:{params:{auction?:string;organization?:string;nonprofit?:string};activeItem:string;workspace?:"organizer"|"emailMarketing";children:ReactNode}) {
  const context=await organizerContext({auction:params.auction,organization:params.organization||params.nonprofit});
  return <OrganizerShell auctionId={context?.auctionId||""} auctionName={context?.auctionName||"Your events"} organizationId={context?.organizationId||""} organizationName={context?.organizationName||"Your nonprofit"} nonprofitSlug={context?.nonprofitSlug} activeItem={activeItem} workspace={workspace}>{children}</OrganizerShell>;
}
