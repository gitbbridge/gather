import { requireAppUser } from "@/lib/auth";
import SecurityClient from "./security-client";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/config";
import { organizerContext } from "@/lib/organizer-context";
import { OrganizerRouteShell } from "@/components/organizer-route-shell";

export const dynamic = "force-dynamic";
export const metadata = { title: "Security Center | Gather" };

export default async function SecurityPage({searchParams}:{searchParams:Promise<{auction?:string;organization?:string}>}) {
  await requireAppUser("/admin/security");
  const context=await organizerContext(await searchParams);
  return <OrganizerRouteShell context={context} activeItem="Security" optional><SecurityClient supabaseConfig={{ url: supabaseUrl, publishableKey: supabasePublishableKey }} /></OrganizerRouteShell>;
}

