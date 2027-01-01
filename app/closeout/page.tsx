import { requireAppUser } from '@/lib/auth';
import CloseoutClient from './closeout-client';
import { organizerContext } from '@/lib/organizer-context';
import { OrganizerRouteShell } from '@/components/organizer-route-shell';
export const dynamic='force-dynamic';
export const metadata={title:'Closeout | Gather',description:'Review, reconcile, follow up, and export your auction closeout.'};
export default async function CloseoutPage({searchParams}:{searchParams:Promise<{auction?:string;organization?:string}>}){const params=await searchParams;await requireAppUser(`/closeout?auction=${encodeURIComponent(params.auction||'')}`);const context=await organizerContext(params);return <OrganizerRouteShell context={context} activeItem="Close out event"><CloseoutClient initialAuctionId={context?.auctionId||params.auction||''}/></OrganizerRouteShell>;}
