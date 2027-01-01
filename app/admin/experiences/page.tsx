import {requireAppUser} from '@/lib/auth';
import ExperiencesClient from './experiences-client';
import {organizerContext} from '@/lib/organizer-context';
import {OrganizerRouteShell} from '@/components/organizer-route-shell';

export const dynamic='force-dynamic';
export const metadata={title:'Give Holidays Experiences | Gather'};
export default async function ExperiencesPage({searchParams}:{searchParams:Promise<{auction?:string;organization?:string}>}){
 const params=await searchParams;
 await requireAppUser(`/admin/experiences?auction=${encodeURIComponent(params.auction||'')}`);
 const context=await organizerContext(params);
 return <OrganizerRouteShell context={context} activeItem="Items"><ExperiencesClient initialAuctionId={context?.auctionId}/></OrganizerRouteShell>;
}
