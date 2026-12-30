import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";

const root = resolve(import.meta.dirname, "..");
const nativeRequire = createRequire(import.meta.url);
const admin = {
  userId: "admin",
  email: "admin@example.org",
  provider: "supabase",
};
const vendor = {
  userId: "vendor-one",
  email: "vendor@example.org",
  provider: "supabase",
};
const nonprofit = {
  userId: "organizer-one",
  email: "organizer@example.org",
  provider: "supabase",
};

function fixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  sqlite.exec(`CREATE TABLE nonprofits(id TEXT PRIMARY KEY,owner TEXT,name TEXT,slug TEXT);
    CREATE TABLE auctions(id TEXT PRIMARY KEY,owner TEXT,nonprofit_id TEXT,state TEXT,version INTEGER DEFAULT 0);
    CREATE TABLE security_rate_limits(key TEXT PRIMARY KEY,request_count INTEGER,reset_at INTEGER,updated_at INTEGER);`);
  sqlite.exec(
    readFileSync(resolve(root, "drizzle/0015_illegal_mach_iv.sql"), "utf8"),
  );
  sqlite.exec(
    readFileSync(resolve(root, "drizzle/0016_supplier_photo_jobs.sql"), "utf8"),
  );
  sqlite.exec(
    readFileSync(
      resolve(root, "drizzle/0019_image_attempt_allowances.sql"),
      "utf8",
    ),
  );
  sqlite.exec(
    readFileSync(resolve(root, "drizzle/0020_ai_usage_controls.sql"), "utf8"),
  );
  class Prepared {
    constructor(sql, params = []) {
      this.sql = sql;
      this.params = params;
    }
    bind(...params) {
      return new Prepared(this.sql, params);
    }
    execute() {
      const result = sqlite.prepare(this.sql).run(...this.params);
      return { success: true, meta: { changes: Number(result.changes) } };
    }
    async first() {
      return sqlite.prepare(this.sql).get(...this.params) || null;
    }
    async all() {
      return { results: sqlite.prepare(this.sql).all(...this.params) };
    }
    async run() {
      return this.execute();
    }
  }
  const db = {
    prepare: (sql) => new Prepared(sql),
    batch: async (statements) => {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const state = {
    user: null,
    verified: true,
    ledger: [],
    emails: [],
    stripeSession: { status: "open", payment_status: "unpaid" },
    stripeIntent: { latest_charge: null },
    storageUploads: [],
    blobs: new Map(),
    providerCalls: [],
    providerError: false,
    storageError: null,
    emailError: false,
    invitations: [],
  };
  const profile = {
    name: "Supplier One",
    biography: "Authorized partner biography",
    website: "https://supplier.example.org",
    logo: "",
    images: [],
    designation: "",
    contactEmail: vendor.email,
    accountingEmail: "",
    publicConsent: true,
    rightsReference: "supplier signed permission",
    publication: "approved",
    selfPublish: true,
    jewelryApprovalReference: "",
  };
  for (const supplierId of ["supplier-one", "supplier-two"])
    sqlite
      .prepare(
        "INSERT INTO suppliers(id,slug,kind,status,profile,created_at,updated_at) VALUES (?,?,?,'active',?,1,1)",
      )
      .run(supplierId, supplierId, "external", JSON.stringify(profile));
  sqlite
    .prepare(
      "INSERT INTO supplier_members(supplier_id,user_id,role,created_at) VALUES (?,?,?,1)",
    )
    .run("supplier-one", vendor.userId, "owner");
  sqlite
    .prepare("INSERT INTO nonprofits VALUES (?,?,?,?)")
    .run("nonprofit-one", nonprofit.userId, "Nonprofit One", "nonprofit-one");
  sqlite
    .prepare("INSERT INTO nonprofits VALUES (?,?,?,?)")
    .run("nonprofit-two", "organizer-two", "Nonprofit Two", "nonprofit-two");
  const auction = {
    name: "Fixture auction",
    organization: "Nonprofit One",
    starts: Date.now() - 1000,
    ends: Date.now() + 86400000,
    items: [],
    feePolicy: { organizerPercent: 0 },
  };
  sqlite
    .prepare("INSERT INTO auctions VALUES (?,?,?,?,0)")
    .run(
      "auction-one",
      nonprofit.userId,
      "nonprofit-one",
      JSON.stringify(auction),
    );
  const terms = {
    version: "Signed fixture v1",
    agreementReference: "signed-fixture-agreement",
    approved: true,
    arrangement: "physical_consignment",
    fulfillment: "Return unsold packages to the supplier",
    leadDays: 0,
    returnDays: 7,
    outboundPayer: "supplier",
    returnPayer: "nonprofit",
    damagePolicy: "Review exceptions; no automatic charge",
    cancellationPolicy: "Supplier authorization required",
    paymentTerms: "Pay within 14 days of settlement",
    paymentDays: 14,
    shippingCents: 0,
    shippingChargeBasis: "on_sale",
    paymentMethods: ["check", "card", "ach", "external"],
    checkPayee: "Supplier One",
    checkAddress: "Fixture mailing address",
    settlementBasis: "paid_sales",
    currency: "usd",
  };
  sqlite
    .prepare("INSERT INTO supplier_terms VALUES (?,?,?,?,1)")
    .run("terms-one", "supplier-one", JSON.stringify(terms), "admin");
  const product = {
    sku: "FIXTURE-1",
    title: "Auction product",
    category: "Merchandise",
    description: "Public product description",
    collectionId: null,
    images: ["https://images.example.org/product.jpg"],
    imageRights: "supplier permission",
    type: "physical",
    packageComposition: "",
    packageUnits: 1,
    auctionType: "both",
    publicValueCents: null,
    publicValueApproved: false,
    nonprofitCostCents: 123456,
    acquisitionCostCents: 234567,
    procurementCostCents: null,
    termsId: "terms-one",
    fulfillmentOwnerId: "supplier-one",
    status: "active",
    approved: true,
    availableFrom: null,
    availableUntil: null,
    blackoutDates: [],
    location: "private stock room",
    offer: null,
  };
  sqlite
    .prepare(
      "INSERT INTO catalogue_products(id,supplier_id,sku,body,available,created_at,updated_at) VALUES (?,?,?,?,?,1,1)",
    )
    .run(
      "product-one",
      "supplier-one",
      product.sku,
      JSON.stringify(product),
      1,
    );
  const supabase = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              verification_status: state.verified ? "verified" : "unverified",
            },
            error: null,
          }),
        }),
      }),
      update: () => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => ({
              data: { id: "nonprofit-one" },
              error: null,
            }),
          }),
        }),
      }),
    }),
    auth: {
      admin: {
        inviteUserByEmail: async (email, options) => {
          state.invitations.push({ email, ...options });
          return { error: null };
        },
      },
    },
    storage: {
      from: (bucket) => ({
        upload: async (...args) => {
          state.storageUploads.push(args);
          if (!state.storageError)
            state.blobs.set(`${bucket}/${args[0]}`, new Blob([args[1]]));
          return { error: state.storageError };
        },
        download: async (path) => ({
          data: state.blobs.get(`${bucket}/${path}`) || null,
          error: null,
        }),
        createSignedUrl: async (path) => ({
          data: { signedUrl: `https://storage.example.org/private/${path}` },
          error: null,
        }),
        remove: async () => ({ error: null }),
        getPublicUrl: (path) => ({
          data: { publicUrl: `https://storage.example.org/${path}` },
        }),
      }),
    },
  };
  const stripeClient = {
    checkout: {
      sessions: {
        retrieve: async () => state.stripeSession,
        create: async () => ({
          id: "cs_test_supplier",
          url: "https://checkout.stripe.com/test",
        }),
      },
    },
    paymentIntents: { retrieve: async () => state.stripeIntent },
    charges: {
      retrieve: async () => ({ amount: 123456, amount_refunded: 123456 }),
    },
    accounts: {
      retrieve: async () => ({
        charges_enabled: true,
        details_submitted: true,
        capabilities: { us_bank_account_ach_payments: "active" },
      }),
    },
  };
  const mocks = {
    "lib/auth": { getAppUser: async () => state.user },
    "lib/platform-admin": {
      isPlatformAdmin: (user) => user?.userId === admin.userId,
    },
    "lib/nonprofits": {
      database: () => db,
      nonprofitById: async (id) =>
        sqlite.prepare("SELECT * FROM nonprofits WHERE id=?").get(id),
    },
    "lib/supabase/admin": { createSupabaseAdminClient: () => supabase },
    "lib/supabase/settlement": {
      loadEventSettlement: async () => ({ ledger: state.ledger }),
    },
    "lib/stripe": { stripe: () => stripeClient, stripeLivemode: () => false },
    "lib/email/resend": {
      sendEmail: async (input) => {
        if (state.emailError) throw Error("Fixture delivery failure");
        state.emails.push(input);
        return { id: "test-email" };
      },
    },
    "lib/security/rate-limit": {
      trustedMutationOrigin: (request) =>
        request.headers.get("origin") === new URL(request.url).origin,
      rateLimitResponse: async () => null,
    },
  };
  const env = {
    APP_URL: "https://sandbox.example.org",
    PLATFORM_ADMIN_EMAILS: admin.email,
    OPENAI_API_KEY: "fixture-only-key",
  };
  const providerFetch = async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/images/edits");
    state.providerCalls.push(JSON.parse(options.body));
    if (state.providerError) throw Error("Fixture interrupted request");
    return Response.json(
      {
        data: [
          {
            b64_json:
              "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII=",
          },
        ],
        usage: { total_tokens: 10 },
      },
      { headers: { "x-request-id": "req-fixture" } },
    );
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
    if (full.endsWith(".json")) return JSON.parse(readFileSync(full, "utf8"));
    const loadedModule = { exports: {} };
    cache.set(full, loadedModule);
    const output = ts.transpileModule(readFileSync(full, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        resolveJsonModule: true,
      },
    }).outputText;
    const requireLocal = (name) => {
      if (name.startsWith("@/"))
        return load(name.slice(2) + (name.endsWith(".json") ? "" : ".ts"));
      if (name.startsWith("."))
        return load(
          resolve(
            dirname(full),
            name +
              (name.endsWith(".ts") || name.endsWith(".json") ? "" : ".ts"),
          ),
        );
      return nativeRequire(name);
    };
    new Function("require", "module", "exports", "process", "fetch", output)(
      requireLocal,
      loadedModule,
      loadedModule.exports,
      { env },
      providerFetch,
    );
    return loadedModule.exports;
  }
  const route = load("app/api/marketplace/route.ts");
  const post = async (action, data, extra = {}) => {
    const response = await route.POST(
      new Request("https://sandbox.example.org/api/marketplace", {
        method: "POST",
        headers: {
          origin: "https://sandbox.example.org",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action,
          key: crypto.randomUUID(),
          supplierId: "supplier-one",
          data,
          ...extra,
        }),
      }),
    );
    return { status: response.status, body: await response.json() };
  };
  const get = async (query) => {
    const response = await route.GET(
      new Request(`https://sandbox.example.org/api/marketplace?${query}`),
    );
    return { status: response.status, body: await response.json() };
  };
  const grant = () =>
    sqlite.exec(
      "INSERT INTO supplier_pricing_access VALUES ('supplier-one','nonprofit-one',1,'approved','express interest','admin',1)",
    );
  const request = () =>
    post("reserve", {
      productId: "product-one",
      nonprofitId: "nonprofit-one",
      auctionId: "auction-one",
      quantity: 1,
      eventDate: new Date(Date.now() + 86400000).toISOString(),
      shipTo: "Fixture shipping address",
      acceptTermsId: "terms-one",
      acceptRevision: 1,
    });
  return {
    sqlite,
    env,
    state,
    product,
    terms,
    load,
    post,
    get,
    grant,
    request,
    route,
  };
}

test("public catalogue explicitly excludes source costs and nonprofit prices", async () => {
  const f = fixture();
  const result = await f.get("");
  assert.equal(result.status, 200);
  assert.equal(result.body.products.length, 1);
  const serialized = JSON.stringify(result.body);
  for (const value of [
    "123456",
    "234567",
    "acquisitionCostCents",
    "procurementCostCents",
    "nonprofitCostCents",
    "private stock room",
  ])
    assert.ok(!serialized.includes(value), value);
});
test("pricing requires both interest approval and live nonprofit verification", async () => {
  const f = fixture();
  f.state.user = nonprofit;
  assert.equal(
    (await f.get("nonprofit=nonprofit-one")).body.products[0]
      .nonprofitCostCents,
    undefined,
  );
  f.grant();
  f.state.verified = false;
  assert.equal(
    (await f.get("nonprofit=nonprofit-one")).body.products[0]
      .nonprofitCostCents,
    undefined,
  );
  f.state.verified = true;
  assert.equal(
    (await f.get("nonprofit=nonprofit-one")).body.products[0]
      .nonprofitCostCents,
    123456,
  );
  f.sqlite.exec("UPDATE supplier_pricing_access SET status='revoked'");
  assert.equal(
    (await f.get("scope=offer&product=product-one&nonprofit=nonprofit-one"))
      .status,
    403,
  );
});
test("supplier and nonprofit portal queries deny cross-organization access", async () => {
  const f = fixture();
  f.state.user = vendor;
  assert.equal((await f.get("scope=portal&supplier=supplier-two")).status, 403);
  f.state.user = nonprofit;
  assert.equal(
    (await f.get("scope=portal&nonprofit=nonprofit-two")).status,
    403,
  );
});
test("supplier cannot write another catalogue or set Gather procurement costs", async () => {
  const f = fixture();
  f.state.user = vendor;
  assert.equal(
    (
      await f.post("save_product", f.product, {
        supplierId: "supplier-two",
        id: "product-one",
        revision: 1,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.post(
        "save_product",
        { ...f.product, procurementCostCents: 54321 },
        { id: "product-one", revision: 1 },
      )
    ).status,
    400,
  );
});
test("untrusted origins and unauthenticated private mutations are denied", async () => {
  const f = fixture();
  assert.equal((await f.post("initialize", {})).status, 401);
  const response = await f.route.POST(
    new Request("https://sandbox.example.org/api/marketplace", {
      method: "POST",
      headers: { origin: "https://evil.example.org" },
      body: "{}",
    }),
  );
  assert.equal(response.status, 403);
});
test("a confirmed reservation snapshots terms and competing confirmations cannot oversell", async () => {
  const f = fixture();
  f.state.user = nonprofit;
  f.grant();
  const first = await f.request();
  const second = await f.request();
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  f.state.user = vendor;
  const results = await Promise.all([
    f.post(
      "transition",
      { operation: "confirm" },
      { id: first.body.id, revision: 1 },
    ),
    f.post(
      "transition",
      { operation: "confirm" },
      { id: second.body.id, revision: 1 },
    ),
  ]);
  assert.equal(results.filter((result) => result.status === 200).length, 1);
  assert.equal(
    f.sqlite.prepare("SELECT available FROM catalogue_products").get()
      .available,
    0,
  );
  const accepted = JSON.parse(
    f.sqlite
      .prepare(
        "SELECT details FROM supplier_reservations WHERE status='reserved'",
      )
      .get().details,
  ).accepted;
  assert.equal(accepted.product.nonprofitCostCents, 123456);
  assert.equal("procurementCostCents" in accepted.product, false);
  assert.equal("acquisitionCostCents" in accepted.product, false);
  const current = f.sqlite
    .prepare("SELECT revision FROM catalogue_products")
    .get().revision;
  const update = await f.post(
    "save_product",
    { ...f.product, nonprofitCostCents: 999999 },
    { id: "product-one", revision: current },
  );
  assert.equal(update.status, 200);
  assert.equal(
    JSON.parse(
      f.sqlite
        .prepare(
          "SELECT details FROM supplier_reservations WHERE status='reserved'",
        )
        .get().details,
    ).accepted.product.nonprofitCostCents,
    123456,
  );
});
test("accepted supplier terms integrate into existing auction drafts without private fields", async () => {
  const f = fixture();
  f.state.user = nonprofit;
  f.grant();
  const reservation = await f.request();
  f.state.user = vendor;
  assert.equal(
    (
      await f.post(
        "transition",
        { operation: "confirm" },
        { id: reservation.body.id, revision: 1 },
      )
    ).status,
    200,
  );
  f.state.user = nonprofit;
  const result = await f.post(
    "integrate",
    {
      startingBidCents: 1500,
      incrementCents: 100,
      publicValueCents: 5000,
      auctionType: "silent",
    },
    { id: reservation.body.id },
  );
  assert.equal(result.status, 200);
  const retry = await f.post(
    "integrate",
    {
      startingBidCents: 1500,
      incrementCents: 100,
      publicValueCents: 5000,
      auctionType: "silent",
    },
    { id: reservation.body.id },
  );
  assert.equal(retry.body.duplicate, true);
  const auction = JSON.parse(
    f.sqlite.prepare("SELECT state FROM auctions").get().state,
  );
  assert.equal(auction.items.length, 1);
  assert.equal(auction.items[0].start, 1500);
  assert.equal(auction.items[0].isPublished, false);
  assert.ok(!JSON.stringify(auction).includes("123456"));
  assert.ok(!JSON.stringify(auction).includes("terms-one"));
  assert.ok(!JSON.stringify(auction).includes("product-one"));
});
test("unpaid auction winners cannot generate a payable supplier invoice", async () => {
  const f = fixture();
  f.state.user = nonprofit;
  f.grant();
  const result = await f.request();
  f.state.user = vendor;
  await f.post(
    "transition",
    { operation: "confirm" },
    { id: result.body.id, revision: 1 },
  );
  f.state.user = nonprofit;
  const integrated = await f.post(
    "integrate",
    {
      startingBidCents: 1500,
      incrementCents: 100,
      publicValueCents: 5000,
      auctionType: "silent",
    },
    { id: result.body.id },
  );
  const itemId = integrated.body.itemIds[0];
  const auction = JSON.parse(
    f.sqlite.prepare("SELECT state FROM auctions").get().state,
  );
  auction.items[0].ends = 1;
  auction.items[0].leader = "winner";
  f.sqlite.prepare("UPDATE auctions SET state=?").run(JSON.stringify(auction));
  f.state.ledger = [{ itemId, paymentStatus: "Unpaid" }];
  assert.equal(
    (await f.post("reconcile", {}, { id: result.body.id })).status,
    409,
  );
  assert.equal(
    f.sqlite.prepare("SELECT COUNT(*) AS n FROM supplier_settlements").get().n,
    0,
  );
  f.state.ledger = [{ itemId, paymentStatus: "Paid" }];
  assert.equal(
    (await f.post("reconcile", {}, { id: result.body.id })).status,
    200,
  );
  assert.equal(
    (await f.post("reconcile", {}, { id: result.body.id })).body.duplicate,
    true,
  );
  assert.equal(
    f.sqlite.prepare("SELECT COUNT(*) AS n FROM supplier_settlements").get().n,
    1,
  );
});
test("unsold consignments create no merchandise debt and require inspected returns", async () => {
  const f = fixture();
  f.state.user = nonprofit;
  f.grant();
  const reservation = await f.request();
  f.state.user = vendor;
  await f.post(
    "transition",
    { operation: "confirm" },
    { id: reservation.body.id, revision: 1 },
  );
  f.state.user = nonprofit;
  await f.post(
    "integrate",
    {
      startingBidCents: 1500,
      incrementCents: 100,
      publicValueCents: 5000,
      auctionType: "silent",
    },
    { id: reservation.body.id },
  );
  const auction = JSON.parse(
    f.sqlite.prepare("SELECT state FROM auctions").get().state,
  );
  auction.items[0].ends = 1;
  f.sqlite.prepare("UPDATE auctions SET state=?").run(JSON.stringify(auction));
  await f.post("reconcile", {}, { id: reservation.body.id });
  assert.equal(
    f.sqlite.prepare("SELECT total_cents FROM supplier_settlements").get()
      .total_cents,
    0,
  );
  f.state.user = vendor;
  assert.equal(
    (
      await f.post(
        "transition",
        { operation: "close", restockQuantity: 1 },
        { id: reservation.body.id, revision: 2 },
      )
    ).status,
    400,
  );
  assert.equal(
    f.sqlite.prepare("SELECT available FROM catalogue_products").get()
      .available,
    0,
  );
});
test("paper-check clearance requires payee verification and prevents duplicate payments", async () => {
  const f = fixture();
  const body = {
    title: "Fixture",
    quantity: 1,
    unitCents: 123456,
    shippingCents: 0,
    totalCents: 123456,
    currency: "usd",
    dueAt: new Date().toISOString(),
    terms: f.terms,
    outcomes: [],
    acceptedRevision: 1,
    agreementReference: "signed",
  };
  f.sqlite
    .prepare(
      "INSERT INTO supplier_reservations(id,request_key,supplier_id,product_id,nonprofit_id,auction_id,quantity,status,details,created_at,updated_at) VALUES ('res','res-key','supplier-one','product-one','nonprofit-one','auction-one',1,'requested','{}',1,1)",
    )
    .run();
  f.sqlite
    .prepare(
      "INSERT INTO supplier_settlements(id,reservation_id,supplier_id,nonprofit_id,body,total_cents,status,created_at,updated_at) VALUES ('settle','res','supplier-one','nonprofit-one',?,123456,'due',1,1)",
    )
    .run(JSON.stringify(body));
  f.state.user = nonprofit;
  const result = await f.post(
    "settlement",
    {
      operation: "record_check",
      reference: "101",
      reason: "Agreed check payment",
    },
    { id: "settle" },
  );
  assert.equal(result.status, 200);
  const paymentId = result.body.id;
  assert.equal(
    (
      await f.post(
        "settlement",
        {
          operation: "cleared",
          paymentId,
          reference: "101",
          reason: "Claim clearance",
        },
        { id: "settle" },
      )
    ).status,
    403,
  );
  assert.notEqual(
    (
      await f.post(
        "settlement",
        { operation: "record_check", reference: "102", reason: "Duplicate" },
        { id: "settle" },
      )
    ).status,
    200,
  );
  f.state.user = vendor;
  assert.equal(
    (
      await f.post(
        "settlement",
        {
          operation: "received",
          paymentId,
          reference: "101",
          reason: "Payee received check",
        },
        { id: "settle" },
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await f.post(
        "settlement",
        {
          operation: "cleared",
          paymentId,
          reference: "101",
          reason: "Payee verified bank clearance",
        },
        { id: "settle" },
      )
    ).status,
    200,
  );
  assert.equal(
    f.sqlite
      .prepare("SELECT status FROM supplier_settlements WHERE id='settle'")
      .get().status,
    "paid",
  );
});
test("bulk import preview rejects invalid rows without partial insertion", async () => {
  const f = fixture();
  f.state.user = vendor;
  const result = await f.post("import_preview", {
    rows: [f.product, { ...f.product, sku: "SECOND", title: "" }],
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.valid, false);
  assert.equal(
    (
      await f.post("import_confirm", {
        rows: [f.product, { ...f.product, sku: "SECOND", title: "" }],
        digest: result.body.digest,
      })
    ).status,
    400,
  );
  assert.equal(
    f.sqlite.prepare("SELECT COUNT(*) AS n FROM catalogue_products").get().n,
    1,
  );
});
test("source catalogue contains eighteen actual lots, four collections, and no pricing", () => {
  const f = fixture();
  const source = JSON.parse(
    readFileSync(resolve(root, "data/jewels-catalogue.json"), "utf8"),
  );
  assert.equal(source.length, 18);
  assert.equal(new Set(source.map((row) => row.collectionSlug)).size, 4);
  assert.equal(source.filter((row) => row.auctionType === "live").length, 1);
  assert.equal(
    source.reduce((sum, row) => sum + row.images.length, 0),
    31,
  );
  for (const row of source) {
    assert.doesNotMatch(
      row.description,
      /cost to nonprofit|suggested starting bid|bid increments|fmv|\$/i,
    );
    for (const image of row.images)
      assert.ok(readFileSync(resolve(root, "public" + image)).length);
  }
  f.sqlite.close();
});

test("supplier application submission is idempotent and survives notification failure", async () => {
  const f = fixture();
  f.state.emailError = true;
  const application = {
    legalName: "Fixture Supplier",
    website: "https://supplier.example.org",
    address1: "1 Fixture Street",
    city: "City",
    region: "State",
    postalCode: "12345",
    country: "United States",
    biography: "Supplier biography",
    firstName: "Fixture",
    lastName: "Contact",
    jobTitle: "Owner",
    contactEmail: "applicant@example.org",
    phone: "555-0100",
    categories: ["Merchandise"],
    arrangements: ["donated"],
    overview: "Donated fixture merchandise",
    updateFrequency: "As needed",
    fulfillment: "Digital instructions",
    paymentMethods: ["external"],
    paymentTerms: "No acquisition payment",
    authorized: true,
    accurate: true,
    contactConsent: true,
    publicConsent: false,
  };
  const key = crypto.randomUUID();
  const token = crypto.randomUUID();
  const first = await f.post("apply", { application, token }, { key });
  assert.equal(first.status, 200);
  const retry = await f.post("apply", { application, token }, { key });
  assert.equal(retry.body.id, first.body.id);
  assert.equal(
    f.sqlite.prepare("SELECT COUNT(*) AS n FROM supplier_applications").get().n,
    1,
  );
  assert.equal(
    f.sqlite
      .prepare(
        "SELECT COUNT(*) AS n FROM supplier_notifications WHERE status='pending'",
      )
      .get().n,
    2,
  );
  const wrong = await f.post(
    "apply",
    { application, token: crypto.randomUUID() },
    { key },
  );
  assert.equal(wrong.status, 403);
});
test("supplier invitations bind individual emails, hash secrets, and support revocation", async () => {
  const f = fixture();
  f.state.user = admin;
  const invited = await f.post("invite", {
    email: "newvendor@example.org",
    role: "staff",
  });
  assert.equal(invited.status, 200);
  assert.deepEqual(invited.body, { ok: true });
  const callback = new URL(f.state.invitations[0].redirectTo);
  const target = new URL(
    callback.searchParams.get("return_to"),
    "https://sandbox.example.org",
  );
  const invitationId = target.searchParams.get("invitation");
  const token = target.searchParams.get("token");
  assert.notEqual(
    f.sqlite.prepare("SELECT token_hash FROM supplier_invitations").get()
      .token_hash,
    token,
  );
  f.state.user = vendor;
  assert.equal((await f.post("activate", { invitationId, token })).status, 403);
  f.state.user = {
    userId: "new-vendor",
    email: "newvendor@example.org",
    provider: "supabase",
  };
  assert.equal((await f.post("activate", { invitationId, token })).status, 200);
  assert.equal((await f.get("scope=portal&supplier=supplier-one")).status, 200);
  f.state.user = admin;
  assert.equal(
    (
      await f.post("revoke_member", {
        userId: "new-vendor",
        reason: "Supplier requested revocation",
      })
    ).status,
    200,
  );
  f.state.user = {
    userId: "new-vendor",
    email: "newvendor@example.org",
    provider: "supabase",
  };
  assert.equal((await f.get("scope=portal&supplier=supplier-one")).status, 403);
  assert.equal((await f.post("activate", { invitationId, token })).status, 403);
});
test("confidential rate imports require an admin, a preview, and matching supplier SKUs", async () => {
  const f = fixture();
  f.state.user = vendor;
  const rows = [{ sku: "FIXTURE-1", nonprofitCostCents: 77777 }];
  assert.equal((await f.post("private_rates_preview", { rows })).status, 403);
  f.state.user = admin;
  const preview = await f.post("private_rates_preview", { rows });
  assert.equal(preview.status, 200);
  assert.equal(
    (await f.post("private_rates_confirm", { rows, digest: "tampered" }))
      .status,
    400,
  );
  assert.equal(
    (
      await f.post("private_rates_confirm", {
        rows,
        digest: preview.body.digest,
      })
    ).status,
    200,
  );
  assert.equal(
    JSON.parse(
      f.sqlite.prepare("SELECT body FROM catalogue_products").get().body,
    ).nonprofitCostCents,
    77777,
  );
  const publicResult = await f.get("");
  assert.ok(!JSON.stringify(publicResult.body).includes("77777"));
});
test("returned inventory becomes available only after receipt and inspection, once", async () => {
  const f = fixture();
  f.state.user = nonprofit;
  f.grant();
  const reservation = await f.request();
  f.state.user = vendor;
  await f.post(
    "transition",
    { operation: "confirm" },
    { id: reservation.body.id, revision: 1 },
  );
  await f.post(
    "transition",
    { operation: "dispatch", carrier: "Carrier", tracking: "OUT-1" },
    { id: reservation.body.id, revision: 2 },
  );
  f.state.user = nonprofit;
  assert.equal(
    (
      await f.post(
        "transition",
        { operation: "receive", receiptQuantity: 1 },
        { id: reservation.body.id, revision: 3 },
      )
    ).status,
    200,
  );
  await f.post(
    "integrate",
    {
      startingBidCents: 1500,
      incrementCents: 100,
      publicValueCents: 5000,
      auctionType: "silent",
    },
    { id: reservation.body.id },
  );
  const auction = JSON.parse(
    f.sqlite.prepare("SELECT state FROM auctions").get().state,
  );
  auction.items[0].ends = 1;
  f.sqlite.prepare("UPDATE auctions SET state=?").run(JSON.stringify(auction));
  await f.post("reconcile", {}, { id: reservation.body.id });
  await f.post(
    "transition",
    { operation: "return_dispatch", carrier: "Carrier", tracking: "RETURN-1" },
    { id: reservation.body.id, revision: 4 },
  );
  assert.equal(
    f.sqlite.prepare("SELECT available FROM catalogue_products").get()
      .available,
    0,
  );
  f.state.user = vendor;
  await f.post(
    "transition",
    { operation: "return_receive", receiptQuantity: 1 },
    { id: reservation.body.id, revision: 5 },
  );
  assert.equal(
    f.sqlite.prepare("SELECT available FROM catalogue_products").get()
      .available,
    0,
  );
  assert.equal(
    (
      await f.post(
        "transition",
        { operation: "close", restockQuantity: 1 },
        { id: reservation.body.id, revision: 6 },
      )
    ).status,
    200,
  );
  assert.equal(
    f.sqlite.prepare("SELECT available FROM catalogue_products").get()
      .available,
    1,
  );
  assert.equal(
    (
      await f.post(
        "transition",
        { operation: "close", restockQuantity: 1 },
        { id: reservation.body.id, revision: 7 },
      )
    ).status,
    400,
  );
  assert.equal(
    f.sqlite.prepare("SELECT available FROM catalogue_products").get()
      .available,
    1,
  );
});
test("database constraints preserve accepted snapshots and audit history", async () => {
  const f = fixture();
  f.state.user = nonprofit;
  f.grant();
  const reservation = await f.request();
  assert.throws(
    () =>
      f.sqlite
        .prepare(
          "UPDATE supplier_reservations SET details=json_set(details,'$.accepted.product.nonprofitCostCents',1) WHERE id=?",
        )
        .run(reservation.body.id),
    /immutable/,
  );
  assert.throws(
    () => f.sqlite.prepare("UPDATE supplier_terms SET body='{}'").run(),
    /immutable/,
  );
  assert.throws(
    () => f.sqlite.prepare("DELETE FROM supplier_audit").run(),
    /immutable/,
  );
});
test("supplier ACH success is driven by authoritative Stripe state and account binding", async () => {
  const f = fixture();
  const body = {
    title: "Fixture",
    quantity: 1,
    unitCents: 123456,
    shippingCents: 0,
    totalCents: 123456,
    currency: "usd",
    dueAt: new Date().toISOString(),
    terms: f.terms,
    outcomes: [],
    acceptedRevision: 1,
    agreementReference: "signed",
  };
  f.sqlite
    .prepare(
      "INSERT INTO supplier_reservations(id,request_key,supplier_id,product_id,nonprofit_id,auction_id,quantity,status,details,created_at,updated_at) VALUES ('res','res-key','supplier-one','product-one','nonprofit-one','auction-one',1,'requested','{}',1,1)",
    )
    .run();
  f.sqlite
    .prepare(
      "INSERT INTO supplier_settlements(id,reservation_id,supplier_id,nonprofit_id,body,total_cents,status,created_at,updated_at) VALUES ('settle','res','supplier-one','nonprofit-one',?,123456,'due',1,1)",
    )
    .run(JSON.stringify(body));
  f.sqlite
    .prepare(
      "INSERT INTO supplier_payments(id,settlement_id,method,status,reference,stripe_account_id,session_id,body,created_at,updated_at) VALUES ('pay','settle','ach','pending','','acct_supplier','cs_supplier','{}',1,1)",
    )
    .run();
  const handler = f.load(
    "lib/marketplace-settlement.ts",
  ).processSupplierStripeEvent;
  const event = {
    id: "evt_pending",
    type: "checkout.session.completed",
    account: "acct_supplier",
    data: {
      object: {
        id: "cs_supplier",
        amount_total: 123456,
        currency: "usd",
        livemode: false,
        metadata: { gather_supplier_payment_id: "pay" },
      },
    },
  };
  await handler(event);
  assert.equal(
    f.sqlite
      .prepare("SELECT status FROM supplier_payments WHERE id='pay'")
      .get().status,
    "pending",
  );
  await assert.rejects(
    handler({ ...event, account: "acct_attacker" }),
    /account mismatch/,
  );
  f.state.stripeSession = {
    id: "cs_supplier",
    status: "complete",
    payment_status: "paid",
    payment_intent: "pi_supplier",
  };
  f.state.stripeIntent = {
    latest_charge: { amount_refunded: 0, balance_transaction: { fee: 321 } },
  };
  await handler({
    ...event,
    id: "evt_ach_success",
    type: "checkout.session.async_payment_succeeded",
  });
  assert.equal(
    f.sqlite
      .prepare("SELECT status FROM supplier_settlements WHERE id='settle'")
      .get().status,
    "paid",
  );
  assert.equal(
    f.sqlite
      .prepare("SELECT fee_cents FROM supplier_payments WHERE id='pay'")
      .get().fee_cents,
    321,
  );
  await handler({
    ...event,
    id: "evt_late_failure",
    type: "checkout.session.async_payment_failed",
  });
  assert.equal(
    f.sqlite
      .prepare("SELECT status FROM supplier_payments WHERE id='pay'")
      .get().status,
    "paid",
  );
});
test("private uploads enforce organization scope and verify file signatures", async () => {
  const f = fixture();
  const assets = f.load("app/api/marketplace/assets/route.ts");
  f.state.user = vendor;
  const form = new FormData();
  form.set("supplierId", "supplier-two");
  form.set("purpose", "product");
  form.set(
    "file",
    new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "image.png", {
      type: "image/png",
    }),
  );
  const denied = await assets.POST(
    new Request("https://sandbox.example.org/api/marketplace/assets", {
      method: "POST",
      headers: { origin: "https://sandbox.example.org" },
      body: form,
    }),
  );
  assert.equal(denied.status, 403);
  form.set("supplierId", "supplier-one");
  form.set(
    "file",
    new File(["not an image"], "image.png", { type: "image/png" }),
  );
  const invalid = await assets.POST(
    new Request("https://sandbox.example.org/api/marketplace/assets", {
      method: "POST",
      headers: { origin: "https://sandbox.example.org" },
      body: form,
    }),
  );
  assert.equal(invalid.status, 400);
  assert.equal(f.state.storageUploads.length, 0);
});

test("collection requests validate every line before storing any reservation", async () => {
  const f = fixture();
  const collection = {
    name: "Fixture collection",
    description: "",
    auctionType: "silent",
    expectedPieces: 2,
    startsAt: null,
    endsAt: null,
    status: "active",
  };
  f.sqlite
    .prepare("INSERT INTO supplier_collections VALUES (?,?,?,1,1)")
    .run("collection-one", "supplier-one", JSON.stringify(collection));
  const body = { ...f.product, collectionId: "collection-one" };
  f.sqlite
    .prepare("UPDATE catalogue_products SET body=?")
    .run(JSON.stringify(body));
  f.sqlite
    .prepare(
      "INSERT INTO catalogue_products(id,supplier_id,sku,body,available,created_at,updated_at) VALUES (?,?,?,?,1,1,1)",
    )
    .run(
      "product-two",
      "supplier-one",
      "FIXTURE-2",
      JSON.stringify({ ...body, sku: "FIXTURE-2" }),
    );
  f.state.user = nonprofit;
  f.grant();
  const data = {
    collectionId: "collection-one",
    nonprofitId: "nonprofit-one",
    auctionId: "auction-one",
    eventDate: new Date(Date.now() + 86400000).toISOString(),
    shipTo: "Fixture address",
    items: [
      {
        productId: "product-one",
        acceptTermsId: "terms-one",
        acceptRevision: 1,
        quantity: 1,
      },
      {
        productId: "product-two",
        acceptTermsId: "terms-one",
        acceptRevision: 99,
        quantity: 1,
      },
    ],
  };
  assert.equal((await f.post("reserve_collection", data)).status, 409);
  assert.equal(
    f.sqlite.prepare("SELECT COUNT(*) AS n FROM supplier_reservations").get().n,
    0,
  );
  data.items[1].acceptRevision = 1;
  const key = crypto.randomUUID();
  const result = await f.post("reserve_collection", data, { key });
  assert.equal(result.status, 200);
  assert.equal(result.body.ids.length, 2);
  assert.equal(
    (await f.post("reserve_collection", data, { key })).body.duplicate,
    true,
  );
  assert.equal(
    f.sqlite.prepare("SELECT COUNT(*) AS n FROM supplier_reservations").get().n,
    2,
  );
});
test("Gather inventory creates and duplicates products without an external application", async () => {
  const f = fixture();
  f.state.user = admin;
  assert.equal((await f.post("initialize", {})).status, 200);
  const created = await f.post(
    "save_product",
    {
      ...f.product,
      sku: "GATHER-CALENDAR",
      title: "Golf course calendar",
      status: "draft",
      approved: false,
      termsId: null,
      fulfillmentOwnerId: "gather-inventory",
      procurementCostCents: 500,
    },
    { supplierId: "gather-inventory" },
  );
  assert.equal(created.status, 200);
  assert.equal(
    (
      await f.post(
        "stock",
        {
          delta: 20,
          reason: "Received purchased calendars",
          procurementReference: "Fixture receipt",
        },
        { supplierId: "gather-inventory", id: created.body.id, revision: 1 },
      )
    ).status,
    200,
  );
  assert.equal(
    f.sqlite
      .prepare("SELECT available FROM catalogue_products WHERE id=?")
      .get(created.body.id).available,
    20,
  );
  assert.equal(
    (
      await f.post(
        "duplicate_product",
        {},
        { supplierId: "gather-inventory", id: created.body.id },
      )
    ).status,
    200,
  );
  assert.equal(
    f.sqlite
      .prepare(
        "SELECT COUNT(*) AS n FROM catalogue_products WHERE supplier_id='gather-inventory'",
      )
      .get().n,
    2,
  );
  f.state.user = vendor;
  assert.equal(
    (await f.get("scope=portal&supplier=gather-inventory")).status,
    403,
  );
});

test("supplier-authorized release removes unbid auction drafts and restores stock exactly once", async () => {
  const f = fixture();
  f.state.user = nonprofit;
  f.grant();
  const reservation = await f.request();
  f.state.user = vendor;
  await f.post(
    "transition",
    { operation: "confirm" },
    { id: reservation.body.id, revision: 1 },
  );
  f.state.user = nonprofit;
  await f.post(
    "integrate",
    {
      startingBidCents: 1500,
      incrementCents: 100,
      publicValueCents: 5000,
      auctionType: "silent",
    },
    { id: reservation.body.id },
  );
  assert.equal(
    (
      await f.post(
        "transition",
        { operation: "cancel", reason: "Request release" },
        { id: reservation.body.id, revision: 2 },
      )
    ).status,
    403,
  );
  f.state.user = vendor;
  assert.equal(
    (
      await f.post(
        "transition",
        {
          operation: "cancel",
          reason: "Supplier authorizes release under accepted terms",
        },
        { id: reservation.body.id, revision: 2 },
      )
    ).status,
    200,
  );
  assert.equal(
    JSON.parse(f.sqlite.prepare("SELECT state FROM auctions").get().state).items
      .length,
    0,
  );
  assert.equal(
    f.sqlite.prepare("SELECT available FROM catalogue_products").get()
      .available,
    1,
  );
  assert.equal(
    f.sqlite.prepare("SELECT COUNT(*) AS n FROM supplier_auction_links").get()
      .n,
    1,
  );
  assert.notEqual(
    (
      await f.post(
        "transition",
        { operation: "cancel", reason: "Repeated release" },
        { id: reservation.body.id, revision: 3 },
      )
    ).status,
    200,
  );
  assert.equal(
    f.sqlite.prepare("SELECT available FROM catalogue_products").get()
      .available,
    1,
  );
});
test("prepaid inventory invoices accepted commitments before auction use and requires confirmed payment", async () => {
  const f = fixture();
  f.state.user = admin;
  const terms = {
    ...f.terms,
    version: "Prepaid v1",
    arrangement: "prepaid",
    settlementBasis: "committed_inventory",
    paymentTiming: "on_confirmation",
    returnDays: null,
  };
  const saved = await f.post("save_terms", terms);
  assert.equal(saved.status, 200);
  assert.equal(
    (
      await f.post(
        "save_product",
        { ...f.product, termsId: saved.body.id },
        { id: "product-one", revision: 1 },
      )
    ).status,
    200,
  );
  f.state.user = nonprofit;
  f.grant();
  const reserved = await f.post("reserve", {
    productId: "product-one",
    nonprofitId: "nonprofit-one",
    auctionId: "auction-one",
    quantity: 1,
    eventDate: new Date(Date.now() + 86400000).toISOString(),
    shipTo: "Fixture address",
    acceptTermsId: saved.body.id,
    acceptRevision: 2,
  });
  assert.equal(reserved.status, 200);
  f.state.user = vendor;
  await f.post(
    "transition",
    { operation: "confirm" },
    { id: reserved.body.id, revision: 1 },
  );
  f.state.user = nonprofit;
  const integration = {
    startingBidCents: 1500,
    incrementCents: 100,
    publicValueCents: 5000,
    auctionType: "silent",
  };
  assert.equal(
    (await f.post("integrate", integration, { id: reserved.body.id })).status,
    409,
  );
  assert.equal(
    (await f.post("reconcile", {}, { id: reserved.body.id })).status,
    200,
  );
  const settlement = f.sqlite
    .prepare("SELECT * FROM supplier_settlements")
    .get();
  assert.equal(settlement.total_cents, 123456);
  const check = await f.post(
    "settlement",
    {
      operation: "record_check",
      reference: "PREPAID-1",
      reason: "Agreed upfront check",
    },
    { id: settlement.id },
  );
  f.state.user = vendor;
  await f.post(
    "settlement",
    {
      operation: "received",
      paymentId: check.body.id,
      reference: "PREPAID-1",
      reason: "Payee received check",
    },
    { id: settlement.id },
  );
  await f.post(
    "settlement",
    {
      operation: "cleared",
      paymentId: check.body.id,
      reference: "PREPAID-1",
      reason: "Payee confirmed clearance",
    },
    { id: settlement.id },
  );
  f.state.user = nonprofit;
  assert.equal(
    (await f.post("integrate", integration, { id: reserved.body.id })).status,
    200,
  );
});

function photoFixture() {
  const f = fixture();
  f.state.user = vendor;
  f.product.images = [
    "/suppliers/jewels-with-a-purpose/product.jpg",
    "/suppliers/jewels-with-a-purpose/alternate.jpg",
  ];
  f.sqlite
    .prepare("UPDATE catalogue_products SET body=? WHERE id=?")
    .run(JSON.stringify(f.product), "product-one");
  const route = f.load("app/api/marketplace/photo-assistant/route.ts");
  f.photo = async (action, values = {}) => {
    const response = await route.POST(
      new Request(
        "https://sandbox.example.org/api/marketplace/photo-assistant",
        {
          method: "POST",
          headers: {
            origin: "https://sandbox.example.org",
            "content-type": "application/json",
          },
          body: JSON.stringify({ action, ...values }),
        },
      ),
    );
    return { status: response.status, body: await response.json() };
  };
  f.plan = () => ({
    key: crypto.randomUUID(),
    source: { supplierId: "supplier-one", productId: "product-one" },
    quantity: 2,
    views: ["detail", "studio"],
  });
  return f;
}

test("photo planner respects quantities, reference requirements and real measurement evidence", () => {
  const f = fixture();
  const { photoAllocation, suggestedPhotoViews, productPhotoPrompt } = f.load(
    "lib/product-photo-assistant.ts",
  );
  const all = suggestedPhotoViews("AMALFI Bracelet (7 Inches)", 1).map(
    (view) => view.id,
  );
  const plan = photoAllocation(
    "AMALFI Bracelet (7 Inches)",
    10,
    all,
    all,
    1,
    1,
  );
  assert.equal(plan.shots.length, 10);
  assert.equal(plan.supplierRequests.length, 1);
  assert.equal(plan.supplierRequests[0].id, "measurement");
  assert.throws(() => photoAllocation("Bracelet", 3, ["detail"], [], 0));
  assert.throws(() =>
    photoAllocation("Bracelet", 2, ["detail", "studio", "contrast"], [], 0),
  );
  const unsupported = photoAllocation("Bracelet", 2, ["clasp"], [], 0);
  assert.equal(unsupported.shots.length, 0);
  assert.match(
    productPhotoPrompt("Bracelet", "Source description", plan.ready[0], 1),
    /Never invent hidden product details/,
  );
});

test("photo requests require authentication, supplier ownership, configuration and same-origin mutations", async () => {
  const f = photoFixture();
  const plan = f.plan();
  f.state.user = null;
  assert.equal((await f.photo("create", plan)).status, 401);
  f.state.user = nonprofit;
  assert.equal((await f.photo("create", plan)).status, 403);
  f.state.user = vendor;
  delete f.env.OPENAI_API_KEY;
  assert.equal((await f.photo("create", plan)).status, 503);
  assert.equal(f.state.providerCalls.length, 0);
  const route = f.load("app/api/marketplace/photo-assistant/route.ts");
  assert.equal(
    (
      await route.POST(
        new Request(
          "https://sandbox.example.org/api/marketplace/photo-assistant",
          { method: "POST", body: "{}" },
        ),
      )
    ).status,
    403,
  );
});

test("generated photos stay private until reviewed and attachment preserves source photos and provenance", async () => {
  const f = photoFixture();
  const input = f.plan();
  const created = await f.photo("create", input);
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.jobs.length, 2);
  assert.equal((await f.photo("create", input)).body.duplicate, true);
  assert.equal(
    f.sqlite.prepare("SELECT COUNT(*) AS n FROM supplier_photo_jobs").get().n,
    2,
  );
  const id = created.body.jobs[0].id;
  assert.equal((await f.photo("process", { id })).status, 200);
  assert.equal(f.state.providerCalls.length, 1);
  const payload = f.state.providerCalls[0];
  assert.equal(payload.n, 1);
  assert.equal(payload.images.length, 2);
  for (const privateValue of [
    "123456",
    "234567",
    "nonprofitCostCents",
    "acquisitionCostCents",
  ])
    assert.ok(!JSON.stringify(payload).includes(privateValue));
  assert.equal(f.state.storageUploads.length, 1);
  assert.equal((await f.photo("process", { id })).body.duplicate, true);
  assert.equal(f.state.providerCalls.length, 1);
  assert.equal((await f.photo("attach", { id })).status, 409);
  const publication = f.load("lib/supplier-image-publication.ts");
  await assert.rejects(
    () => publication.publishSupplierImage(vendor, "supplier-one", id),
    /Review the generated image/,
  );
  f.state.user = { ...vendor, userId: "other-vendor" };
  assert.equal((await f.photo("approve", { id })).status, 403);
  f.state.user = vendor;
  assert.equal((await f.photo("approve", { id })).status, 200);
  const attached = await f.photo("attach", { id });
  assert.equal(attached.status, 200, JSON.stringify(attached.body));
  const product = JSON.parse(
    f.sqlite
      .prepare("SELECT body FROM catalogue_products WHERE id=?")
      .get("product-one").body,
  );
  assert.deepEqual(product.images.slice(0, 2), f.product.images);
  assert.equal(product.images.length, 3);
  assert.match(product.imageNotes[attached.body.url], /AI-assisted/);
  assert.equal(product.nonprofitCostCents, 123456);
  assert.equal((await f.photo("attach", { id })).body.duplicate, true);
});

test("interrupted generation never automatically repeats the paid provider call and stored recovery needs no generation", async () => {
  const f = photoFixture();
  const created = await f.photo("create", f.plan());
  const id = created.body.jobs[0].id;
  f.state.providerError = true;
  assert.equal((await f.photo("process", { id })).status, 502);
  assert.equal((await f.photo("process", { id })).status, 409);
  assert.equal(f.state.providerCalls.length, 1);
  assert.equal((await f.photo("recover", { id })).status, 409);
  const job = f.sqlite
    .prepare("SELECT * FROM supplier_photo_jobs WHERE id=?")
    .get(id);
  f.state.blobs.set(
    `supplier-private/${job.asset_path}`,
    new Blob([
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII=",
        "base64",
      ),
    ]),
  );
  assert.equal((await f.photo("recover", { id })).status, 200);
  assert.equal(f.state.providerCalls.length, 1);
  const route = f.load("app/api/marketplace/photo-assistant/route.ts");
  const image = await route.GET(
    new Request(
      `https://sandbox.example.org/api/marketplace/photo-assistant?id=${id}&image=1`,
    ),
  );
  assert.equal(image.status, 200);
  assert.match(image.headers.get("cache-control"), /private, no-store/);
  f.state.user = nonprofit;
  assert.equal(
    (
      await route.GET(
        new Request(
          `https://sandbox.example.org/api/marketplace/photo-assistant?id=${id}&image=1`,
        ),
      )
    ).status,
    403,
  );
});

test("monthly image allowances reject oversized batches and concurrent attempts stop at the global cap", async () => {
  const f = photoFixture();
  f.env.AI_IMAGE_MONTHLY_REQUEST_LIMIT = "1";
  assert.equal((await f.photo("create", f.plan())).status, 429);
  assert.equal(f.state.providerCalls.length, 0);
  f.env.AI_IMAGE_MONTHLY_REQUEST_LIMIT = "2";
  const created = await f.photo("create", f.plan());
  assert.equal(created.status, 200);
  f.env.AI_IMAGE_MONTHLY_REQUEST_LIMIT = "1";
  const outcomes = await Promise.all(
    created.body.jobs.map((job) => f.photo("process", { id: job.id })),
  );
  assert.equal(outcomes.filter((result) => result.status === 200).length, 1);
  assert.equal(outcomes.filter((result) => result.status === 429).length, 1);
  assert.equal(f.state.providerCalls.length, 1);
  const summary = await f
    .load("lib/image-assistant-usage.ts")
    .imageAllowance("supplier-one");
  assert.equal(summary.remaining, 0);
});

test("administrator image pause blocks provider attempts while retaining private reviews", async () => {
  const f = photoFixture();
  const created = await f.photo("create", f.plan());
  assert.equal(created.status, 200);
  f.sqlite.prepare("UPDATE ai_controls SET enabled=0 WHERE key='image'").run();
  assert.equal(
    (await f.photo("process", { id: created.body.jobs[0].id })).status,
    429,
  );
  assert.equal(f.state.providerCalls.length, 0);
  assert.equal(
    (
      await f
        .load("lib/image-assistant-usage.ts")
        .imageAllowance("supplier-one")
    ).remaining,
    0,
  );
});
