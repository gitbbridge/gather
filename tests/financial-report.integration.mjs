import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
const root = resolve(import.meta.dirname, "..");
const nativeRequire = createRequire(import.meta.url);
const eventId = "11111111-1111-4111-8111-111111111111";
const secondId = "22222222-2222-4222-8222-222222222222";
const foreignId = "33333333-3333-4333-8333-333333333333";
function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(
    "CREATE TABLE nonprofits(id TEXT PRIMARY KEY,owner TEXT,name TEXT,slug TEXT);CREATE TABLE auctions(id TEXT PRIMARY KEY,owner TEXT,state TEXT,nonprofit_id TEXT);",
  );
  sql
    .prepare("INSERT INTO nonprofits VALUES (?,?,?,?)")
    .run("org-one", "owner-one", "One nonprofit", "one");
  sql
    .prepare("INSERT INTO nonprofits VALUES (?,?,?,?)")
    .run("org-two", "owner-two", "Two nonprofit", "two");
  for (const [id, owner, organization, amount] of [
    [eventId, "owner-one", "org-one", 1000],
    [secondId, "owner-one", "org-one", 2000],
    [foreignId, "owner-two", "org-two", 999999],
  ])
    sql.prepare("INSERT INTO auctions VALUES (?,?,?,?)").run(
      id,
      owner,
      JSON.stringify({
        name: id === eventId ? "Our event" : "Other event",
        donations: [{ amount }],
      }),
      organization,
    );
  const base = {
    currency: "usd",
    processing_fee_cents: 0,
    stripe_payment_intent_id: null,
    receipt_number: null,
    paid_at: null,
    created_at: "2026-12-01T12:00:00Z",
    status: "paid",
    auction_id: eventId,
    organization_id: "org-one",
  };
  const invoice = (id, amount, status = "paid", overrides = {}) => ({
    ...base,
    id,
    status,
    total_due_cents: amount,
    processing_fee_cents: status === "paid" ? 300 : 0,
    paid_at: status === "paid" ? "2026-12-01T12:00:00Z" : null,
    stripe_payment_intent_id: status === "paid" ? `pi_${id}` : null,
    payment_refunds: [],
    auctions: { organization_id: "org-one" },
    ...overrides,
  });
  const ticket = (id, amount, status = "paid", overrides = {}) => ({
    ...base,
    id,
    status,
    total_cents: amount,
    paid_at: status === "paid" ? "2026-12-01T12:00:00Z" : null,
    stripe_payment_intent_id: status === "paid" ? `pi_${id}` : null,
    ticket_refunds: [],
    ...overrides,
  });
  const tables = {
    organizations: [{ id: "org-one" }, { id: "org-two" }],
    auctions: [
      { id: eventId, organization_id: "org-one" },
      { id: secondId, organization_id: "org-one" },
      { id: foreignId, organization_id: "org-two" },
    ],
    winner_invoices: [
      invoice("invoice-paid", 10000, "paid", {
        payment_refunds: [
          { id: "refund-a", amount_cents: 2000, status: "succeeded" },
        ],
      }),
      invoice("invoice-open", 5000, "open"),
      invoice("invoice-failed", 6000, "open", {
        last_payment_status: "failed",
      }),
      invoice("invoice-draft", 4000, "draft"),
      invoice("invoice-foreign", 999999, "paid", {
        auction_id: foreignId,
        auctions: { organization_id: "org-two" },
      }),
    ],
    ticket_orders: [
      ticket("ticket-paid", 5000, "paid", {
        processing_fee_cents: 150,
        ticket_refunds: [
          { id: "refund-t", amount_cents: 1000, status: "succeeded" },
          { id: "refund-pending", amount_cents: 500, status: "pending" },
        ],
      }),
      ticket("ticket-reserved", 2000, "reserved"),
      ticket("ticket-free", 0, "complimentary"),
      ticket("ticket-second", 7000, "paid", { auction_id: secondId }),
    ],
    direct_offer_orders: [
      {
        ...base,
        id: "direct-paid",
        gross_cents: 20000,
        processing_fee_cents: 600,
        paid_at: "2026-12-01T12:00:00Z",
        stripe_payment_intent_id: "pi_direct",
        direct_offer_refunds: [],
      },
    ],
    event_sponsors: [
      {
        id: "sponsor-one",
        organization_id: "org-one",
        auction_id: eventId,
        commitment_cents: 100000,
        amount_received_cents: 50000,
      },
      {
        id: "sponsor-two",
        organization_id: "org-one",
        auction_id: secondId,
        commitment_cents: 20000,
        amount_received_cents: 10000,
      },
    ],
  };
  const state = {
    user: { userId: "owner-one" },
    limited: false,
    errorTables: new Set(),
    clientError: false,
    pageCap: 500,
    missingCounts: false,
    queries: [],
  };
  class Query {
    constructor(table) {
      this.table = table;
      this.filters = [];
      this.start = 0;
      this.end = Infinity;
      this.selection = "";
    }
    select(fields) {
      this.selection = fields;
      return this;
    }
    eq(field, value) {
      this.filters.push([field, value]);
      return this;
    }
    order() {
      return this;
    }
    range(start, end) {
      this.start = start;
      this.end = end;
      return this;
    }
    async result(single = false) {
      state.queries.push({
        table: this.table,
        filters: this.filters,
        start: this.start,
        end: this.end,
        selection: this.selection,
      });
      if (state.errorTables.has(this.table))
        return {
          data: null,
          error: { message: "Sensitive fixture provider failure" },
        };
      const refundParents = {
        payment_refunds: ["winner_invoices", "payment_refunds", "invoice_id"],
        ticket_refunds: ["ticket_orders", "ticket_refunds", "order_id"],
        direct_offer_refunds: [
          "direct_offer_orders",
          "direct_offer_refunds",
          "order_id",
        ],
      };
      const definition = refundParents[this.table];
      const supplied = definition
        ? tables[definition[0]].flatMap((parent) =>
            (parent[definition[1]] || []).map((refund) => ({
              ...refund,
              [definition[2]]: parent.id,
              [definition[0]]: {
                auction_id: parent.auction_id,
                organization_id: parent.organization_id,
                auctions: parent.auctions,
              },
            })),
          )
        : tables[this.table] || [];
      const uniqueSupplied = definition
        ? [...new Map(supplied.map((row) => [row.id, row])).values()]
        : supplied;
      let rows = uniqueSupplied
        .filter((row) =>
          this.filters.every(
            ([field, value]) =>
              field.split(".").reduce((target, key) => target?.[key], row) ===
              value,
          ),
        )
        .sort((a, b) => a.id.localeCompare(b.id));
      const count = rows.length;
      rows = rows.slice(
        this.start,
        this.end === Infinity
          ? undefined
          : Math.min(this.end + 1, this.start + state.pageCap),
      );
      return {
        data: single ? rows[0] || null : rows,
        error: null,
        count: state.missingCounts ? null : count,
      };
    }
    maybeSingle() {
      return this.result(true);
    }
    then(resolve, reject) {
      return this.result().then(resolve, reject);
    }
  }
  const db = {
    prepare: (text) => ({
      bind: (...values) => ({
        first: async () => sql.prepare(text).get(...values) || null,
        all: async () => ({ results: sql.prepare(text).all(...values) }),
      }),
    }),
  };
  const mocks = {
    "lib/auth": { getAppUser: async () => state.user },
    "lib/platform-admin": { isPlatformAdmin: () => false },
    "lib/nonprofits": {
      database: () => db,
      nonprofitById: async (id) =>
        sql.prepare("SELECT * FROM nonprofits WHERE id=?").get(id) || null,
    },
    "lib/supabase/admin": {
      createSupabaseAdminClient: () => {
        if (state.clientError) throw Error("Missing private provider secret");
        return { from: (table) => new Query(table) };
      },
    },
    "lib/security/rate-limit": {
      rateLimitResponse: async () =>
        state.limited
          ? Response.json({ error: "Limited" }, { status: 429 })
          : null,
    },
  };
  const cache = new Map();
  function load(filename) {
    const full = resolve(root, filename);
    const relative = full
      .slice(root.length + 1)
      .replaceAll("\\", "/")
      .replace(/\.ts$/, "");
    if (mocks[relative]) return mocks[relative];
    if (cache.has(full)) return cache.get(full).exports;
    const loadedModule = { exports: {} };
    cache.set(full, loadedModule);
    const output = ts.transpileModule(readFileSync(full, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText;
    const requireLocal = (name) =>
      name.startsWith("@/")
        ? load(name.slice(2) + ".ts")
        : name.startsWith(".")
          ? load(resolve(dirname(full), name + ".ts"))
          : nativeRequire(name);
    new Function("require", "module", "exports", "process", output)(
      requireLocal,
      loadedModule,
      loadedModule.exports,
      { env: { GATHER_ENVIRONMENT: "staging" } },
    );
    return loadedModule.exports;
  }
  const route = load("app/api/financial-report/route.ts");
  const get = async (query = "") => {
    const response = await route.GET(
      new Request(
        `https://sandbox.example.org/api/financial-report?auction=${eventId}&${query}`,
      ),
    );
    return {
      status: response.status,
      headers: response.headers,
      body: response.headers.get("content-type")?.includes("text/csv")
        ? await response.text()
        : await response.json(),
    };
  };
  return { sql, tables, state, load, get, route, invoice, ticket };
}

test("event report totals only paid records and succeeded refunds, with commitments kept separate", async () => {
  const f = fixture();
  const result = await f.get();
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const report = result.body;
  assert.equal(report.complete, true);
  assert.equal(report.summary.receivedCents, 15000);
  assert.equal(report.summary.refundCents, 3000);
  assert.equal(report.summary.retainedCents, 12000);
  assert.equal(report.summary.processingFeeCents, 450);
  assert.equal(report.summary.unpaidInvoiceCents, 11000);
  assert.equal(report.summary.pendingCheckoutCents, 2000);
  assert.equal(report.commitments.donations.amountCents, 1000);
  assert.equal(report.commitments.sponsorships.recordedReceivedCents, 50000);
  assert.equal(
    report.sources.find((row) => row.channel === "direct_offers").status,
    "not_applicable",
  );
  assert.ok(
    !f.state.queries.some((query) => query.table === "direct_offer_orders"),
  );
  assert.match(result.headers.get("cache-control"), /private, no-store/);
  assert.equal(report.sandbox, true);
});
test("organization scope aggregates its events and direct offers without leaking another organization", async () => {
  const f = fixture();
  const result = await f.get("scope=organization");
  assert.equal(result.status, 200);
  assert.equal(result.body.summary.retainedCents, 39000);
  assert.equal(result.body.commitments.donations.amountCents, 3000);
  assert.equal(result.body.commitments.sponsorships.commitmentCents, 120000);
  assert.ok(!result.body.rows.some((row) => row.id === "invoice-foreign"));
  for (const query of f.state.queries.filter((query) =>
    [
      "winner_invoices",
      "ticket_orders",
      "direct_offer_orders",
      "event_sponsors",
    ].includes(query.table),
  ))
    assert.ok(
      query.filters.some(
        ([field, value]) =>
          field.endsWith("organization_id") && value === "org-one",
      ),
    );
});
test("authentication, event ownership, organization ownership and rate limits protect every report", async () => {
  const f = fixture();
  f.state.user = null;
  assert.equal((await f.get()).status, 401);
  f.state.user = { userId: "owner-two" };
  assert.equal((await f.get()).status, 403);
  assert.equal(f.state.queries.length, 0);
  f.state.user = { userId: "owner-one" };
  f.state.limited = true;
  assert.equal((await f.get()).status, 429);
  f.state.limited = false;
  f.sql
    .prepare("UPDATE auctions SET nonprofit_id=? WHERE id=?")
    .run("org-two", eventId);
  assert.equal((await f.get("scope=organization")).status, 403);
  assert.equal((await f.get("scope=invalid")).status, 400);
});
test("an unavailable source or missing mirrored event never becomes a complete zero balance", async () => {
  const f = fixture();
  f.state.errorTables.add("ticket_orders");
  let report = (await f.get()).body;
  assert.equal(report.complete, false);
  assert.equal(report.summary.retainedCents, null);
  assert.equal(report.summary.knownRetainedCents, 8000);
  assert.equal(
    report.sources.find((row) => row.channel === "tickets").status,
    "unavailable",
  );
  assert.ok(!JSON.stringify(report).includes("Sensitive fixture"));
  f.state.errorTables.clear();
  f.tables.auctions = [];
  report = (await f.get()).body;
  assert.equal(report.complete, false);
  assert.equal(report.summary.retainedCents, null);
  assert.equal(
    report.sources.find((row) => row.channel === "auction").status,
    "unavailable",
  );
});
test("duplicate records and duplicate refund deliveries are counted once, while duplicate charge references need reconciliation", async () => {
  const f = fixture();
  f.tables.winner_invoices[0].payment_refunds.push(
    structuredClone(f.tables.winner_invoices[0].payment_refunds[0]),
  );
  assert.equal((await f.get()).body.summary.retainedCents, 12000);
  const { financialTotals } = f.load("lib/financial-report.ts");
  const sample = {
    id: "one",
    status: "paid",
    currency: "usd",
    amountCents: 100,
    processingFeeCents: 0,
    paymentReference: "pi_single",
    receipt: null,
    paidAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    refunds: [],
  };
  assert.equal(
    financialTotals([
      { channel: "auction", status: "available", records: [sample, sample] },
    ]).summary.retainedCents,
    100,
  );
  f.tables.ticket_orders[0].stripe_payment_intent_id = "pi_invoice-paid";
  const report = (await f.get()).body;
  assert.equal(report.complete, false);
  assert.equal(report.summary.retainedCents, null);
  assert.equal(report.summary.receivedCents, 0);
  assert.equal(report.summary.knownRetainedCents, 0);
  assert.equal(report.rows.filter((row) => row.issue).length, 2);
});
test("missing refund evidence, mismatched refunds and unsupported currency cannot produce confident totals", async () => {
  const f = fixture();
  f.tables.winner_invoices[0].status = "refunded";
  f.tables.winner_invoices[0].payment_refunds = [];
  let report = (await f.get()).body;
  assert.equal(report.summary.retainedCents, null);
  assert.match(
    report.rows.find((row) => row.id === "invoice-paid").issue,
    /refund/i,
  );
  f.tables.winner_invoices[0].status = "paid";
  f.tables.winner_invoices[0].payment_refunds = [
    { id: "too-large", amount_cents: 11000, status: "succeeded" },
  ];
  report = (await f.get()).body;
  assert.equal(report.summary.retainedCents, null);
  f.tables.winner_invoices[0].currency = "eur";
  report = (await f.get()).body;
  assert.equal(
    report.sources.find((row) => row.channel === "auction").status,
    "unavailable",
  );
});
test("pagination reads beyond the first provider page and retains event filters on every page", async () => {
  const f = fixture();
  f.tables.ticket_orders = Array.from({ length: 501 }, (_, i) =>
    f.ticket(`ticket-${String(i).padStart(4, "0")}`, 100),
  );
  const report = (await f.get()).body;
  assert.equal(
    report.sources.find((row) => row.channel === "tickets").records,
    501,
  );
  assert.equal(report.summary.retainedCents, 58100);
  const pages = f.state.queries.filter(
    (query) => query.table === "ticket_orders",
  );
  assert.deepEqual(
    pages.map((query) => query.start),
    [0, 500],
  );
  assert.ok(
    pages.every((query) =>
      query.filters.some(
        ([field, value]) => field === "auction_id" && value === eventId,
      ),
    ),
  );
});
test("a source above the safety cap is unavailable instead of silently truncated", async () => {
  const f = fixture();
  f.tables.ticket_orders = Array.from({ length: 10001 }, (_, i) =>
    f.ticket(`ticket-${String(i).padStart(5, "0")}`, 100),
  );
  const report = (await f.get()).body;
  assert.equal(
    report.sources.find((row) => row.channel === "tickets").status,
    "unavailable",
  );
  assert.equal(report.summary.retainedCents, null);
});
test("summary responses omit transaction details and CSV preserves coverage while neutralizing formulas", async () => {
  const f = fixture();
  let report = (await f.get("view=summary")).body;
  assert.deepEqual(report.rows, []);
  assert.equal(
    report.sources.find((row) => row.channel === "auction").records,
    4,
  );
  f.sql
    .prepare("UPDATE auctions SET state=? WHERE id=?")
    .run(JSON.stringify({ name: '=HYPERLINK("bad")', donations: [] }), eventId);
  f.tables.ticket_orders[0].receipt_number = "+COMMAND";
  const result = await f.get("format=csv");
  assert.equal(result.status, 200);
  assert.match(result.headers.get("content-disposition"), /attachment/);
  assert.match(result.body, /'=HYPERLINK/);
  assert.match(result.body, /'\+COMMAND/);
  assert.match(result.body, /not net proceeds or bank payouts/);
  f.state.errorTables.add("ticket_orders");
  assert.match((await f.get("format=csv")).body, /Incomplete/);
});
test("missing provider credentials and malformed money retain unavailable status without exposing secrets", async () => {
  const f = fixture();
  f.state.clientError = true;
  let report = (await f.get()).body;
  assert.equal(report.summary.retainedCents, null);
  assert.equal(report.commitments.donations.amountCents, 1000);
  assert.ok(!JSON.stringify(report).includes("private provider secret"));
  f.state.clientError = false;
  f.tables.ticket_orders[0].total_cents = null;
  report = (await f.get()).body;
  assert.equal(
    report.sources.find((row) => row.channel === "tickets").status,
    "unavailable",
  );
});
test("reading reports does not modify stored auction, donation or payment records", async () => {
  const f = fixture();
  const before = JSON.stringify(f.tables);
  const events = f.sql.prepare("SELECT * FROM auctions ORDER BY id").all();
  await f.get();
  await f.get("scope=organization");
  assert.equal(JSON.stringify(f.tables), before);
  assert.deepEqual(
    f.sql.prepare("SELECT * FROM auctions ORDER BY id").all(),
    events,
  );
});

test("exact counts support smaller provider page limits and reject unverified source coverage", async () => {
  const f = fixture();
  f.state.pageCap = 200;
  f.tables.ticket_orders = Array.from({ length: 501 }, (_, i) =>
    f.ticket(`ticket-${String(i).padStart(4, "0")}`, 100),
  );
  let report = (await f.get()).body;
  assert.equal(
    report.sources.find((row) => row.channel === "tickets").records,
    501,
  );
  assert.equal(report.complete, true);
  assert.deepEqual(
    f.state.queries
      .filter((query) => query.table === "ticket_orders")
      .map((query) => query.start),
    [0, 200, 400],
  );
  f.state.missingCounts = true;
  report = (await f.get()).body;
  assert.equal(report.complete, false);
  assert.equal(report.summary.retainedCents, null);
});

test("refund collections are independently paginated and refund-source failures suppress totals", async () => {
  const f = fixture();
  f.state.pageCap = 200;
  f.tables.winner_invoices[0].payment_refunds = Array.from(
    { length: 501 },
    (_, i) => ({
      id: `refund-${String(i).padStart(4, "0")}`,
      amount_cents: 1,
      status: "succeeded",
    }),
  );
  const report = (await f.get()).body;
  assert.equal(report.summary.refundCents, 1501);
  assert.equal(report.summary.retainedCents, 13499);
  assert.deepEqual(
    f.state.queries
      .filter((query) => query.table === "payment_refunds")
      .map((query) => query.start),
    [0, 200, 400],
  );
  f.state.errorTables.add("payment_refunds");
  const failed = (await f.get()).body;
  assert.equal(failed.summary.retainedCents, null);
  assert.equal(
    failed.sources.find((source) => source.channel === "auction").status,
    "unavailable",
  );
});
