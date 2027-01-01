import { requireAppUser } from '@/lib/auth';
import HomepageBuilder from './homepage-builder';
import { organizerContext } from '@/lib/organizer-context';
import { OrganizerRouteShell } from '@/components/organizer-route-shell';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Auction Page Builder | Gather', description: 'Create and publish your nonprofit auction page.' };
export default async function HomepageBuilderPage({searchParams}:{searchParams:Promise<{nonprofit?:string;auction?:string}>}) {const params=await searchParams;await requireAppUser(`/homepage?nonprofit=${encodeURIComponent(params.nonprofit||'')}`);const context=await organizerContext({auction:params.auction,organization:params.nonprofit});return <OrganizerRouteShell context={context} activeItem="Auction page"><HomepageBuilder initialNonprofitId={context?.organizationId||params.nonprofit||''}/></OrganizerRouteShell>; }
