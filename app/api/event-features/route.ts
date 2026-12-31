import { z } from "zod";
import { getAppUser } from "@/lib/auth";
import { managedAuction } from "@/lib/organizer-access";
import { database } from "@/lib/nonprofits";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimitResponse, trustedMutationOrigin } from "@/lib/security/rate-limit";
import { featureCommand, featureConfiguration, updateWorkspacePreference, type FeatureEvent, type FeatureUsage } from "@/lib/event-features";
export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, {status, headers:{"Cache-Control":"private, no-store",Vary:"Cookie"}});
async function usage(auctionId: string, organizationId: string | null): Promise<FeatureUsage | null> {
  if (!organizationId) return null;
  try {
    const client = createSupabaseAdminClient();
    const [auction,tickets,admissions,sponsors,invoices,links,tasks] = await Promise.all([
      client.from("auctions").select("ticketing_enabled").eq("id",auctionId).eq("organization_id",organizationId).maybeSingle(),
      client.from("ticket_types").select("id",{count:"exact",head:true}).eq("auction_id",auctionId).eq("organization_id",organizationId),
      client.from("event_tickets").select("id",{count:"exact",head:true}).eq("auction_id",auctionId).eq("organization_id",organizationId),
      client.from("event_sponsors").select("id",{count:"exact",head:true}).eq("auction_id",auctionId).eq("organization_id",organizationId),
      client.from("winner_invoices").select("id",{count:"exact",head:true}).eq("auction_id",auctionId),
      database().prepare("SELECT count(*) AS count FROM supplier_auction_links WHERE auction_id=?").bind(auctionId).first<{count:number}>(),
      database().prepare("SELECT count(*) AS count FROM event_tasks WHERE auction_id=? AND archived_at IS NULL").bind(auctionId).first<{count:number}>(),
    ]);
    if (auction.error || !auction.data || [tickets,admissions,sponsors,invoices].some(r=>r.error || r.count === null) || !links || !tasks) return null;
    return {ticketingEnabled:!!auction.data.ticketing_enabled,tickets:tickets.count!,admissions:admissions.count!,sponsors:sponsors.count!,invoices:invoices.count!,supplierLinks:links.count,tasks:tasks.count};
  } catch { return null; }
}
async function owned(id: string) { return await managedAuction(id); }
export async function GET(request: Request) {
  try {
    if (!await getAppUser()) return json({error:"Sign in to choose event features."},401);
    const id = z.string().uuid().parse(new URL(request.url).searchParams.get("auction"));
    const access = await owned(id); if (!access) return json({error:"Event access denied."},403);
    return json(featureConfiguration(id,access.auction,await usage(id,access.row.nonprofit_id)));
  } catch(e) { return json({error:e instanceof z.ZodError?"Choose a valid event.":"Unable to load event features. All tools remain available."},e instanceof z.ZodError?400:503); }
}
export async function POST(request: Request) {
  try {
    if (!trustedMutationOrigin(request)) return json({error:"Invalid request origin."},403);
    if (!await getAppUser()) return json({error:"Sign in to choose event features."},401);
    const raw = await request.text(); if (new TextEncoder().encode(raw).length>1500) return json({error:"Request too large."},413);
    const input = featureCommand.parse(JSON.parse(raw));
    const access = await owned(input.auctionId); if (!access) return json({error:"Event access denied."},403);
    const limited = await rateLimitResponse(request,{bucket:"event-feature-settings",identity:access.user.userId,limit:40,windowSeconds:60});if(limited)return limited;
    const currentUsage = await usage(input.auctionId,access.row.nonprofit_id);
    for (let attempt=0;attempt<3;attempt++) {
      const row = await database().prepare("SELECT state,version,owner FROM auctions WHERE id=?").bind(input.auctionId).first<{state:string;version:number;owner:string}>();
      if (!row) return json({error:"Event not found."},404);
      if (row.owner !== access.row.owner) return json({error:"Event ownership changed. Reopen the workspace before continuing."},403);
      const event = JSON.parse(row.state) as FeatureEvent;
      const config = featureConfiguration(input.auctionId,event,currentUsage);
      if(config.revision!==input.revision)return json({error:"Your workspace choices changed elsewhere. Refresh and try again."},409);
      if(!input.enabled&&config.inUse[input.feature])return json({error:config.inUse[input.feature]+" Keep this tool available while it is in use."},409);
      const next=updateWorkspacePreference(event,config.selected,input.feature,input.enabled);
      const result=await database().prepare("UPDATE auctions SET state=?,version=version+1 WHERE id=? AND version=? AND owner=?").bind(JSON.stringify(next),input.auctionId,row.version,row.owner).run();
      if(result.meta.changes)return json(featureConfiguration(input.auctionId,next,currentUsage));
    }
    return json({error:"The event changed while saving. Refresh and try again."},409);
  } catch(e) {return json({error:e instanceof z.ZodError||e instanceof SyntaxError?"Review the event feature choice.":"Unable to save workspace choices."},e instanceof z.ZodError||e instanceof SyntaxError?400:503);}
}
