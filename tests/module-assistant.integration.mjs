import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
const root = resolve(import.meta.dirname, ".."),
  nativeRequire = createRequire(import.meta.url);
const auctionId = "11111111-1111-4111-8111-111111111111";
function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys=ON");
  sql.exec(`CREATE TABLE nonprofits(id TEXT PRIMARY KEY,owner TEXT,name TEXT,slug TEXT,headline TEXT,mission TEXT,accent TEXT);
 CREATE TABLE auctions(id TEXT PRIMARY KEY,owner TEXT,state TEXT,nonprofit_id TEXT);
 CREATE TABLE nonprofit_homepages(nonprofit_id TEXT PRIMARY KEY,draft TEXT,published TEXT);
 CREATE TABLE closeout_records(auction_id TEXT,pickup_status TEXT,followup_status TEXT);
 CREATE TABLE supplier_photo_jobs(id TEXT PRIMARY KEY,supplier_id TEXT,generation_started_at INTEGER,status TEXT);
 CREATE TABLE planner_modules(name TEXT,status TEXT,updated_at INTEGER);
 CREATE TABLE planner_tasks(name TEXT,stage TEXT,blocker TEXT,updated_at INTEGER);`);
  for (const file of [
    "0017_event_operations.sql",
    "0018_module_assistants.sql",
    "0020_ai_usage_controls.sql",
  ])
    sql.exec(readFileSync(resolve(root, "drizzle", file), "utf8"));
  sql
    .prepare("INSERT INTO nonprofits VALUES (?,?,?,?,?,?,?)")
    .run(
      "org-one",
      "owner-one",
      "Actual nonprofit",
      "actual-nonprofit",
      "Our headline",
      "Our actual mission",
      "#175b47",
    );
  const auction = {
    name: "Actual event",
    description: "Actual supplied event description",
    eventType: "hybrid",
    timezone: "America/Denver",
    starts: Date.now() - 100000,
    ends: Date.now() + 86400000,
    items: [
      {
        id: "item-one",
        title: "Actual bracelet",
        description: "Actual supplied description",
        category: "Jewelry",
        image: "/actual.jpg",
        isPublished: true,
        nonprofitCostCents: 876543,
      },
    ],
    donations: [],
    fulfillmentPolicy: {
      pickupEnabled: true,
      pickupAddress: "Event desk",
      shippingEnabled: false,
    },
    plannedCapabilities: { liveAuction: true, silentAuction: true },
  };
  sql
    .prepare("INSERT INTO auctions VALUES (?,?,?,?)")
    .run(auctionId, "owner-one", JSON.stringify(auction), "org-one");
  sql
    .prepare("INSERT INTO nonprofit_homepages VALUES (?,?,?)")
    .run("org-one", "{}", null);
  sql
    .prepare(
      "INSERT INTO event_tasks(id,auction_id,title,phase,status,created_by,created_at,updated_at) VALUES (?,?,?,'preparation','open','owner-one',1,1)",
    )
    .run("task-one", auctionId, "Check event desk");
  sql.exec(
    "INSERT INTO planner_modules VALUES ('Actual module','Testing',1);INSERT INTO planner_tasks VALUES ('Actual task','Implemented','Needs review',1)",
  );
  const state = {
    user: { userId: "owner-one" },
    admin: false,
    canCreate: true,
    limited: false,
    mode: "success",
    calls: [],
    providerModels: [],
    beforeBatch: null,
    env: { OPENAI_API_KEY: "fixture-key", AI_TEXT_ENABLED: "true" },
  };
  const tables = {
    ticket_types: [
      {
        id: "ticket-one",
        organization_id: "org-one",
        auction_id: auctionId,
        name: "General admission",
        description: "Actual benefit",
        price_cents: 5000,
        capacity: 100,
        inventory_reserved: 2,
        inventory_sold: 10,
        status: "on_sale",
        email: "private@example.org",
      },
    ],
    sponsorship_tiers: [
      {
        id: "tier-one",
        organization_id: "org-one",
        auction_id: auctionId,
        name: "Presenting",
        is_visible: true,
      },
    ],
    direct_offers: [
      {
        id: "offer-one",
        organization_id: "org-one",
        title: "Actual offer",
        fundraising_message: "Actual supplied message",
        additional_information: "Actual supplied inclusions",
        status: "draft",
      },
    ],
    email_campaigns: [
      {
        id: "campaign-one",
        organization_id: "org-one",
        internal_name: "Actual campaign",
        subject: "An actual event",
        preview_text: "Actual preview",
        status: "draft",
      },
    ],
    supporters: [
      {
        id: "supporter-one",
        organization_id: "org-one",
        email: "private@example.org",
        full_name: "Private identity",
      },
    ],
    crm_tasks: [{ id: "crm-one", organization_id: "org-one", status: "open" }],
    live_event_sessions: [
      {
        auction_id: auctionId,
        organization_id: "org-one",
        status: "ready",
        public_message: "Welcome",
      },
    ],
  };
  class Prepared {
    constructor(text, values = []) {
      this.text = text;
      this.values = values;
    }
    bind(...values) {
      return new Prepared(this.text, values);
    }
    execute() {
      const row = sql.prepare(this.text).run(...this.values);
      return { success: true, meta: { changes: Number(row.changes) } };
    }
    async first() {
      return sql.prepare(this.text).get(...this.values) || null;
    }
    async all() {
      return { results: sql.prepare(this.text).all(...this.values) };
    }
    async run() {
      return this.execute();
    }
  }
  const db = {
    prepare: (text) => new Prepared(text),
    batch: async (rows) => {
      if (state.beforeBatch) {
        const callback = state.beforeBatch;
        state.beforeBatch = null;
        callback();
      }
      sql.exec("BEGIN");
      try {
        const result = rows.map((row) => row.execute());
        sql.exec("COMMIT");
        return result;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  class Query {
    constructor(table) {
      this.table = table;
      this.filters = [];
      this.fields = "";
      this.max = 100;
      this.head = false;
    }
    select(fields, options = {}) {
      this.fields = fields;
      this.head = options.head;
      return this;
    }
    eq(key, value) {
      this.filters.push([key, value]);
      return this;
    }
    order() {
      return this;
    }
    limit(value) {
      this.max = value;
      return this;
    }
    then(done, fail) {
      const rows = (tables[this.table] || []).filter((row) =>
        this.filters.every(([key, value]) => row[key] === value),
      );
      const fields = this.fields.split(",");
      const data = rows
        .slice(0, this.max)
        .map((row) =>
          Object.fromEntries(
            fields.filter((key) => key in row).map((key) => [key, row[key]]),
          ),
        );
      return Promise.resolve({
        data: this.head ? null : data,
        count: rows.length,
        error: null,
      }).then(done, fail);
    }
  }
  const financial = {
    complete: false,
    sandbox: true,
    summary: {
      retainedCents: null,
      knownRetainedCents: 123456,
      unpaidInvoiceCents: 5000,
    },
    sources: [{ channel: "auction", status: "unavailable" }],
    commitments: { donations: { amountCents: 4000 } },
    rows: [{ bidderEmail: "private@example.org" }],
  };
  const mocks = {
    "lib/auth": { getAppUser: async () => state.user },
    "lib/auth-destination": {
      canCreateOrganization: async () => state.canCreate,
    },
    "lib/platform-admin": { isPlatformAdmin: () => state.admin },
    "lib/nonprofits": {
      database: () => db,
      nonprofitById: async (id) =>
        sql.prepare("SELECT * FROM nonprofits WHERE id=?").get(id),
    },
    "lib/supabase/admin": {
      createSupabaseAdminClient: () => ({ from: (table) => new Query(table) }),
    },
    "lib/supabase/financial-report": {
      loadFinancialReport: async () => financial,
    },
    "lib/marketplace-store": {
      requireSupplier: async (user, id) => {
        if (!(
          state.admin ||
          (user.userId === "owner-one" && id === "supplier-one")
        ))
          throw Error("Denied");
      },
      productById: async (id) =>
        id === "product-one"
          ? {
              id,
              supplier_id: "supplier-one",
              body: JSON.stringify({
                title: "Real product",
                description: "Actual supplied product description",
                type: "physical",
                images: ["/actual.jpg"],
                nonprofitCostCents: 987654,
                acquisitionCostCents: 876543,
                imageRights: "Supplier permission",
              }),
            }
          : id === "product-foreign"
            ? { id, supplier_id: "supplier-two", body: "{}" }
            : null,
    },
    "lib/security/rate-limit": {
      trustedMutationOrigin: (req) =>
        req.headers.get("origin") === new URL(req.url).origin,
      rateLimitResponse: async () =>
        state.limited
          ? Response.json({ error: "Limited" }, { status: 429 })
          : null,
    },
  };
  const providerFetch = async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const payload = JSON.parse(options.body);
    state.calls.push(payload);
    assert.equal(payload.store, false);
    assert.ok(!("tools" in payload));
    assert.equal(payload.max_output_tokens, 1800);
    const reserved = sql
      .prepare(
        "SELECT COUNT(*) AS total FROM ai_text_requests WHERE status='generating'",
      )
      .get().total;
    assert.ok(
      reserved > 0,
      "Budget and idempotency claim must precede provider calls",
    );
    if (state.live) {
      assert.equal(process.env.GATHER_AI_LIVE_SMOKE, "1");
      return globalThis.fetch(url, {
        ...options,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
      });
    }
    if (state.mode === "network") throw Error("Fixture interrupted connection");
    if (state.mode === "credits")
      return Response.json(
        { error: { code: "credit_balance_exhausted" } },
        { status: 429 },
      );
    if (state.mode === "http") return new Response("{}", { status: 429 });
    const source = JSON.parse(payload.input[1].content).sources[0].id;
    const result = {
      title: "Review draft",
      summary: "Grounded summary",
      draft: "Review this draft before use.",
      suggestions: ["Confirm missing details"],
      missingInformation: ["Confirm actual arrangements"],
      sourceIds: [state.mode === "bad_source" ? "not-a-source" : source],
    };
    return Response.json(
      {
        model:
          state.mode === "bad_model" ? "unapproved-model" : "gpt-6.1-terra",
        status: state.mode === "incomplete" ? "incomplete" : "completed",
        usage: {
          input_tokens: state.mode === "bad_usage" ? 999999 : 1000,
          output_tokens: 400,
        },
        output: [
          {
            type: "reasoning",
            summary: [
              { text: "Private internal output must not be displayed" },
            ],
          },
          {
            type: "message",
            content: [{ type: "output_text", text: JSON.stringify(result) }],
          },
        ],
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
    const requireLocal = (name) =>
      name.startsWith("@/")
        ? load(name.slice(2) + (name.endsWith(".json") ? "" : ".ts"))
        : name.startsWith(".")
          ? load(
              resolve(
                dirname(full),
                name + (name.endsWith(".json") ? "" : ".ts"),
              ),
            )
          : nativeRequire(name);
    new Function("require", "module", "exports", "process", "fetch", output)(
      requireLocal,
      loadedModule,
      loadedModule.exports,
      { env: state.env },
      providerFetch,
    );
    return loadedModule.exports;
  }
  const route = load("app/api/module-assistant/route.ts");
  const post = async (body, origin = "https://sandbox.example.org") => {
    const response = await route.POST(
      new Request("https://sandbox.example.org/api/module-assistant", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, body: await response.json() };
  };
  const selection = { module: "event_day", auctionId };
  const preview = () => post({ action: "preview", selection });
  const generate = async (overrides = {}) => {
    const loaded = await preview();
    return post({
      action: "generate",
      selection,
      key: crypto.randomUUID(),
      contextHash: loaded.body.contextHash,
      ...overrides,
    });
  };
  return {
    sql,
    state,
    tables,
    load,
    post,
    selection,
    preview,
    generate,
    financial,
  };
}

test("AI preview makes no provider request and requires authentication and module access", async () => {
  const f = fixture();
  assert.equal((await f.preview()).status, 200);
  assert.equal(f.state.calls.length, 0);
  f.state.user = null;
  assert.equal((await f.preview()).status, 401);
  f.state.user = { userId: "foreign" };
  assert.equal((await f.preview()).status, 403);
  f.state.user = { userId: "owner-one" };
  assert.equal(
    (
      await f.post(
        { action: "preview", selection: f.selection },
        "https://attacker.example",
      )
    ).status,
    403,
  );
  f.state.limited = true;
  assert.equal((await f.preview()).status, 429);
});
test("all module contexts authorize and support grounded assistance without changing source records", async () => {
  const f = fixture();
  const modules = Object.keys(
    f.load("lib/module-assistant.ts").assistantModules,
  );
  const before = f.sql.prepare("SELECT state FROM auctions").get().state;
  for (const moduleId of modules) {
    f.state.admin = moduleId === "module_planner";
    let selection = { module: moduleId, auctionId };
    if (
      ["help", "onboarding", "supplier_onboarding", "module_planner"].includes(
        moduleId,
      )
    )
      selection = { module: moduleId };
    if (moduleId === "supplier")
      selection = {
        module: moduleId,
        supplierId: "supplier-one",
        recordId: "product-one",
      };
    const preview = await f.post({ action: "preview", selection });
    assert.equal(
      preview.status,
      200,
      `${moduleId}: ${JSON.stringify(preview.body)}`,
    );
    const generated = await f.post({
      action: "generate",
      selection,
      key: crypto.randomUUID(),
      contextHash: preview.body.contextHash,
    });
    assert.equal(
      generated.status,
      200,
      `${moduleId}: ${JSON.stringify(generated.body)}`,
    );
    assert.ok(generated.body.output.sourceIds.length > 0);
  }
  assert.equal(f.sql.prepare("SELECT state FROM auctions").get().state, before);
  assert.ok(!JSON.stringify(f.state.calls).includes("private@example.org"));
  assert.ok(!JSON.stringify(f.state.calls).includes("987654"));
  assert.ok(!JSON.stringify(f.state.calls).includes("876543"));
});
test("budget reservations precede billing, release unused allowance and retain per-request audit", async () => {
  const f = fixture();
  const result = await f.generate();
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(f.state.calls.length, 1);
  const request = f.sql.prepare("SELECT * FROM ai_text_requests").get();
  assert.equal(request.status, "succeeded");
  assert.equal(request.charged_micros, 3750);
  const budgets = f.sql
    .prepare("SELECT used_micros FROM ai_monthly_usage")
    .all();
  assert.ok(budgets.every((row) => row.used_micros === 3750));
  assert.equal(
    f.sql.prepare("SELECT COUNT(*) AS total FROM ai_usage_events").get().total,
    2,
  );
  assert.ok(!JSON.stringify(result.body).includes("Private internal output"));
});
test("unchanged drafts are cached while changed facts require a refreshed source review", async () => {
  const f = fixture();
  const preview = await f.preview();
  const key = crypto.randomUUID();
  const request = {
    action: "generate",
    selection: f.selection,
    key,
    contextHash: preview.body.contextHash,
  };
  assert.equal((await f.post(request)).status, 200);
  assert.equal((await f.post(request)).body.cached, true);
  assert.equal(
    (await f.post({ ...request, key: crypto.randomUUID() })).body.cached,
    true,
  );
  assert.equal(f.state.calls.length, 1);
  f.sql.prepare("UPDATE event_tasks SET title=?").run("Changed source task");
  assert.equal(
    (await f.post({ ...request, key: crypto.randomUUID() })).status,
    409,
  );
  assert.equal(f.state.calls.length, 1);
});
test("zero allowances and monthly request limits prevent provider calls", async () => {
  const f = fixture();
  f.state.env.AI_TEXT_MONTHLY_BUDGET_CENTS = "0";
  assert.equal((await f.generate()).status, 429);
  assert.equal(f.state.calls.length, 0);
  f.state.env.AI_TEXT_MONTHLY_BUDGET_CENTS = "2500";
  f.state.env.AI_TEXT_SCOPE_REQUEST_LIMIT = "0";
  assert.equal((await f.generate()).status, 429);
  assert.equal(f.state.calls.length, 0);
});
test("competing reservations cannot exceed the global monthly allowance", async () => {
  const f = fixture();
  f.state.env.AI_TEXT_MONTHLY_BUDGET_CENTS = "6";
  const store = f.load("lib/module-assistant-store.ts");
  const input = {
    userId: "owner-one",
    scopeKey: "organization:org-one",
    module: "event_day",
    contextHash: "a".repeat(64),
    fingerprint: "b".repeat(64),
  };
  const results = await Promise.allSettled([
    store.reserveAiRequest({ ...input, id: crypto.randomUUID() }),
    store.reserveAiRequest({ ...input, id: crypto.randomUUID() }),
  ]);
  assert.equal(
    results.filter((result) => result.status === "fulfilled").length,
    1,
  );
  assert.equal(
    f.sql
      .prepare(
        "SELECT used_micros FROM ai_monthly_usage WHERE scope_key='global'",
      )
      .get().used_micros,
    60000,
  );
  assert.equal(
    f.sql.prepare("SELECT COUNT(*) AS total FROM ai_text_requests").get().total,
    1,
  );
});
test("interrupted requests hold their reservation and never automatically call the provider twice", async () => {
  const f = fixture();
  f.state.mode = "network";
  const preview = await f.preview();
  const request = {
    action: "generate",
    selection: f.selection,
    key: crypto.randomUUID(),
    contextHash: preview.body.contextHash,
  };
  assert.equal((await f.post(request)).status, 502);
  assert.equal((await f.post(request)).status, 409);
  assert.equal(f.state.calls.length, 1);
  assert.equal(
    f.sql.prepare("SELECT status FROM ai_text_requests").get().status,
    "uncertain",
  );
  assert.equal(
    f.sql
      .prepare(
        "SELECT used_micros FROM ai_monthly_usage WHERE scope_key='global'",
      )
      .get().used_micros,
    60000,
  );
});
test("unreconciled provider usage freezes new spending and invalid citations never become a draft", async () => {
  const f = fixture();
  f.state.mode = "bad_usage";
  assert.equal((await f.generate()).status, 502);
  const usage = f.sql
    .prepare("SELECT * FROM ai_monthly_usage WHERE scope_key='global'")
    .get();
  assert.ok(usage.used_micros >= usage.limit_micros);
  assert.equal((await f.generate()).status, 429);
  assert.equal(f.state.calls.length, 1);
  const other = fixture();
  other.state.mode = "bad_source";
  assert.equal((await other.generate()).status, 502);
  assert.equal(
    other.sql.prepare("SELECT output FROM ai_text_requests").get().output,
    null,
  );
});
test("source projections exclude private supplier prices, contact identities and personal instructions", async () => {
  const f = fixture();
  const supplier = await f.post({
    action: "preview",
    selection: {
      module: "supplier",
      supplierId: "supplier-one",
      recordId: "product-one",
    },
  });
  assert.equal(supplier.status, 200);
  assert.ok(!JSON.stringify(supplier.body.context).includes("987654"));
  const foreign = await f.post({
    action: "preview",
    selection: {
      module: "supplier",
      supplierId: "supplier-one",
      recordId: "product-foreign",
    },
  });
  assert.equal(foreign.status, 403);
  const finance = await f.post({
    action: "preview",
    selection: { module: "finance", auctionId },
  });
  assert.equal(
    finance.body.context.sources.find((source) => source.id === "report").data
      .summary.knownRetainedCents,
    123456,
  );
  assert.ok(!JSON.stringify(finance.body).includes("private@example.org"));
  assert.equal(
    (
      await f.generate({
        instructions:
          "Please email me at real@example.org or call +1 (303) 555-1234",
      })
    ).status,
    200,
  );
  assert.ok(!JSON.stringify(f.state.calls).includes("real@example.org"));
  assert.ok(!JSON.stringify(f.state.calls).includes("555-1234"));
});
test("missing key, kill switch, invalid payload and unauthorized planner access never generate", async () => {
  const f = fixture();
  delete f.state.env.OPENAI_API_KEY;
  assert.equal((await f.preview()).body.configured, false);
  assert.equal((await f.generate()).status, 503);
  f.state.env.OPENAI_API_KEY = "fixture";
  f.state.env.AI_TEXT_ENABLED = "false";
  assert.equal((await f.generate()).status, 503);
  assert.equal(
    (
      await f.post({
        action: "preview",
        selection: { module: "module_planner" },
      })
    ).status,
    403,
  );
  assert.equal(
    (await f.generate({ instructions: "x".repeat(20000) })).status,
    413,
  );
  assert.equal(f.state.calls.length, 0);
});

test("AI cost dashboard is administrator-only and exposes usage without prompts or drafts", async () => {
  const f = fixture();
  const route = f.load("app/api/admin/ai-usage/route.ts");
  const get = () =>
    route.GET(new Request("https://sandbox.example.org/api/admin/ai-usage"));
  assert.equal((await get()).status, 403);
  await f.generate();
  f.state.admin = true;
  const response = await get();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.global.usedMicros, 3750);
  assert.equal(body.totals.requests, 1);
  assert.equal(body.totals.rawEstimateMicros, 3000);
  assert.equal(body.recent.length, 1);
  assert.ok(!JSON.stringify(body).includes("Grounded summary"));
});
test("administrator controls pause new calls, preserve cached drafts and cannot raise the deployment ceiling", async () => {
  const f = fixture();
  await f.generate();
  f.state.admin = true;
  const route = f.load("app/api/admin/ai-usage/route.ts");
  const update = async (body, origin = "https://sandbox.example.org") =>
    route.POST(
      new Request("https://sandbox.example.org/api/admin/ai-usage", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  assert.equal(
    (
      await update({
        key: "text",
        enabled: false,
        revision: 1,
        monthlyLimitCents: 100,
      })
    ).status,
    200,
  );
  assert.equal((await f.preview()).body.configured, false);
  assert.equal((await f.generate()).body.cached, true);
  assert.equal(
    (await f.generate({ instructions: "A different draft" })).status,
    503,
  );
  assert.equal(f.state.calls.length, 1);
  assert.equal(
    (
      await update({
        key: "text",
        enabled: true,
        revision: 1,
        monthlyLimitCents: 100,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await update({
        key: "text",
        enabled: true,
        revision: 2,
        monthlyLimitCents: 2501,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await update(
        { key: "text", enabled: true, revision: 2, monthlyLimitCents: 100 },
        "https://attacker.example",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await update({
        key: "text",
        enabled: true,
        revision: 2,
        monthlyLimitCents: 100,
      })
    ).status,
    200,
  );
  assert.equal(
    f.sql.prepare("SELECT COUNT(*) AS total FROM ai_control_audit").get().total,
    2,
  );
});
test("pausing between reservation and claim prevents a provider attempt", async () => {
  const f = fixture();
  const store = f.load("lib/module-assistant-store.ts");
  const id = crypto.randomUUID();
  await store.reserveAiRequest({
    id,
    userId: "owner-one",
    scopeKey: "organization:org-one",
    module: "event_day",
    contextHash: "a".repeat(64),
    fingerprint: "b".repeat(64),
  });
  f.sql.prepare("UPDATE ai_controls SET enabled=0 WHERE key='text'").run();
  await assert.rejects(
    () => store.claimAiRequest(id),
    /already being processed/,
  );
  assert.equal(f.state.calls.length, 0);
  assert.equal(
    f.sql.prepare("SELECT status FROM ai_text_requests").get().status,
    "reserved",
  );
});
test(
  "live provider smoke uses the real bounded request with neutral fixture context",
  { skip: process.env.GATHER_AI_LIVE_SMOKE !== "1" },
  async (t) => {
    assert.ok(process.env.OPENAI_API_KEY);
    const f = fixture();
    f.state.live = true;
    const result = await f.generate();
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.ok(result.body.output.sourceIds.length);
    const usage = f.sql
      .prepare("SELECT charged_micros FROM ai_text_requests")
      .get();
    assert.ok(usage.charged_micros <= 60000);
    t.diagnostic(
      `Live request succeeded; conservative allowance charge $${(usage.charged_micros / 1000000).toFixed(6)}. No application content was changed.`,
    );
  },
);

test("exhausted provider credits produce an actionable error and release the unbilled reservation", async () => {
  const f = fixture();
  f.state.mode = "credits";
  const result = await f.generate();
  assert.equal(result.status, 502);
  assert.match(result.body.error, /no available API credits/);
  assert.equal(
    f.sql
      .prepare(
        "SELECT used_micros FROM ai_monthly_usage WHERE scope_key='global'",
      )
      .get().used_micros,
    0,
  );
  assert.equal(
    f.sql.prepare("SELECT status FROM ai_text_requests").get().status,
    "failed",
  );
  assert.equal(f.state.calls.length, 1);
});
