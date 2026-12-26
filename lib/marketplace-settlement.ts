import { z } from "zod";
import type Stripe from "stripe";
import type { AppUser } from "./auth";
import type { Auction, Item } from "./auction";
import { database } from "./nonprofits";
import { isPlatformAdmin } from "./platform-admin";
import { stripe, stripeLivemode } from "./stripe";
import { loadEventSettlement } from "./supabase/settlement";
import { syncCreatedAuctionToSupabase } from "./supabase/sync-auction";
import { nonprofitById } from "./nonprofits";
import {
  settlementAmounts,
  type ReservationDetails,
  type SupplierProfile,
} from "./marketplace";
import {
  requireCondition,
  MarketplaceError,
  requireSupplier,
  requireNonprofit,
  supplierById,
  reservationById,
  reservationScope,
  settlementById,
  auditStatement,
  notificationStatement,
  deliverNotifications,
  type SettlementBody,
  type ReservationRow,
} from "./marketplace-store";

export async function syncReservationAuction(
  user: AppUser,
  reservationId: string,
) {
  const reservation = await reservationById(reservationId);
  requireCondition(reservation, "Reservation not found.", 404);
  await requireNonprofit(user, reservation.nonprofit_id);
  const organization = await nonprofitById(reservation.nonprofit_id);
  const row = await database()
    .prepare("SELECT state,owner FROM auctions WHERE id=?")
    .bind(reservation.auction_id)
    .first<{ state: string; owner: string }>();
  requireCondition(organization && row, "Auction organization not found.");
  await syncCreatedAuctionToSupabase({
    auctionId: reservation.auction_id,
    nonprofitId: organization.id,
    ownerId: row.owner,
    nonprofitSlug: organization.slug,
    auction: JSON.parse(row.state) as Auction,
  });
  return { ok: true };
}

export async function releaseLinkedReservation(
  user: AppUser,
  row: ReservationRow,
  details: ReservationDetails,
) {
  await requireSupplier(user, row.supplier_id);
  requireCondition(
    row.status === "reserved" && details.reason,
    "Supplier-authorized cancellation of a reserved order is required.",
  );
  const links = (
    await database()
      .prepare(
        "SELECT item_id FROM supplier_auction_links WHERE reservation_id=?",
      )
      .bind(row.id)
      .all<{ item_id: string }>()
  ).results;
  const current = await database()
    .prepare("SELECT state,version FROM auctions WHERE id=?")
    .bind(row.auction_id)
    .first<{ state: string; version: number }>();
  requireCondition(current, "Auction not found.");
  const auction = JSON.parse(current.state) as Auction;
  requireCondition(
    links.every((link) =>
      auction.items.some(
        (item) =>
          item.id === link.item_id &&
          !item.bids.length &&
          !item.sold &&
          !item.leader,
      ),
    ),
    "Bidding or sales prevent release. Resolve the auction obligation first.",
    409,
  );
  const ids = new Set(links.map((link) => link.item_id));
  auction.items = auction.items.filter((item) => !ids.has(item.id));
  await database().batch([
    database()
      .prepare(
        "UPDATE auctions SET state=?,version=version+1 WHERE id=? AND version=?",
      )
      .bind(JSON.stringify(auction), row.auction_id, current.version),
    auditStatement(
      user,
      row.supplier_id,
      row.id,
      "linked_auction_inventory_released",
      { itemIds: [...ids], reason: details.reason },
      true,
    ),
    database()
      .prepare(
        "UPDATE supplier_reservations SET status='cancelled',details=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND status='reserved'",
      )
      .bind(JSON.stringify(details), Date.now(), row.id, row.revision),
    auditStatement(
      user,
      row.supplier_id,
      row.id,
      "reservation_cancelled",
      { reason: details.reason },
      true,
    ),
    notificationStatement(
      `${row.id}-cancelled`,
      row.id,
      details.contactEmail,
      "Your supplier reservation was released",
      "/marketplace",
    ),
  ]);
  await deliverNotifications(row.id);
  // Keep the historical source links. The normal auction sync path removes released public drafts.
  return {
    ok: true,
    warning:
      "Reservation released. The nonprofit should sync its auction record before further invoicing.",
  };
}

export async function integrateReservation(
  user: AppUser,
  reservationId: string,
  input: unknown,
) {
  const data = z
    .object({
      startingBidCents: z.number().int().min(100).max(100000000),
      incrementCents: z.number().int().min(100).max(1000000),
      publicValueCents: z.number().int().min(0).max(100000000),
      auctionType: z.enum(["silent", "live"]),
    })
    .parse(input);
  const row = await reservationById(reservationId);
  requireCondition(row, "Reservation not found.", 404);
  await requireNonprofit(user, row.nonprofit_id);
  requireCondition(
    ["reserved", "shipped", "on_consignment"].includes(row.status),
    "Confirm the reservation before adding auction inventory.",
    409,
  );
  const existing = (
    await database()
      .prepare(
        "SELECT item_id FROM supplier_auction_links WHERE reservation_id=?",
      )
      .bind(row.id)
      .all()
  ).results;
  if (existing.length)
    return { itemIds: existing.map((value) => value.item_id), duplicate: true };
  const details = JSON.parse(row.details) as ReservationDetails;
  requireCondition(
    details.accepted,
    "Accepted product snapshot is unavailable.",
  );
  const product = details.accepted.product;
  if (details.accepted.terms.paymentTiming === "on_confirmation") {
    const settlement = await database()
      .prepare("SELECT status FROM supplier_settlements WHERE reservation_id=?")
      .bind(row.id)
      .first<{ status: string }>();
    requireCondition(
      settlement && ["paid", "no_payment_due"].includes(settlement.status),
      "Complete the agreed upfront supplier payment before adding auction inventory.",
      409,
    );
  }
  requireCondition(
    product.auctionType === "both" || product.auctionType === data.auctionType,
    "Choose the accepted auction type.",
  );
  const auctionRow = await database()
    .prepare("SELECT state,version,nonprofit_id FROM auctions WHERE id=?")
    .bind(row.auction_id)
    .first<{ state: string; version: number; nonprofit_id: string }>();
  requireCondition(
    auctionRow?.nonprofit_id === row.nonprofit_id,
    "Auction access denied.",
    403,
  );
  const auction = JSON.parse(auctionRow.state) as Auction;
  requireCondition(auction.ends > Date.now(), "This auction has closed.");
  requireCondition(
    auction.items.length + row.quantity <= 200,
    "This auction supports up to 200 items.",
  );
  const itemIds: string[] = [];
  for (let index = 0; index < row.quantity; index++) {
    const itemId = crypto.randomUUID();
    itemIds.push(itemId);
    // Private product references, agreed costs, and procurement data live only in D1 links.
    const item: Item = {
      id: itemId,
      title: product.title,
      category: product.category,
      description: product.description,
      donor: details.accepted.supplierName,
      image: product.images[0] || "",
      galleryUrls: product.images,
      value: data.publicValueCents,
      start: data.startingBidCents,
      increment: data.incrementCents,
      buyNow: 0,
      price: data.startingBidCents,
      leader: "",
      bids: [],
      sold: false,
      ends: auction.ends,
      source: "custom",
      isPublished: false,
      eventNote: data.auctionType === "live" ? "Live auction package" : "",
    };
    auction.items.push(item);
  }
  const now = Date.now();
  const statements = [
    database()
      .prepare(
        `UPDATE auctions SET state=?,version=version+1 WHERE id=? AND version=?
    AND EXISTS (SELECT 1 FROM supplier_reservations WHERE id=? AND revision=? AND status IN ('reserved','shipped','on_consignment'))
    AND NOT EXISTS (SELECT 1 FROM supplier_auction_links WHERE reservation_id=?)`,
      )
      .bind(
        JSON.stringify(auction),
        row.auction_id,
        auctionRow.version,
        row.id,
        row.revision,
        row.id,
      ),
  ];
  for (const itemId of itemIds)
    statements.push(
      database()
        .prepare(
          `INSERT INTO supplier_auction_links (reservation_id,item_id,auction_id,created_at)
    SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM auctions a,json_each(a.state,'$.items') i WHERE a.id=? AND json_extract(i.value,'$.id')=?)`,
        )
        .bind(row.id, itemId, row.auction_id, now, row.auction_id, itemId),
    );
  statements.push(
    database()
      .prepare(
        "INSERT INTO supplier_audit (id,supplier_id,record_id,actor_id,action,detail,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()=1",
      )
      .bind(
        crypto.randomUUID(),
        row.supplier_id,
        row.id,
        user.userId,
        "auction_inventory_added",
        JSON.stringify({
          itemIds,
          startingBidCents: data.startingBidCents,
          incrementCents: data.incrementCents,
        }),
        now,
      ),
  );
  const result = await database().batch(statements);
  requireCondition(
    result[0].meta.changes === 1,
    "Auction or reservation changed. Reload before retrying.",
    409,
  );
  return { itemIds };
}

export async function reconcileReservation(
  user: AppUser,
  reservationId: string,
) {
  const row = await reservationById(reservationId);
  requireCondition(row, "Reservation not found.", 404);
  await reservationScope(user, row);
  requireCondition(
    !["requested", "declined", "cancelled"].includes(row.status),
    "A confirmed reservation is required.",
  );
  const details = JSON.parse(row.details) as ReservationDetails;
  requireCondition(details.accepted, "Accepted terms are unavailable.");
  const auctionRow = await database()
    .prepare("SELECT state FROM auctions WHERE id=?")
    .bind(row.auction_id)
    .first<{ state: string }>();
  requireCondition(auctionRow, "Auction not found.");
  const auction = JSON.parse(auctionRow.state) as Auction;
  const links = (
    await database()
      .prepare(
        "SELECT item_id FROM supplier_auction_links WHERE reservation_id=?",
      )
      .bind(row.id)
      .all<{ item_id: string }>()
  ).results;
  const upfront = details.accepted.terms.paymentTiming === "on_confirmation";
  let outcomes: { itemId: string; outcome: string }[] = [];
  if (!upfront) {
    requireCondition(
      links.length === row.quantity,
      "Link every committed item to the auction before reconciliation.",
    );
    requireCondition(
      links.every((link) =>
        auction.items.some(
          (item) =>
            item.id === link.item_id && (item.sold || item.ends <= Date.now()),
        ),
      ),
      "Every linked item must exist and be closed.",
    );
    const report = await loadEventSettlement(row.auction_id, auction);
    outcomes = links.map((link) => {
      const item = auction.items.find((value) => value.id === link.item_id)!;
      const ledger = report.ledger.find(
        (value) => value.itemId === link.item_id,
      );
      return {
        itemId: link.item_id,
        outcome: item.leader ? ledger?.paymentStatus || "Unpaid" : "Unsold",
      };
    });
    requireCondition(
      outcomes.every((outcome) =>
        ["Paid", "Unsold", "Refunded"].includes(outcome.outcome),
      ),
      "Resolve unpaid, failed, partially refunded, or disputed winner payments before final settlement.",
      409,
    );
  }
  const paidQuantity = outcomes.filter(
    (outcome) => outcome.outcome === "Paid",
  ).length;
  const amounts = settlementAmounts(
    details.accepted,
    row.quantity,
    paidQuantity,
  );
  const settlementId = row.id;
  const body: SettlementBody = {
    title: details.accepted.product.title,
    quantity: amounts.owedQuantity,
    unitCents: amounts.unitCents,
    merchandiseCents: amounts.merchandiseCents,
    shippingCents: amounts.shippingCents,
    totalCents: amounts.totalCents,
    currency: "usd",
    dueAt: new Date(
      Date.now() + details.accepted.terms.paymentDays * 86400000,
    ).toISOString(),
    terms: details.accepted.terms,
    outcomes,
    acceptedRevision: details.accepted.revision,
    agreementReference: details.accepted.terms.agreementReference,
  };
  const existing = await settlementById(settlementId);
  if (existing) {
    const previous = JSON.parse(existing.body) as SettlementBody;
    if (
      JSON.stringify(previous.outcomes) !== JSON.stringify(outcomes) ||
      existing.total_cents !== amounts.totalCents
    ) {
      await database().batch([
        database()
          .prepare(
            "UPDATE supplier_settlements SET status='disputed',revision=revision+1,updated_at=? WHERE id=?",
          )
          .bind(Date.now(), settlementId),
        auditStatement(
          user,
          row.supplier_id,
          settlementId,
          "settlement_outcome_changed",
          { previousOutcomes: previous.outcomes, currentOutcomes: outcomes },
        ),
      ]);
      return { id: settlementId, disputed: true };
    }
    return { id: settlementId, duplicate: true };
  }
  const now = Date.now();
  await database().batch([
    database()
      .prepare(
        "INSERT INTO supplier_settlements (id,reservation_id,supplier_id,nonprofit_id,body,total_cents,status,revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,1,?,?)",
      )
      .bind(
        settlementId,
        row.id,
        row.supplier_id,
        row.nonprofit_id,
        JSON.stringify(body),
        amounts.totalCents,
        amounts.totalCents === 0 ? "no_payment_due" : "due",
        now,
        now,
      ),
    auditStatement(
      user,
      row.supplier_id,
      settlementId,
      "settlement_generated",
      { outcomes, amounts, acceptedRevision: details.accepted.revision },
    ),
    notificationStatement(
      `${settlementId}-settlement`,
      settlementId,
      details.contactEmail,
      "Your private supplier settlement is ready",
      "/marketplace",
    ),
  ]);
  await deliverNotifications(settlementId);
  return { id: settlementId };
}

type PaymentRow = {
  id: string;
  settlement_id: string;
  method: string;
  status: string;
  session_id: string | null;
  stripe_account_id: string | null;
  payment_intent_id: string | null;
  body: string;
  reference: string;
  refund_cents: number;
};
export async function updateSettlement(
  user: AppUser,
  settlementId: string,
  input: unknown,
) {
  const row = await settlementById(settlementId);
  requireCondition(row, "Settlement not found.", 404);
  const reservation = await reservationById(row.reservation_id);
  requireCondition(reservation, "Reservation not found.");
  const scope = await reservationScope(user, reservation);
  const data = z
    .object({
      operation: z.enum([
        "record_check",
        "record_external",
        "record_manual_refund",
        "mailed",
        "received",
        "cleared",
        "failed",
        "dispute",
        "resolve_dispute",
      ]),
      reference: z.string().trim().min(1).max(500),
      reason: z.string().trim().min(1).max(2000),
      paymentId: z.string().max(100).optional(),
    })
    .parse(input);
  const body = JSON.parse(row.body) as SettlementBody;
  if (data.operation === "dispute") {
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_settlements SET status='disputed',revision=revision+1,updated_at=? WHERE id=?",
        )
        .bind(Date.now(), row.id),
      auditStatement(
        user,
        row.supplier_id,
        row.id,
        "settlement_disputed",
        data,
      ),
    ]);
    return { ok: true };
  }
  if (data.operation === "resolve_dispute") {
    requireCondition(
      isPlatformAdmin(user),
      "Administrator approval is required.",
      403,
    );
    const reconciliation = await reconcileReservation(user, reservation.id);
    requireCondition(
      !("disputed" in reconciliation && reconciliation.disputed),
      "Auction outcomes changed. Resolve the documented adjustment or refund before clearing this dispute.",
      409,
    );
    const payment = await database()
      .prepare(
        "SELECT status FROM supplier_payments WHERE settlement_id=? AND status IN ('paid','creating','pending','mailed','received') ORDER BY created_at DESC LIMIT 1",
      )
      .bind(row.id)
      .first<{ status: string }>();
    requireCondition(
      !payment || payment.status === "paid",
      "Resolve the active payment before resolving a dispute.",
    );
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_settlements SET status=?,revision=revision+1,updated_at=? WHERE id=?",
        )
        .bind(payment?.status === "paid" ? "paid" : "due", Date.now(), row.id),
      auditStatement(
        user,
        row.supplier_id,
        row.id,
        "settlement_dispute_resolved",
        data,
      ),
    ]);
    return { ok: true };
  }
  if (data.operation === "record_manual_refund") {
    requireCondition(
      scope === "supplier",
      "The payee must verify the completed refund.",
      403,
    );
    const payment = await database()
      .prepare("SELECT * FROM supplier_payments WHERE id=? AND settlement_id=?")
      .bind(data.paymentId, row.id)
      .first<PaymentRow>();
    requireCondition(
      payment &&
        ["check", "external"].includes(payment.method) &&
        payment.status === "paid",
      "Choose a cleared manual payment.",
    );
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_payments SET status='refunded',refund_cents=?,body=?,updated_at=? WHERE id=? AND status='paid'",
        )
        .bind(
          row.total_cents,
          JSON.stringify({
            ...JSON.parse(payment.body),
            refundReference: data.reference,
            refundReason: data.reason,
            refundedAt: new Date().toISOString(),
          }),
          Date.now(),
          payment.id,
        ),
      auditStatement(
        user,
        row.supplier_id,
        row.id,
        "manual_refund_confirmed",
        {
          paymentId: payment.id,
          reference: data.reference,
          reason: data.reason,
          amountCents: row.total_cents,
        },
        true,
      ),
      database()
        .prepare(
          "UPDATE supplier_settlements SET status='refunded',revision=revision+1,updated_at=? WHERE id=?",
        )
        .bind(Date.now(), row.id),
    ]);
    return { ok: true };
  }
  requireCondition(
    !["paid", "refunded", "disputed", "no_payment_due"].includes(row.status),
    "This settlement cannot accept a payment update.",
    409,
  );
  const now = Date.now();
  if (
    data.operation === "record_check" ||
    data.operation === "record_external"
  ) {
    const method = data.operation === "record_check" ? "check" : "external";
    requireCondition(
      body.terms.paymentMethods.includes(method),
      "This payment method was not agreed.",
    );
    if (method === "external")
      requireCondition(
        scope === "supplier",
        "The payee must verify an external payment.",
        403,
      );
    const paymentId = crypto.randomUUID();
    await database().batch([
      database()
        .prepare(
          "INSERT INTO supplier_payments (id,settlement_id,method,status,reference,body,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
        )
        .bind(
          paymentId,
          row.id,
          method,
          method === "external" ? "paid" : "pending",
          data.reference,
          JSON.stringify({
            reason: data.reason,
            recordedAt: new Date(now).toISOString(),
            ...(method === "external"
              ? { clearedAt: new Date(now).toISOString() }
              : {}),
          }),
          now,
          now,
        ),
      database()
        .prepare(
          "UPDATE supplier_settlements SET status=?,revision=revision+1,updated_at=? WHERE id=?",
        )
        .bind(method === "external" ? "paid" : "payment_pending", now, row.id),
      auditStatement(
        user,
        row.supplier_id,
        row.id,
        `payment_${method}_recorded`,
        data,
      ),
    ]);
    return { id: paymentId };
  }
  const payment = await database()
    .prepare("SELECT * FROM supplier_payments WHERE id=? AND settlement_id=?")
    .bind(data.paymentId, row.id)
    .first<PaymentRow>();
  requireCondition(
    payment?.method === "check",
    "Choose a paper-check payment.",
  );
  if (data.operation !== "mailed")
    requireCondition(
      scope === "supplier",
      "The payee must confirm receipt, clearance, or failure.",
      403,
    );
  const transitions: Record<string, string[]> = {
    mailed: ["pending"],
    received: ["pending", "mailed"],
    cleared: ["received"],
    failed: ["pending", "mailed", "received"],
  };
  requireCondition(
    transitions[data.operation]?.includes(payment.status),
    "Invalid check payment transition.",
    409,
  );
  const state = data.operation === "cleared" ? "paid" : data.operation;
  const details = {
    ...JSON.parse(payment.body),
    [data.operation + "At"]: new Date(now).toISOString(),
    reason: data.reason,
  };
  const result = await database().batch([
    database()
      .prepare(
        "UPDATE supplier_payments SET status=?,reference=?,body=?,updated_at=? WHERE id=? AND status=?",
      )
      .bind(
        state,
        data.reference,
        JSON.stringify(details),
        now,
        payment.id,
        payment.status,
      ),
    database()
      .prepare(
        "UPDATE supplier_settlements SET status=?,revision=revision+1,updated_at=? WHERE id=? AND changes()=1",
      )
      .bind(
        state === "paid"
          ? "paid"
          : state === "failed"
            ? "due"
            : "payment_pending",
        now,
        row.id,
      ),
    database()
      .prepare(
        "INSERT INTO supplier_audit (id,supplier_id,record_id,actor_id,action,detail,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()=1",
      )
      .bind(
        crypto.randomUUID(),
        row.supplier_id,
        row.id,
        user.userId,
        `check_${data.operation}`,
        JSON.stringify(data),
        now,
      ),
  ]);
  requireCondition(
    result[0].meta.changes === 1,
    "Payment changed. Reload.",
    409,
  );
  return { ok: true };
}

export async function supplierConnect(user: AppUser, supplierId: string) {
  const role = await requireSupplier(user, supplierId);
  requireCondition(
    ["admin", "owner"].includes(role),
    "Only the supplier owner may configure payments.",
    403,
  );
  const supplier = await supplierById(supplierId);
  requireCondition(supplier, "Supplier not found.");
  const profile = JSON.parse(supplier.profile) as SupplierProfile;
  let accountId = supplier.stripe_account_id;
  if (!accountId) {
    // Preserve Gather's established Connect integration. Stripe collects banking and identity information.
    const account = await stripe().accounts.create(
      {
        type: "standard",
        email: profile.accountingEmail || profile.contactEmail,
        metadata: { gather_supplier_id: supplier.id },
      },
      { idempotencyKey: `gather-supplier-account-${supplier.id}` },
    );
    accountId = account.id;
    await database().batch([
      database()
        .prepare(
          "UPDATE suppliers SET stripe_account_id=?,updated_at=? WHERE id=? AND stripe_account_id IS NULL",
        )
        .bind(accountId, Date.now(), supplier.id),
      auditStatement(user, supplier.id, supplier.id, "stripe_account_created", {
        accountId,
      }),
    ]);
  }
  const origin = process.env.APP_URL;
  requireCondition(origin, "APP_URL is required.");
  const link = await stripe().accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    refresh_url: new URL("/vendors?connect=refresh", origin).href,
    return_url: new URL("/vendors?connect=returned", origin).href,
  });
  return { url: link.url };
}
export async function supplierCheckout(
  user: AppUser,
  settlementId: string,
  input: unknown,
) {
  const { method } = z.object({ method: z.enum(["card", "ach"]) }).parse(input);
  const settlement = await settlementById(settlementId);
  requireCondition(settlement, "Settlement not found.", 404);
  await requireNonprofit(user, settlement.nonprofit_id);
  requireCondition(
    ["due", "payment_pending", "overdue"].includes(settlement.status),
    "This settlement cannot be paid.",
    409,
  );
  const supplier = await supplierById(settlement.supplier_id);
  requireCondition(
    supplier?.electronic_approved &&
      supplier.electronic_approval_reference &&
      supplier.stripe_account_id,
    "Electronic supplier payment requires approved funds flow and Stripe setup.",
    409,
  );
  const body = JSON.parse(settlement.body) as SettlementBody;
  requireCondition(
    body.terms.paymentMethods.includes(method) &&
      settlement.total_cents > 0 &&
      body.currency === "usd",
    "Choose an agreed electronic payment method.",
  );
  const account = await stripe().accounts.retrieve(supplier.stripe_account_id);
  requireCondition(
    account.charges_enabled && account.details_submitted,
    "Supplier Stripe onboarding must be complete.",
    409,
  );
  if (method === "ach")
    requireCondition(
      account.capabilities?.us_bank_account_ach_payments === "active",
      "Supplier ACH capability is unavailable. Choose an agreed alternative.",
      409,
    );
  const active = await database()
    .prepare(
      "SELECT * FROM supplier_payments WHERE settlement_id=? AND status IN ('creating','pending','mailed','received','paid') ORDER BY created_at DESC LIMIT 1",
    )
    .bind(settlement.id)
    .first<PaymentRow>();
  if (
    active?.session_id &&
    active.method === method &&
    active.status === "pending"
  ) {
    const session = await stripe().checkout.sessions.retrieve(
      active.session_id,
      {},
      { stripeAccount: supplier.stripe_account_id },
    );
    requireCondition(
      session.status === "open" && session.url,
      "The payment is processing. Wait for confirmation.",
      409,
    );
    return { url: session.url };
  }
  requireCondition(
    !active || (active.status === "creating" && active.method === method),
    "A payment is already active for this settlement.",
    409,
  );
  const paymentId = active?.id || crypto.randomUUID();
  const payerEmail = active
    ? String(JSON.parse(active.body).payerEmail || user.email)
    : user.email;
  const origin = process.env.APP_URL;
  requireCondition(origin, "APP_URL is required.");
  const now = Date.now();
  if (!active)
    await database().batch([
      database()
        .prepare(
          "INSERT INTO supplier_payments (id,settlement_id,method,status,reference,stripe_account_id,body,created_at,updated_at) VALUES (?,?,?,'creating','',?,?,?,?)",
        )
        .bind(
          paymentId,
          settlement.id,
          method,
          supplier.stripe_account_id,
          JSON.stringify({ payerEmail }),
          now,
          now,
        ),
      database()
        .prepare(
          "UPDATE supplier_settlements SET status='payment_pending',revision=revision+1,updated_at=? WHERE id=? AND status IN ('due','overdue')",
        )
        .bind(now, settlement.id),
      auditStatement(
        user,
        supplier.id,
        settlement.id,
        "electronic_payment_requested",
        { method, paymentId },
      ),
    ]);
  // A direct charge creates a distinct nonprofit-to-supplier payment. No auction funds are transferred.
  const session = await stripe()
    .checkout.sessions.create(
      {
        mode: "payment",
        allowed_payment_method_types: [
          method === "ach" ? "us_bank_account" : "card",
        ],
        customer_email: payerEmail,
        client_reference_id: settlement.id,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: settlement.total_cents,
              product_data: {
                name: "Gather supplier settlement",
                description: `Settlement ${settlement.id.slice(0, 8)}`,
              },
            },
          },
        ],
        metadata: { gather_supplier_payment_id: paymentId },
        payment_intent_data: {
          metadata: { gather_supplier_payment_id: paymentId },
        },
        success_url: new URL("/marketplace?payment=submitted", origin).href,
        cancel_url: new URL("/marketplace?payment=cancelled", origin).href,
      },
      {
        stripeAccount: supplier.stripe_account_id,
        idempotencyKey: `supplier-checkout-${paymentId}`,
      },
    )
    .catch(async (error: unknown) => {
      if (
        typeof error === "object" &&
        error &&
        "type" in error &&
        error.type === "StripeInvalidRequestError"
      ) {
        await database().batch([
          database()
            .prepare(
              "UPDATE supplier_payments SET status='failed',updated_at=? WHERE id=? AND status='creating'",
            )
            .bind(Date.now(), paymentId),
          database()
            .prepare(
              "UPDATE supplier_settlements SET status='due',updated_at=? WHERE id=? AND status='payment_pending' AND changes()=1",
            )
            .bind(Date.now(), settlement.id),
        ]);
        throw new MarketplaceError(
          "Stripe could not start this payment. Review supplier setup or choose an agreed manual payment method.",
          409,
        );
      }
      throw error;
    });
  await database()
    .prepare(
      "UPDATE supplier_payments SET status='pending',session_id=?,updated_at=? WHERE id=? AND status='creating'",
    )
    .bind(session.id, Date.now(), paymentId)
    .run();
  requireCondition(session.url, "Stripe did not return a checkout URL.");
  return { url: session.url };
}

export async function supplierRefund(
  user: AppUser,
  settlementId: string,
  input: unknown,
  key: string,
) {
  const row = await settlementById(settlementId);
  requireCondition(row, "Settlement not found.", 404);
  await requireSupplier(user, row.supplier_id);
  const data = z
    .object({ paymentId: z.string(), reason: z.string().min(5).max(2000) })
    .parse(input);
  const payment = await database()
    .prepare("SELECT * FROM supplier_payments WHERE id=? AND settlement_id=?")
    .bind(data.paymentId, settlementId)
    .first<PaymentRow>();
  requireCondition(
    payment?.status === "paid" &&
      payment.payment_intent_id &&
      payment.stripe_account_id,
    "Choose a confirmed electronic payment.",
  );
  await stripe().refunds.create(
    {
      payment_intent: payment.payment_intent_id,
      metadata: { gather_supplier_payment_id: payment.id },
    },
    {
      stripeAccount: payment.stripe_account_id,
      idempotencyKey: `supplier-refund-${key}`,
    },
  );
  await auditStatement(
    user,
    row.supplier_id,
    row.id,
    "supplier_refund_requested",
    { paymentId: payment.id, reason: data.reason },
  ).run();
  return { pending: true };
}

export async function cancelSupplierCheckout(user: AppUser, paymentId: string) {
  const payment = await database()
    .prepare("SELECT * FROM supplier_payments WHERE id=?")
    .bind(paymentId)
    .first<PaymentRow>();
  requireCondition(
    payment?.session_id &&
      payment.stripe_account_id &&
      payment.status === "pending",
    "Choose an open electronic checkout.",
  );
  const settlement = await settlementById(payment.settlement_id);
  requireCondition(settlement, "Settlement not found.");
  await requireNonprofit(user, settlement.nonprofit_id);
  const current = await stripe().checkout.sessions.retrieve(
    payment.session_id,
    {},
    { stripeAccount: payment.stripe_account_id },
  );
  requireCondition(
    current.status === "open" && current.payment_status === "unpaid",
    "This payment is processing or completed and cannot be cancelled here.",
    409,
  );
  const expired = await stripe().checkout.sessions.expire(
    current.id,
    {},
    { stripeAccount: payment.stripe_account_id },
  );
  requireCondition(
    expired.status === "expired",
    "Stripe has not confirmed checkout cancellation.",
    409,
  );
  await database().batch([
    database()
      .prepare(
        "UPDATE supplier_payments SET status='failed',updated_at=? WHERE id=? AND status='pending'",
      )
      .bind(Date.now(), payment.id),
    auditStatement(
      user,
      settlement.supplier_id,
      settlement.id,
      "checkout_cancelled",
      { paymentId },
      true,
    ),
    database()
      .prepare(
        "UPDATE supplier_settlements SET status='due',revision=revision+1,updated_at=? WHERE id=? AND status='payment_pending'",
      )
      .bind(Date.now(), settlement.id),
  ]);
  return { ok: true };
}

export async function refreshSupplierPayment(user: AppUser, paymentId: string) {
  const payment = await database()
    .prepare("SELECT * FROM supplier_payments WHERE id=?")
    .bind(paymentId)
    .first<PaymentRow>();
  requireCondition(
    payment?.session_id && payment.stripe_account_id,
    "Choose an electronic payment.",
  );
  const settlement = await settlementById(payment.settlement_id);
  requireCondition(settlement, "Settlement not found.");
  const reservation = await reservationById(settlement.reservation_id);
  requireCondition(reservation, "Reservation not found.");
  await reservationScope(user, reservation);
  const session = await stripe().checkout.sessions.retrieve(
    payment.session_id,
    {},
    { stripeAccount: payment.stripe_account_id },
  );
  const event: Parameters<typeof processSupplierStripeEvent>[0] = {
    id: `refresh-${crypto.randomUUID()}`,
    type: "checkout.session.completed",
    account: payment.stripe_account_id,
    data: { object: session },
  };
  await processSupplierStripeEvent(event);
  return { ok: true };
}

export async function processSupplierStripeEvent(
  event: Pick<Stripe.Event, "id" | "type" | "account" | "data">,
) {
  if (event.type.startsWith("checkout.session.")) {
    const session = event.data.object as Stripe.Checkout.Session;
    const paymentId = session.metadata?.gather_supplier_payment_id;
    if (!paymentId) return false;
    const payment = await database()
      .prepare("SELECT * FROM supplier_payments WHERE id=?")
      .bind(paymentId)
      .first<PaymentRow>();
    requireCondition(
      payment?.stripe_account_id && payment.stripe_account_id === event.account,
      "Supplier Stripe account mismatch.",
    );
    const settlement = await settlementById(payment.settlement_id);
    requireCondition(settlement, "Settlement not found.");
    requireCondition(
      session.amount_total === settlement.total_cents &&
        session.currency === "usd" &&
        session.livemode === stripeLivemode() &&
        (!payment.session_id || payment.session_id === session.id),
      "Supplier payment amount, session, or mode mismatch.",
    );
    // Retrieve authoritative current state so delayed or reordered deliveries cannot undo a successful ACH payment.
    const current = await stripe().checkout.sessions.retrieve(
      session.id,
      {},
      { stripeAccount: payment.stripe_account_id },
    );
    if (current.payment_status === "paid") {
      const paymentIntentId =
        typeof current.payment_intent === "string"
          ? current.payment_intent
          : current.payment_intent?.id;
      requireCondition(paymentIntentId, "PaymentIntent is missing.");
      const intent = await stripe().paymentIntents.retrieve(
        paymentIntentId,
        { expand: ["latest_charge.balance_transaction"] },
        { stripeAccount: payment.stripe_account_id },
      );
      const charge =
        typeof intent.latest_charge === "object"
          ? (intent.latest_charge as Stripe.Charge)
          : null;
      const balance =
        charge?.balance_transaction &&
        typeof charge.balance_transaction === "object"
          ? (charge.balance_transaction as Stripe.BalanceTransaction)
          : null;
      const refunded = charge?.amount_refunded || 0;
      const status =
        refunded >= settlement.total_cents
          ? "refunded"
          : refunded > 0
            ? "partially_refunded"
            : "paid";
      await database().batch([
        database()
          .prepare(
            "UPDATE supplier_payments SET status=?,session_id=?,payment_intent_id=?,fee_cents=?,refund_cents=?,updated_at=? WHERE id=?",
          )
          .bind(
            status,
            current.id,
            paymentIntentId,
            balance?.fee ?? null,
            refunded,
            Date.now(),
            payment.id,
          ),
        database()
          .prepare(
            "UPDATE supplier_settlements SET status=CASE WHEN status='disputed' THEN status ELSE ? END,revision=revision+1,updated_at=? WHERE id=?",
          )
          .bind(status, Date.now(), settlement.id),
        auditStatement(
          null,
          settlement.supplier_id,
          settlement.id,
          `stripe_${status}`,
          { eventId: event.id, paymentId: payment.id },
        ),
      ]);
    } else if (
      current.status === "expired" ||
      (event.type === "checkout.session.async_payment_failed" &&
        current.payment_status === "unpaid")
    ) {
      await database().batch([
        database()
          .prepare(
            "UPDATE supplier_payments SET status='failed',session_id=?,updated_at=? WHERE id=? AND status IN ('creating','pending')",
          )
          .bind(current.id, Date.now(), payment.id),
        database()
          .prepare(
            "UPDATE supplier_settlements SET status='due',revision=revision+1,updated_at=? WHERE id=? AND status='payment_pending' AND changes()=1",
          )
          .bind(Date.now(), settlement.id),
      ]);
    }
    return true;
  }
  if (event.type === "charge.refunded") {
    const supplied = event.data.object as Stripe.Charge;
    const intentId =
      typeof supplied.payment_intent === "string"
        ? supplied.payment_intent
        : supplied.payment_intent?.id;
    if (!intentId) return false;
    const payment = await database()
      .prepare("SELECT * FROM supplier_payments WHERE payment_intent_id=?")
      .bind(intentId)
      .first<PaymentRow>();
    if (!payment) return false;
    requireCondition(
      payment.stripe_account_id === event.account,
      "Supplier refund account mismatch.",
    );
    const charge = await stripe().charges.retrieve(
      supplied.id,
      {},
      { stripeAccount: payment.stripe_account_id! },
    );
    const status =
      charge.amount_refunded >= charge.amount
        ? "refunded"
        : "partially_refunded";
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_payments SET status=?,refund_cents=?,updated_at=? WHERE id=?",
        )
        .bind(status, charge.amount_refunded, Date.now(), payment.id),
      database()
        .prepare(
          "UPDATE supplier_settlements SET status=?,revision=revision+1,updated_at=? WHERE id=?",
        )
        .bind(status, Date.now(), payment.settlement_id),
      auditStatement(null, null, payment.settlement_id, status, {
        eventId: event.id,
        amountCents: charge.amount_refunded,
      }),
    ]);
    return true;
  }
  if (
    event.type === "charge.dispute.created" ||
    event.type === "charge.dispute.closed"
  ) {
    const dispute = event.data.object as Stripe.Dispute;
    const chargeId =
      typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
    if (!event.account) return false;
    const charge = await stripe().charges.retrieve(
      chargeId,
      {},
      { stripeAccount: event.account },
    );
    const intentId =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id;
    if (!intentId) return false;
    const payment = await database()
      .prepare("SELECT * FROM supplier_payments WHERE payment_intent_id=?")
      .bind(intentId)
      .first<PaymentRow>();
    if (!payment) return false;
    requireCondition(
      payment.stripe_account_id === event.account,
      "Supplier dispute account mismatch.",
    );
    // A dispute requires reconciliation even after Stripe closes it. Never start another charge automatically.
    await database().batch([
      database()
        .prepare(
          "UPDATE supplier_settlements SET status='disputed',revision=revision+1,updated_at=? WHERE id=?",
        )
        .bind(Date.now(), payment.settlement_id),
      auditStatement(
        null,
        null,
        payment.settlement_id,
        "supplier_payment_disputed",
        { eventId: event.id, disputeId: dispute.id, status: dispute.status },
      ),
    ]);
    return true;
  }
  return false;
}
