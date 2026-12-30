import { z } from 'zod';
import { getAppUser } from '@/lib/auth';
import { managedAuction } from '@/lib/organizer-access';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { rateLimitResponse,trustedMutationOrigin } from '@/lib/security/rate-limit';
import { fulfillmentCommand,fulfillmentErrors } from '@/lib/fulfillment-desk';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
const unavailable=()=>json({error:'The fulfillment desk is unavailable. Confirm its database migration is applied, then refresh.'},503);
async function access(id:string){const result=await managedAuction(id);return result?.nonprofit&&z.string().uuid().safeParse(result.nonprofit.id).success?result:null;}
export async function GET(request:Request){try{
 if(!await getAppUser())return json({error:'Sign in to continue.'},401);
 const p=z.object({auction:z.string().uuid(),search:z.string().trim().max(120).default(''),page:z.coerce.number().int().min(1).max(100000).default(1)}).parse(Object.fromEntries(new URL(request.url).searchParams));
 const a=await access(p.auction);if(!a)return json({error:'Event access denied.'},403);
 const limited=await rateLimitResponse(request,{bucket:'fulfillment-read',identity:a.user.userId,limit:120,windowSeconds:60});if(limited)return limited;
 const {data,error}=await createSupabaseAdminClient().rpc('gather_fulfillment_roster',{p_organization:a.nonprofit!.id,p_auction:p.auction,p_search:p.search,p_page:p.page});
 if(error||!data)return unavailable();
 return json({...data,event:{name:a.auction.name,organizationId:a.nonprofit!.id,organizationName:a.nonprofit!.name,slug:a.nonprofit!.slug}});
 }catch(e){return e instanceof z.ZodError?json({error:'Choose an event and review the search.'},400):unavailable();}}
export async function POST(request:Request){try{
 if(!trustedMutationOrigin(request))return json({error:'Invalid request origin.'},403);
 if(!await getAppUser())return json({error:'Sign in to continue.'},401);
 const raw=await request.text();if(new TextEncoder().encode(raw).length>4000)return json({error:'Request too large.'},413);
 const p=fulfillmentCommand.parse(JSON.parse(raw));const a=await access(p.auctionId);if(!a)return json({error:'Event access denied.'},403);
 if(!z.string().uuid().safeParse(a.user.userId).success)return json({error:'A linked Gather account is required.'},403);
 const limited=await rateLimitResponse(request,{bucket:'fulfillment-write',identity:a.user.userId,limit:90,windowSeconds:60});if(limited)return limited;
 const {data,error}=await createSupabaseAdminClient().rpc('gather_fulfillment_command',{p_organization:a.nonprofit!.id,p_auction:p.auctionId,p_id:p.id,p_actor:a.user.userId,p_action:p.action,p_revision:p.revision,p_request:p.requestKey,p_note:p.note,p_tracking:p.tracking});
 if(error||!data)return unavailable();
 if(data.outcome!=='saved')return json({error:fulfillmentErrors[data.outcome]||'Unable to update this fulfillment.'},data.outcome==='not_found'?404:409);
 return json({ok:true,...data});
 }catch(e){return e instanceof z.ZodError||e instanceof SyntaxError?json({error:'Review the action, note and delivery reference.'},400):unavailable();}}
