"use client";
import { useContext, type ReactNode } from "react";
import { OrganizerShell } from "@/components/organizer-shell";
import { OrganizerLayoutContext } from "@/components/organizer-module";
import { SidebarInset } from "@/components/ui/sidebar";

export function OrganizerAuctionFrame({enabled,children,auctionId,auctionName,organizationId,organizationName,nonprofitSlug,activeItem}:{enabled:boolean;children:ReactNode;auctionId:string;auctionName:string;organizationId:string;organizationName:string;nonprofitSlug?:string;activeItem:string}) {
  return enabled?<OrganizerShell auctionId={auctionId} auctionName={auctionName} organizationId={organizationId} organizationName={organizationName} nonprofitSlug={nonprofitSlug} activeItem={activeItem}>{children}</OrganizerShell>:<>{children}</>;
}
export function OrganizerAuctionInset({children}:{children:ReactNode}){
  return useContext(OrganizerLayoutContext)?<div className="w-full min-w-0">{children}</div>:<SidebarInset className="min-w-0 bg-[#f8faf9]">{children}</SidebarInset>;
}
