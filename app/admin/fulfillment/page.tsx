import { requireAppUser } from '@/lib/auth';
import FulfillmentClient from './fulfillment-client';
export const dynamic='force-dynamic';
export const metadata={title:'Winner Pickup & Fulfillment | Gather'};
export default async function Page({searchParams}:{searchParams:Promise<{auction?:string}>}){const {auction=''}=await searchParams;await requireAppUser(`/admin/fulfillment?auction=${encodeURIComponent(auction)}`);return <FulfillmentClient auctionId={auction}/>;}
