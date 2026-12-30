import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
const root = resolve(import.meta.dirname, "..");
const nativeRequire = createRequire(import.meta.url);
function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys=ON");
  sql.exec(
    "CREATE TABLE nonprofits(id TEXT PRIMARY KEY,name TEXT,slug TEXT); CREATE TABLE auctions(id TEXT PRIMARY KEY,owner TEXT,state TEXT,nonprofit_id TEXT REFERENCES nonprofits(id));",
  );
  sql.exec(
    readFileSync(resolve(root, "drizzle/0017_event_operations.sql"), "utf8"),
  );
  const state = {
    user: { userId: "owner-one" },
    limited: false,
    beforeBatch: null,
  };
  sql
    .prepare("INSERT INTO nonprofits VALUES (?,?,?)")
    .run("n-one", "One nonprofit", "one");
  sql
    .prepare("INSERT INTO nonprofits VALUES (?,?,?)")
    .run("n-two", "Two nonprofit", "two");
  const event = JSON.stringify({
    name: "Event one",
    eventType: "hybrid",
    items: [],
    orders: [],
  });
  sql
    .prepare("INSERT INTO auctions VALUES (?,?,?,?)")
    .run("event-one", "owner-one", event, "n-one");
  sql
    .prepare("INSERT INTO auctions VALUES (?,?,?,?)")
    .run("event-two", "owner-two", event, "n-two");
  class Prepared {
    constructor(text, values = []) {
      this.text = text;
      this.values = values;
    }
    bind(...values) {
      return new Prepared(this.text, values);
    }
    execute() {
      const result = sql.prepare(this.text).run(...this.values);
      return { success: true, meta: { changes: Number(result.changes) } };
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
        const results = rows.map((row) => row.execute());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const mocks = {
    "lib/auth": { getAppUser: async () => state.user },
    "lib/nonprofits": { database: () => db },
    "lib/security/rate-limit": {
      trustedMutationOrigin: (req) =>
        req.headers.get("origin") === new URL(req.url).origin,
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
    const localRequire = (name) =>
      name.startsWith("@/")
        ? load(name.slice(2) + ".ts")
        : name.startsWith(".")
          ? load(resolve(dirname(full), name + ".ts"))
          : nativeRequire(name);
    new Function("require", "module", "exports", output)(
      localRequire,
      loadedModule,
      loadedModule.exports,
    );
    return loadedModule.exports;
  }
  const route = load("app/api/event-operations/route.ts");
  const post = async (body, origin = "https://sandbox.example.org") => {
    const response = await route.POST(
      new Request("https://sandbox.example.org/api/event-operations", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ auctionId: "event-one", ...body }),
      }),
    );
    return { status: response.status, body: await response.json() };
  };
  const get = async (auction = "event-one") => {
    const response = await route.GET(
      new Request(
        "https://sandbox.example.org/api/event-operations?auction=" + auction,
      ),
    );
    return {
      status: response.status,
      body: await response.json(),
      headers: response.headers,
    };
  };
  const create = (overrides = {}) =>
    post({
      action: "create",
      id: crypto.randomUUID(),
      task: {
        title: "Confirm the event desk",
        phase: "preparation",
        notes: "Actual setup note",
        responsiblePerson: "Jamie",
        dueAt: 100,
        ...overrides,
      },
    });
  return { sql, state, load, post, get, create, event };
}

test("event task API requires authentication, event ownership and same-origin writes", async () => {
  const f = fixture();
  f.state.user = null;
  assert.equal((await f.get()).status, 401);
  assert.equal((await f.create()).status, 401);
  f.state.user = { userId: "owner-two" };
  assert.equal((await f.get()).status, 403);
  assert.equal((await f.create()).status, 403);
  f.state.user = { userId: "owner-one" };
  assert.equal(
    (await f.post({ action: "seed" }, "https://attacker.example")).status,
    403,
  );
  assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM event_tasks").get().n, 0);
});
test("saved tasks and activity survive reload, and retries never duplicate a task", async () => {
  const f = fixture();
  const request = {
    action: "create",
    id: crypto.randomUUID(),
    task: {
      title: "Review bidder link",
      phase: "preparation",
      responsiblePerson: "Jamie",
      dueAt: 123456,
    },
  };
  assert.equal((await f.post(request)).status, 200);
  assert.equal((await f.post(request)).body.duplicate, true);
  const result = await f.get();
  assert.equal(result.body.tasks.length, 1);
  assert.equal(result.body.activity.length, 1);
  assert.equal(result.body.tasks[0].responsiblePerson, "Jamie");
  assert.equal(result.body.tasks[0].dueAt, 123456);
  assert.match(result.headers.get("cache-control"), /private, no-store/);
  assert.equal(result.body.event.organizationId, "n-one");
  assert.equal(
    (
      await f.post({
        ...request,
        task: { ...request.task, title: "Changed retry" },
      })
    ).status,
    409,
  );
});
test("suggested checklists are event-aware and never overwrite edits or recreate archived tasks", async () => {
  const f = fixture();
  assert.equal((await f.post({ action: "seed" })).body.added, 8);
  assert.equal((await f.post({ action: "seed" })).body.added, 0);
  const task = (await f.get()).body.tasks[0];
  assert.equal(
    (
      await f.post({
        action: "edit",
        id: task.id,
        revision: 1,
        task: {
          title: "Our customized instruction",
          phase: "event_day",
          notes: "Keep this",
        },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await f.post({
        action: "archive",
        id: task.id,
        revision: 2,
        archived: true,
      })
    ).status,
    200,
  );
  assert.equal((await f.post({ action: "seed" })).body.added, 0);
  const saved = (await f.get()).body.tasks.find((row) => row.id === task.id);
  assert.equal(saved.title, "Our customized instruction");
  assert.ok(saved.archivedAt);
  assert.equal(saved.revision, 3);
  assert.equal(
    (
      await f.post({
        action: "archive",
        id: task.id,
        revision: 3,
        archived: false,
      })
    ).status,
    200,
  );
  assert.equal(
    (await f.get()).body.tasks.find((row) => row.id === task.id).archivedAt,
    null,
  );
});
test("completion and reopening preserve audit history and never mutate auction or payment state", async () => {
  const f = fixture();
  await f.create();
  const task = (await f.get()).body.tasks[0];
  assert.equal(
    (
      await f.post({
        action: "status",
        id: task.id,
        revision: 1,
        status: "completed",
      })
    ).status,
    200,
  );
  let saved = (await f.get()).body.tasks[0];
  assert.equal(saved.status, "completed");
  assert.ok(saved.completedAt);
  assert.equal(
    (
      await f.post({
        action: "status",
        id: task.id,
        revision: 1,
        status: "open",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await f.post({
        action: "status",
        id: task.id,
        revision: 2,
        status: "open",
      })
    ).status,
    200,
  );
  saved = (await f.get()).body.tasks[0];
  assert.equal(saved.status, "open");
  assert.equal(saved.completedAt, null);
  assert.equal((await f.get()).body.activity.length, 3);
  assert.equal(
    f.sql.prepare("SELECT state FROM auctions WHERE id=?").get("event-one")
      .state,
    f.event,
  );
});
test("cross-event task IDs and stale concurrent edits cannot overwrite another session", async () => {
  const f = fixture();
  await f.create();
  const task = (await f.get()).body.tasks[0];
  f.state.user = { userId: "owner-two" };
  assert.equal(
    (
      await f.post({
        action: "status",
        auctionId: "event-two",
        id: task.id,
        revision: 1,
        status: "completed",
      })
    ).status,
    404,
  );
  f.state.user = { userId: "owner-one" };
  f.state.beforeBatch = () =>
    f.sql
      .prepare("UPDATE event_tasks SET revision=revision+1 WHERE id=?")
      .run(task.id);
  assert.equal(
    (
      await f.post({
        action: "edit",
        id: task.id,
        revision: 1,
        task: { title: "Stale overwrite", phase: "closeout" },
      })
    ).status,
    409,
  );
  const result = await f.get();
  assert.equal(result.body.tasks[0].title, "Confirm the event desk");
  assert.equal(result.body.activity.length, 1);
});
test("input limits, archived task protection and rate limits prevent unwanted mutations", async () => {
  const f = fixture();
  assert.equal((await f.create({ title: " " })).status, 400);
  assert.equal((await f.create({ dueAt: -1 })).status, 400);
  assert.equal((await f.create({ notes: "x".repeat(13000) })).status, 413);
  f.state.limited = true;
  assert.equal((await f.create()).status, 429);
  f.state.limited = false;
  await f.create();
  const task = (await f.get()).body.tasks[0];
  await f.post({ action: "archive", id: task.id, revision: 1, archived: true });
  assert.equal(
    (
      await f.post({
        action: "status",
        id: task.id,
        revision: 2,
        status: "completed",
      })
    ).status,
    409,
  );
});
test("task capacity is enforced without writing a phantom audit entry", async () => {
  const f = fixture();
  const insert = f.sql.prepare(
    "INSERT INTO event_tasks(id,auction_id,title,phase,created_by,created_at,updated_at) VALUES (?,'event-one','Existing task','preparation','owner-one',1,1)",
  );
  for (let i = 0; i < 200; i++) insert.run(crypto.randomUUID());
  assert.equal((await f.create()).status, 409);
  assert.equal(
    f.sql.prepare("SELECT COUNT(*) n FROM event_tasks").get().n,
    200,
  );
  assert.equal(
    f.sql.prepare("SELECT COUNT(*) n FROM event_task_activity").get().n,
    0,
  );
});
test("suggestions never assume deadlines or assignees, and overdue excludes completed or archived tasks", () => {
  const f = fixture();
  const { suggestedEventTasks, taskIsOverdue } = f.load(
    "lib/event-operations.ts",
  );
  assert.equal(suggestedEventTasks("online_silent").length, 7);
  assert.equal(suggestedEventTasks("live").length, 8);
  assert.ok(
    suggestedEventTasks("hybrid").every(
      (task) => task.dueAt === null && !task.responsiblePerson,
    ),
  );
  assert.equal(
    taskIsOverdue({ status: "open", archivedAt: null, dueAt: 10 }, 20),
    true,
  );
  assert.equal(
    taskIsOverdue({ status: "completed", archivedAt: null, dueAt: 10 }, 20),
    false,
  );
  assert.equal(
    taskIsOverdue({ status: "open", archivedAt: 11, dueAt: 10 }, 20),
    false,
  );
});
