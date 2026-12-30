"use client";
import { useEffect,useState } from 'react';
import type { FulfillmentData } from '@/lib/fulfillment-desk';
import { ContextHelp } from '@/components/contextual-help';
export default function FulfillmentProgress({auctionId}:{auctionId:string}){
 const [counts,setCounts]=useState<FulfillmentData['counts']|null>(null),[error,setError]=useState('');
 useEffect(()=>{const controller=new AbortController();void fetch(`/api/fulfillment-desk?auction=${encodeURIComponent(auctionId)}`,{cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('Fulfillment progress is unavailable.');return await response.json() as FulfillmentData;}).then(body=>{if(!controller.signal.aborted)setCounts(body.counts);}).catch(()=>{if(!controller.signal.aborted)setError('Fulfillment progress is unavailable.');});return()=>controller.abort();},[auctionId]);
 return <section className="rounded-xl border bg-white p-5"><h2 className="flex items-center gap-1 font-semibold">Winner fulfillment<ContextHelp topicId="fulfillment" /></h2>{counts?<p className="mt-2">{counts.completed} of {counts.total} invoiced items completed · {counts.awaiting} awaiting fulfillment · {counts.paymentReview} need payment review</p>:<p className="mt-2 text-muted-foreground">{error||'Loading fulfillment progress…'}</p>}<a className="mt-3 inline-block font-semibold text-[#175b47] underline" href={`/admin/fulfillment?auction=${encodeURIComponent(auctionId)}`}>Open pickup and fulfillment desk</a></section>;
}
