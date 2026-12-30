export type FinanceChannel = "auction" | "tickets" | "direct_offers";
export const financeChannelLabels: Record<FinanceChannel, string> = {
  auction: "Auction invoices",
  tickets: "Ticket orders",
  direct_offers: "Direct offers",
};
export type FinanceRecord = {
  id: string;
  status: string;
  lastPaymentStatus?: string | null;
  currency: string;
  amountCents: number;
  processingFeeCents: number;
  paymentReference: string | null;
  receipt: string | null;
  paidAt: string | null;
  createdAt: string;
  refunds: { id: string; amountCents: number; status: string }[];
};
export type FinanceInput = {
  channel: FinanceChannel;
  status: "available" | "unavailable" | "not_applicable";
  records: FinanceRecord[];
};
export type FinanceRow = {
  id: string;
  channel: FinanceChannel;
  status: string;
  amountCents: number;
  receivedCents: number;
  refundCents: number;
  retainedCents: number | null;
  processingFeeCents: number;
  unpaidInvoiceCents: number;
  pendingCheckoutCents: number;
  paymentReference: string | null;
  receipt: string | null;
  paidAt: string | null;
  createdAt: string;
  issue: string | null;
};
export type FinanceSource = {
  channel: FinanceChannel;
  status: FinanceInput["status"];
  records: number;
  receivedCents: number;
  refundCents: number;
  knownRetainedCents: number;
  retainedCents: number | null;
  issues: number;
};
export type FinancialReport = {
  scope: "event" | "organization";
  event: {
    id: string;
    name: string;
    organizationId: string;
    organizationName: string;
    slug: string;
  };
  sandbox: boolean;
  generatedAt: string;
  sources: FinanceSource[];
  rows: FinanceRow[];
  complete: boolean;
  summary: {
    receivedCents: number;
    refundCents: number;
    knownRetainedCents: number;
    retainedCents: number | null;
    processingFeeCents: number;
    unpaidInvoiceCents: number;
    pendingCheckoutCents: number;
    issues: number;
  };
  commitments: {
    donations: {
      status: "available" | "unavailable";
      amountCents: number | null;
      count: number;
    };
    sponsorships: {
      status: "available" | "unavailable";
      commitmentCents: number | null;
      recordedReceivedCents: number | null;
    };
  };
};

function cents(value: number) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw Error("Invalid monetary record.");
  return value;
}
export function sumCents(values: number[]) {
  return values.reduce((sum, value) => {
    const total = sum + cents(value);
    if (!Number.isSafeInteger(total))
      throw Error("Monetary total exceeds the supported range.");
    return total;
  }, 0);
}
function recordRow(channel: FinanceChannel, record: FinanceRecord): FinanceRow {
  if (record.currency !== "usd") throw Error("Unsupported report currency.");
  cents(record.amountCents);
  cents(record.processingFeeCents);
  const settled = ["paid", "partially_refunded", "refunded"];
  const status = settled.includes(record.status)
    ? record.status
    : ["draft", "void", "cancelled", "expired", "complimentary"].includes(
          record.status,
        )
      ? record.status
      : settled.includes(record.lastPaymentStatus || "")
        ? record.lastPaymentStatus!
        : record.lastPaymentStatus === "failed"
          ? "failed"
          : record.status;
  const paid = settled.includes(status);
  let issue: string | null = null;
  if (
    ![
      "draft",
      "open",
      "failed",
      "void",
      "reserved",
      "checkout_open",
      "complimentary",
      "paid",
      "partially_refunded",
      "refunded",
      "expired",
      "cancelled",
    ].includes(status)
  )
    issue = "Unrecognized payment status.";
  const uniqueRefunds = new Map<
    string,
    { amountCents: number; status: string }
  >();
  for (const refund of record.refunds) {
    cents(refund.amountCents);
    if (
      !["pending", "succeeded", "failed", "cancelled"].includes(refund.status)
    )
      issue = "Unrecognized refund status.";
    const old = uniqueRefunds.get(refund.id);
    if (
      old &&
      (old.amountCents !== refund.amountCents || old.status !== refund.status)
    )
      throw Error("Conflicting refund records.");
    uniqueRefunds.set(refund.id, refund);
  }
  const refundCents = sumCents(
    [...uniqueRefunds.values()]
      .filter((refund) => refund.status === "succeeded")
      .map((refund) => refund.amountCents),
  );
  if (status === "refunded" && refundCents !== record.amountCents)
    issue = "Full refund status does not match successful refund records.";
  if (refundCents > record.amountCents)
    issue = "Refunds exceed the recorded payment.";
  if (
    ["partially_refunded", "refunded"].includes(status) &&
    refundCents === 0 &&
    record.amountCents > 0
  )
    issue = "Refunded status needs a successful refund record.";
  if (!paid && (refundCents > 0 || record.paidAt))
    issue = "Payment and refund records need reconciliation.";
  if (status === "complimentary" && record.amountCents !== 0)
    issue = "Complimentary order has a nonzero amount.";
  return {
    id: record.id,
    channel,
    status,
    amountCents: record.amountCents,
    receivedCents: paid ? record.amountCents : 0,
    refundCents,
    retainedCents: issue ? null : paid ? record.amountCents - refundCents : 0,
    processingFeeCents: paid ? record.processingFeeCents : 0,
    unpaidInvoiceCents:
      channel === "auction" && ["open", "failed"].includes(status)
        ? record.amountCents
        : 0,
    pendingCheckoutCents:
      channel !== "auction" && ["reserved", "checkout_open"].includes(status)
        ? record.amountCents
        : 0,
    paymentReference: record.paymentReference,
    receipt: record.receipt,
    paidAt: record.paidAt,
    createdAt: record.createdAt,
    issue,
  };
}

export function financialTotals(inputs: FinanceInput[]) {
  if (new Set(inputs.map((source) => source.channel)).size !== inputs.length)
    throw Error("Duplicate financial source.");
  const rows: FinanceRow[] = [];
  const sources: FinanceSource[] = inputs.map((source) => {
    const seen = new Map<string, string>();
    const normalized: FinanceRow[] = [];
    try {
      for (const record of source.records) {
        const old = seen.get(record.id);
        const fingerprint = JSON.stringify(record);
        if (old) {
          if (old !== fingerprint) throw Error("Conflicting payment records.");
          continue;
        }
        seen.set(record.id, fingerprint);
        normalized.push(recordRow(source.channel, record));
      }
    } catch {
      return {
        channel: source.channel,
        status: "unavailable",
        records: 0,
        receivedCents: 0,
        refundCents: 0,
        knownRetainedCents: 0,
        retainedCents: null,
        issues: 1,
      };
    }
    if (source.status === "available") rows.push(...normalized);
    return {
      channel: source.channel,
      status: source.status,
      records: normalized.length,
      receivedCents: 0,
      refundCents: 0,
      knownRetainedCents: 0,
      retainedCents: null,
      issues: 0,
    };
  });
  const references = new Map<string, FinanceRow[]>();
  for (const row of rows) {
    if (row.paymentReference && row.receivedCents > 0) {
      const matching = references.get(row.paymentReference) || [];
      matching.push(row);
      references.set(row.paymentReference, matching);
    }
  }
  for (const matching of references.values())
    if (matching.length > 1)
      for (const row of matching) {
        row.issue = "This payment reference appears on more than one order.";
        row.retainedCents = null;
      }
  for (const source of sources) {
    if (source.status !== "available") continue;
    const selected = rows.filter((row) => row.channel === source.channel);
    source.issues = selected.filter((row) => row.issue).length;
    source.receivedCents = sumCents(
      selected.filter((row) => !row.issue).map((row) => row.receivedCents),
    );
    source.refundCents = sumCents(
      selected.filter((row) => !row.issue).map((row) => row.refundCents),
    );
    source.knownRetainedCents = sumCents(
      selected.map((row) => row.retainedCents ?? 0),
    );
    source.retainedCents = source.issues ? null : source.knownRetainedCents;
  }
  const complete = sources.every(
    (source) => source.status !== "unavailable" && !source.issues,
  );
  const knownRetainedCents = sumCents(
    rows.map((row) => row.retainedCents ?? 0),
  );
  return {
    sources,
    rows,
    complete,
    summary: {
      receivedCents: sumCents(
        rows.filter((row) => !row.issue).map((row) => row.receivedCents),
      ),
      refundCents: sumCents(
        rows.filter((row) => !row.issue).map((row) => row.refundCents),
      ),
      knownRetainedCents,
      retainedCents: complete ? knownRetainedCents : null,
      processingFeeCents: sumCents(
        rows.filter((row) => !row.issue).map((row) => row.processingFeeCents),
      ),
      unpaidInvoiceCents: sumCents(
        rows.filter((row) => !row.issue).map((row) => row.unpaidInvoiceCents),
      ),
      pendingCheckoutCents: sumCents(
        rows.filter((row) => !row.issue).map((row) => row.pendingCheckoutCents),
      ),
      issues: sources.reduce((sum, source) => sum + source.issues, 0),
    },
  };
}

export function financialReportCsv(report: FinancialReport) {
  const money = (value: number | null) =>
    value === null ? "Unavailable" : (value / 100).toFixed(2);
  const quote = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const records: unknown[][] = [
    ["Report", "Payment activity; USD; not net proceeds or bank payouts"],
    ["Scope", report.scope],
    ["Organization", report.event.organizationName],
    ["Event context", report.event.name],
    ["Generated", report.generatedAt],
    [
      "Environment",
      report.sandbox ? "Sandbox / test" : "Configured payment records",
    ],
    [
      "Coverage",
      report.complete
        ? "Available payment sources reconciled"
        : "Incomplete; review missing sources and issues",
    ],
    [],
    ["Payments less refunds USD", money(report.summary.retainedCents)],
    ["Known payments received USD", money(report.summary.receivedCents)],
    ["Known successful refunds USD", money(report.summary.refundCents)],
    [
      "Known recorded processing fees USD",
      money(report.summary.processingFeeCents),
    ],
    [
      "Known unpaid auction invoices USD",
      money(report.summary.unpaidInvoiceCents),
    ],
    ["Known pending checkouts USD", money(report.summary.pendingCheckoutCents)],
    [],
    [
      "Payment source",
      "Availability",
      "Records",
      "Payments received USD",
      "Successful refunds USD",
      "Payments less refunds USD",
    ],
    ...report.sources.map((source) => [
      financeChannelLabels[source.channel],
      source.status,
      source.status === "available" ? source.records : "Unavailable",
      source.status === "available"
        ? money(source.receivedCents)
        : "Unavailable",
      source.status === "available" ? money(source.refundCents) : "Unavailable",
      source.status === "not_applicable"
        ? "Not event-attributed"
        : money(source.retainedCents),
    ]),
    [],
    [
      "Donation commitments (not collected payments)",
      money(report.commitments.donations.amountCents),
    ],
    [
      "Sponsorship commitments (recorded separately)",
      money(report.commitments.sponsorships.commitmentCents),
    ],
    [
      "Sponsorship receipts (manually recorded; excluded from payment totals)",
      money(report.commitments.sponsorships.recordedReceivedCents),
    ],
    [],
    [
      "Record ID",
      "Channel",
      "Status",
      "Order amount USD",
      "Payments received USD",
      "Refunds USD",
      "Payments less refunds USD",
      "Recorded processing fees USD",
      "Unpaid invoice USD",
      "Pending checkout USD",
      "Payment reference",
      "Receipt",
      "Paid at",
      "Created at",
      "Reconciliation issue",
    ],
    ...report.rows.map((row) => [
      row.id,
      financeChannelLabels[row.channel],
      row.status,
      money(row.amountCents),
      money(row.receivedCents),
      money(row.refundCents),
      money(row.retainedCents),
      money(row.processingFeeCents),
      money(row.unpaidInvoiceCents),
      money(row.pendingCheckoutCents),
      row.paymentReference,
      row.receipt,
      row.paidAt,
      row.createdAt,
      row.issue,
    ]),
  ];
  return records.map((row) => row.map(quote).join(",")).join("\r\n");
}
