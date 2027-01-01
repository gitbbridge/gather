import { requireAppUser } from '@/lib/auth';
import SupporterProfileClient from './supporter-profile-client';
import { organizerContext } from '@/lib/organizer-context';
import { OrganizerRouteShell } from '@/components/organizer-route-shell';

export const dynamic = 'force-dynamic';
export default async function SupporterProfilePage({ params, searchParams }: { params: Promise<{ supporterId: string }>; searchParams: Promise<{ organization?: string }> }) {
  const { supporterId } = await params;
  const { organization = '' } = await searchParams;
  await requireAppUser(`/admin/supporters/${encodeURIComponent(supporterId)}?organization=${encodeURIComponent(organization)}`);
  const context=await organizerContext({organization});
  return <OrganizerRouteShell context={context} activeItem="Donor CRM"><SupporterProfileClient supporterId={supporterId} organizationId={context?.organizationId||organization} /></OrganizerRouteShell>;
}
