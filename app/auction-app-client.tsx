"use client";

import dynamic from "next/dynamic";
import { WorkspaceLoading } from "@/components/workspace-loading";

const AuctionApp = dynamic(() => import("@/app/auction-app"), {
  ssr: false,
  loading: () => <WorkspaceLoading/>,
});

export default AuctionApp;
