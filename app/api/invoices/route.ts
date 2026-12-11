import { getAppUser } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET() {
  try {
    const user = await getAppUser();
    if (!user) return json({ error: 'Sign in to view your wins.' }, 401);
    const { data, error } = await createSupabaseAdminClient().from('winner_invoices').select(`
      id,status,last_payment_status,last_payment_error,stripe_checkout_session_id,currency,hammer_subtotal_cents,optional_gather_support_cents,total_due_cents,due_at,paid_at,created_at,
      auctions(name,organization_id),
      winner_invoice_items(id,hammer_price_cents,bidder_fee_cents,
        auction_items(title,source,travel_package_snapshot),
        fulfillments(id,status,traveler_claims(id,submitted_at))
      )
    `).eq('payer_id', user.userId).order('created_at', { ascending: false });
    if (error) throw error;
    const invoices = (data || []).map(invoice => {
      const auction = Array.isArray(invoice.auctions) ? invoice.auctions[0] : invoice.auctions;
      return {
        id: invoice.id,
        status: invoice.status,
        lastPaymentStatus: invoice.last_payment_status,
        lastPaymentError: invoice.last_payment_error,
        checkoutSessionId: invoice.stripe_checkout_session_id,
        currency: invoice.currency,
        auctionName: auction?.name || 'Auction',
        hammerSubtotalCents: invoice.hammer_subtotal_cents,
        gatherSupportCents: invoice.optional_gather_support_cents || 0,
        totalDueCents: invoice.total_due_cents,
        dueAt: invoice.due_at,
        paidAt: invoice.paid_at,
        items: (invoice.winner_invoice_items || []).map(line => {
          const item = Array.isArray(line.auction_items) ? line.auction_items[0] : line.auction_items;
          const fulfillment = Array.isArray(line.fulfillments) ? line.fulfillments[0] : line.fulfillments;
          const claim = Array.isArray(fulfillment?.traveler_claims) ? fulfillment.traveler_claims[0] : fulfillment?.traveler_claims;
          return { id: line.id, title: item?.title || 'Auction item', source: item?.source || 'custom', hammerPriceCents: line.hammer_price_cents, bidderFeeCents: line.bidder_fee_cents, travelTerms:item?.travel_package_snapshot||null, fulfillment:fulfillment?{id:fulfillment.id,status:fulfillment.status,claimSubmittedAt:claim?.submitted_at||null}:null };
        }),
      };
    });
    return json({ invoices });
  } catch (error) {
    console.error('Unable to load winner invoices:', error);
    return json({ error: 'Unable to load your winning invoices.' }, 500);
  }
}
