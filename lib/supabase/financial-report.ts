import { z } from "zod";
import { database } from "@/lib/nonprofits";
import { createSupabaseAdminClient } from "./admin";
import {
  financialTotals,
  sumCents,
  type FinanceChannel,
  type FinanceInput,
  type FinanceRecord,
  type FinancialReport,
} from "@/lib/financial-report";

type Client = ReturnType<typeof createSupabaseAdminClient>;
type Context = {
  scope: "event" | "organization";
  event: FinancialReport["event"];
  eventState: { donations?: { amount: number }[] };
};
const cents = z.preprocess(
  (value) =>
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value,
  z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
);
const refund = z.object({
  id: z.string().min(1),
  amount_cents: cents,
  status: z.string(),
});
const record = z.object({
  id: z.string().min(1),
  status: z.string(),
  currency: z.string(),
  processing_fee_cents: cents,
  stripe_payment_intent_id: z.string().nullable(),
  receipt_number: z.string().nullable(),
  paid_at: z.string().nullable(),
  created_at: z.string(),
  last_payment_status: z.string().nullable().optional(),
  total_due_cents: cents.optional(),
  total_cents: cents.optional(),
  gross_cents: cents.optional(),
  payment_refunds: z.array(refund).optional(),
  ticket_refunds: z.array(refund).optional(),
  direct_offer_refunds: z.array(refund).optional(),
});
const select = {
  auction:
    "id,status,last_payment_status,currency,total_due_cents,processing_fee_cents,stripe_payment_intent_id,receipt_number,paid_at,created_at,auctions!inner(organization_id)",
  tickets:
    "id,status,currency,total_cents,processing_fee_cents,stripe_payment_intent_id,receipt_number,paid_at,created_at",
  direct_offers:
    "id,status,currency,gross_cents,processing_fee_cents,stripe_payment_intent_id,receipt_number,paid_at,created_at",
} as const;

const refundSelect = {
  auction:
    "id,invoice_id,amount_cents,status,winner_invoices!inner(auction_id,auctions!inner(organization_id))",
  tickets:
    "id,order_id,amount_cents,status,ticket_orders!inner(auction_id,organization_id)",
  direct_offers:
    "id,order_id,amount_cents,status,direct_offer_orders!inner(organization_id)",
} as const;

async function pages<T>(
  read: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown; count?: number | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  const ids = new Set<string>();
  let expected: number | null = null;
  while (rows.length <= 10000) {
    const result = await read(rows.length, rows.length + 499);
    if (
      result.error ||
      !result.data ||
      !Number.isSafeInteger(result.count) ||
      result.count! < 0
    )
      throw Error("Payment source unavailable.");
    const count = result.count!;
    if (count > 10000) throw Error("Report exceeds the record limit.");
    if (expected !== null && count !== expected)
      throw Error(
        "Source changed during reporting. Refresh before reconciling.",
      );
    expected = count;
    for (const row of result.data) {
      const id = (row as { id?: unknown }).id;
      if (typeof id !== "string" || ids.has(id))
        throw Error("Source paging could not be verified.");
      ids.add(id);
    }
    if (rows.length + result.data.length > count)
      throw Error("Source count does not match its records.");
    rows.push(...result.data);
    if (rows.length === count) return rows;
    if (!result.data.length) throw Error("Source returned an incomplete page.");
  }
  throw Error("Report exceeds the record limit.");
}

async function paymentSource(
  client: Client,
  context: Context,
  channel: FinanceChannel,
): Promise<FinanceInput> {
  if (channel === "direct_offers" && context.scope === "event")
    return { channel, status: "not_applicable", records: [] };
  try {
    const table =
      channel === "auction"
        ? "winner_invoices"
        : channel === "tickets"
          ? "ticket_orders"
          : "direct_offer_orders";
    const rowsPromise = pages<unknown>((from, to) => {
      let query = client
        .from(table)
        .select(select[channel], { count: "exact" })
        .eq(
          channel === "auction"
            ? "auctions.organization_id"
            : "organization_id",
          context.event.organizationId,
        );
      if (context.scope === "event")
        query = query.eq("auction_id", context.event.id);
      return query.order("id", { ascending: true }).range(from, to);
    });
    const refundsPromise = pages<unknown>((from, to) => {
      const table =
        channel === "auction"
          ? "payment_refunds"
          : channel === "tickets"
            ? "ticket_refunds"
            : "direct_offer_refunds";
      const parent =
        channel === "auction"
          ? "winner_invoices"
          : channel === "tickets"
            ? "ticket_orders"
            : "direct_offer_orders";
      let query = client
        .from(table)
        .select(refundSelect[channel], { count: "exact" })
        .eq(
          channel === "auction"
            ? "winner_invoices.auctions.organization_id"
            : `${parent}.organization_id`,
          context.event.organizationId,
        );
      if (context.scope === "event")
        query = query.eq(`${parent}.auction_id`, context.event.id);
      return query.order("id", { ascending: true }).range(from, to);
    });
    const [rawRows, refundRows] = await Promise.all([
      rowsPromise,
      refundsPromise,
    ]);
    const rows = rawRows.map((raw) => record.parse(raw));
    const ids = new Set(rows.map((row) => row.id));
    const refundGroups = new Map<string, z.infer<typeof refund>[]>();
    const refundRecord = refund.extend({
      invoice_id: z.string().optional(),
      order_id: z.string().optional(),
    });
    for (const raw of refundRows) {
      const parsed = refundRecord.parse(raw);
      const parentId =
        channel === "auction" ? parsed.invoice_id : parsed.order_id;
      if (!parentId || !ids.has(parentId))
        throw Error("Refund parent coverage could not be established.");
      const existing = refundGroups.get(parentId) || [];
      existing.push(parsed);
      refundGroups.set(parentId, existing);
    }
    const records: FinanceRecord[] = rows.map((row) => {
      const refunds = refundGroups.get(row.id) || [];
      const amount =
        channel === "auction"
          ? row.total_due_cents
          : channel === "tickets"
            ? row.total_cents
            : row.gross_cents;
      if (amount === undefined) throw Error("Missing payment amount.");
      return {
        id: row.id,
        status: row.status,
        lastPaymentStatus: row.last_payment_status,
        currency: row.currency,
        amountCents: amount,
        processingFeeCents: row.processing_fee_cents,
        paymentReference: row.stripe_payment_intent_id,
        receipt: row.receipt_number,
        paidAt: row.paid_at,
        createdAt: row.created_at,
        refunds: refunds.map((item) => ({
          id: item.id,
          amountCents: item.amount_cents,
          status: item.status,
        })),
      };
    });
    return { channel, status: "available", records };
  } catch {
    return { channel, status: "unavailable", records: [] };
  }
}

async function donationCommitments(
  context: Context,
): Promise<FinancialReport["commitments"]["donations"]> {
  try {
    const states =
      context.scope === "event"
        ? [context.eventState]
        : (
            await database()
              .prepare(
                "SELECT json_extract(state, '$.donations') AS donations FROM auctions WHERE nonprofit_id=? ORDER BY id LIMIT 1001",
              )
              .bind(context.event.organizationId)
              .all<{ donations: string | null }>()
          ).results.map(
            (row) =>
              ({
                donations: JSON.parse(row.donations || "null"),
              }) as Context["eventState"],
          );
    if (states.length > 1000) throw Error("Too many events for this report.");
    const amounts = states.flatMap((state) => {
      if (!Array.isArray(state.donations))
        throw Error("Donation commitments unavailable.");
      return state.donations.map((item) => cents.parse(item.amount));
    });
    return {
      status: "available",
      amountCents: sumCents(amounts),
      count: amounts.length,
    };
  } catch {
    return { status: "unavailable", amountCents: null, count: 0 };
  }
}
async function sponsorshipRecords(
  client: Client,
  context: Context,
): Promise<FinancialReport["commitments"]["sponsorships"]> {
  try {
    const rows = await pages<unknown>((from, to) => {
      let query = client
        .from("event_sponsors")
        .select("id,commitment_cents,amount_received_cents", { count: "exact" })
        .eq("organization_id", context.event.organizationId);
      if (context.scope === "event")
        query = query.eq("auction_id", context.event.id);
      return query.order("id", { ascending: true }).range(from, to);
    });
    const schema = z.object({
      id: z.string(),
      commitment_cents: cents,
      amount_received_cents: cents,
    });
    const parsed = rows.map((row) => schema.parse(row));
    return {
      status: "available",
      commitmentCents: sumCents(parsed.map((row) => row.commitment_cents)),
      recordedReceivedCents: sumCents(
        parsed.map((row) => row.amount_received_cents),
      ),
    };
  } catch {
    return {
      status: "unavailable",
      commitmentCents: null,
      recordedReceivedCents: null,
    };
  }
}
export async function loadFinancialReport(
  context: Context,
): Promise<FinancialReport> {
  const donationsPromise = donationCommitments(context);
  let inputs: FinanceInput[];
  let sponsorships: FinancialReport["commitments"]["sponsorships"];
  try {
    const client = createSupabaseAdminClient();
    const mirror =
      context.scope === "event"
        ? await client
            .from("auctions")
            .select("id")
            .eq("id", context.event.id)
            .eq("organization_id", context.event.organizationId)
            .maybeSingle()
        : await client
            .from("organizations")
            .select("id")
            .eq("id", context.event.organizationId)
            .maybeSingle();
    if (mirror.error || !mirror.data)
      throw Error("Organization or event sync is unavailable.");
    [inputs, sponsorships] = await Promise.all([
      Promise.all(
        (["auction", "tickets", "direct_offers"] as const).map((channel) =>
          paymentSource(client, context, channel),
        ),
      ),
      sponsorshipRecords(client, context),
    ]);
  } catch {
    inputs = (["auction", "tickets", "direct_offers"] as const).map(
      (channel) => ({
        channel,
        status:
          channel === "direct_offers" && context.scope === "event"
            ? "not_applicable"
            : "unavailable",
        records: [],
      }),
    );
    sponsorships = {
      status: "unavailable",
      commitmentCents: null,
      recordedReceivedCents: null,
    };
  }
  return {
    ...financialTotals(inputs),
    event: context.event,
    scope: context.scope,
    sandbox: process.env.GATHER_ENVIRONMENT === "staging",
    generatedAt: new Date().toISOString(),
    commitments: { donations: await donationsPromise, sponsorships },
  };
}
