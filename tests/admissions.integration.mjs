import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";

const root = resolve(import.meta.dirname, "..");
const nativeRequire = createRequire(import.meta.url);
const db = new PGlite();
const org = "11111111-1111-4111-8111-111111111111";
const auction = "22222222-2222-4222-8222-222222222222";
const actor = "33333333-3333-4333-8333-333333333333";
const ticket = "44444444-4444-4444-8444-444444444444";
const order = "55555555-5555-4555-8555-555555555555";
const other = "66666666-6666-4666-8666-666666666666";
const original = "2026-12-01T00:00:00Z";
before(async () => {
  // Minimal existing schema: the production migration itself is executed unmodified below.
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values('${actor}');
    create table public.ticket_orders(id uuid primary key,organization_id uuid,auction_id uuid,purchaser_name text,purchaser_email text,status text);
    create table public.event_tickets(id uuid primary key,organization_id uuid,auction_id uuid,order_id uuid references public.ticket_orders,
      ticket_number text unique,attendee_name text,attendee_email text,status text,checked_in_at timestamptz,
      checked_in_by uuid references auth.users,updated_at timestamptz);
    create table public.ticket_checkin_events(id uuid primary key default gen_random_uuid(),ticket_id uuid references public.event_tickets,
      auction_id uuid,action text constraint ticket_checkin_events_action_check check(action in ('checked_in','duplicate_scan','reentry','voided')),
      performed_by uuid references auth.users,occurred_at timestamptz default now(),metadata jsonb default '{}');`);
  const migration = readFileSync(resolve(root, "supabase/migrations/202612300001_event_admission_checkin.sql"), "utf8");
  await db.exec(migration);
  await db.exec(migration); // safely re-applicable
});
beforeEach(async () => {
  await db.exec(`truncate public.ticket_checkin_events,public.event_tickets,public.ticket_orders;
    insert into public.ticket_orders values('${order}','${org}','${auction}','Buyer Name','buyer@example.org','paid');
    insert into public.event_tickets values('${ticket}','${org}','${auction}','${order}','GTK-123456789ABC','Guest Name','guest@example.org','active',null,null,'${original}');`);
});
after(() => db.close());
async function command(overrides = {}) {
  const p = { organization: org, auction, ticket, actor, action: "check_in", expected: original, request: crypto.randomUUID(), reason: "", ...overrides };
  const result = await db.query("select public.gather_admission_command($1,$2,$3,$4,$5,$6,$7,$8) as result", Object.values(p));
  return result.rows[0].result;
}
async function roster(search = "", filter = "all", page = 1, organization = org) {
  return (await db.query("select public.gather_admission_roster($1,$2,$3,$4,$5) as result", [organization, auction, search, filter, page])).rows[0].result;
}
test("paid admissions check in once; retries are idempotent and new scans report duplicate", async () => {
  const request = crypto.randomUUID();
  const first = await command({ request });
  assert.equal(first.outcome, "checked_in");
  assert.deepEqual(await command({ request }), first);
  assert.equal((await command()).outcome, "already_checked_in");
  const data = await roster();
  assert.equal(data.counts.checked_in, 1);
  assert.equal(data.activity.length, 2);
  assert.deepEqual(data.activity.map(a => a.action).sort(), ["checked_in", "duplicate_scan"]);
});
test("complimentary and partially-refunded orders allow active admissions only", async () => {
  for (const status of ["complimentary", "partially_refunded"]) {
    await db.query("update public.ticket_orders set status=$1", [status]);
    const current = (await roster()).rows[0].updated_at;
    const first = await command({ expected: current }); assert.equal(first.outcome, "checked_in");
    assert.equal((await command({ action: "undo", expected: first.updatedAt, reason: "Guest has not arrived" })).outcome, "undone");
  }
  await db.exec("update public.event_tickets set status='refunded'");
  assert.equal((await command()).outcome, "blocked");
});
test("unpaid, expired, failed, cancelled and refunded orders cannot admit or undo", async () => {
  for (const status of ["reserved", "checkout_open", "failed", "expired", "cancelled", "refunded"]) {
    await db.query("update public.ticket_orders set status=$1", [status]);
    assert.equal((await command()).outcome, "blocked");
    assert.equal((await command({ action: "undo", reason: "Correction needed" })).outcome, "blocked");
  }
  assert.equal((await roster()).counts.blocked, 1);
});
test("void, cancelled, refunded and inconsistent ticket state are blocked", async () => {
  for (const status of ["void", "cancelled", "refunded", "checked_in"]) {
    await db.query("update public.event_tickets set status=$1", [status]);
    assert.equal((await command()).outcome, "blocked");
  }
  await db.exec("update public.event_tickets set status='active',checked_in_at=now()");
  assert.equal((await command()).outcome, "blocked");
});
test("stale mutations and cross-event/org requests cannot change a ticket", async () => {
  assert.equal((await command({ expected: "2020-01-01T00:00:00Z" })).outcome, "stale");
  assert.equal((await command({ organization: other })).outcome, "not_found");
  assert.equal((await command({ auction: other })).outcome, "not_found");
  await db.query("update public.ticket_orders set organization_id=$1", [other]);
  assert.equal((await command()).outcome, "not_found");
  const data = await roster(); assert.equal(data.rows.length, 0); assert.equal(data.counts.total, 0);
});
test("undo requires a reason and current revision, retaining original arrival and correction", async () => {
  const first = await command();
  await assert.rejects(command({ action: "undo", expected: first.updatedAt, reason: "" }), /Invalid admission/);
  assert.equal((await command({ action: "undo", reason: "Wrong guest selected" })).outcome, "stale");
  const undo = await command({ action: "undo", expected: first.updatedAt, reason: "Wrong guest selected" });
  assert.equal(undo.outcome, "undone");
  const data = await roster(); assert.equal(data.counts.ready, 1);
  assert.equal(data.activity.find(a => a.action === "checkin_undone").reason, "Wrong guest selected");
  assert.equal(data.activity.find(a => a.action === "checked_in").performed_by, actor);
  assert.equal((await db.query("select status from public.ticket_orders")).rows[0].status, "paid");
});
test("request key cannot be reused across actor/action/scope or details", async () => {
  const request = crypto.randomUUID(); const first = await command({ request });
  assert.equal((await command({ request, action: "undo", reason: "Wrong guest selected", expected: first.updatedAt })).outcome, "request_conflict");
  assert.equal((await command({ request, organization: other })).outcome, "request_conflict");
  assert.equal((await roster()).activity.length, 1);
});
test("audit write failure rolls back the admission change", async () => {
  await db.exec(`create function public.fail_audit() returns trigger language plpgsql as $$ begin raise exception 'audit unavailable'; end $$;
    create trigger fail_audit before insert on public.ticket_checkin_events for each row execute function public.fail_audit();`);
  try { await assert.rejects(command(), /audit unavailable/); assert.equal((await roster()).counts.ready, 1); }
  finally { await db.exec("drop trigger fail_audit on public.ticket_checkin_events; drop function public.fail_audit()"); }
});
test("roster search is literal, paginated and scoped, without secret token hashes", async () => {
  assert.equal((await roster("Guest Name")).total, 1);
  assert.equal((await roster("BUYER@EXAMPLE.ORG")).total, 1);
  assert.equal((await roster("GTK-123456789ABC")).total, 1);
  assert.equal((await roster("%" )).total, 0);
  assert.equal((await roster("' OR true --")).total, 0);
  assert.equal((await roster("", "checked_in")).total, 0);
  assert.equal((await roster("", "all", 1, other)).total, 0);
  await db.exec(`insert into public.event_tickets select gen_random_uuid(),'${org}','${auction}','${order}','GTK-'||i,'Guest '||i,null,'active',null,null,now() from generate_series(1,55) i;`);
  const first = await roster(), second = await roster("", "all", 2);
  assert.equal(first.total, 56); assert.equal(first.rows.length, 50); assert.equal(second.rows.length, 6);
  assert.equal(new Set([...first.rows, ...second.rows].map(r => r.id)).size, 56);
  assert.equal("secure_token_hash" in first.rows[0], false);
});
test("admission RPCs cannot be executed by anonymous or authenticated clients", async () => {
  const signature = "public.gather_admission_command(uuid,uuid,uuid,uuid,text,timestamp with time zone,uuid,text)";
  for (const role of ["anon", "authenticated", "service_role"]) {
    assert.equal((await db.query("select has_function_privilege($1,$2,'execute') as allowed", [role, signature])).rows[0].allowed, role === "service_role");
    assert.equal((await db.query("select has_function_privilege($1,'public.gather_admission_roster(uuid,uuid,text,text,integer)','execute') as allowed", [role])).rows[0].allowed, role === "service_role");
  }
});

function apiFixture() {
  const state = { user: { userId: actor }, managed: true, limited: false, calls: [] };
  const cache = new Map();
  const stubs = {
    "@/lib/auth": { getAppUser: async () => state.user },
    "@/lib/organizer-access": { managedAuction: async () => state.managed ? { user: state.user, nonprofit: { id: org, name: "Nonprofit", slug: "nonprofit" }, auction: { name: "Event" } } : null },
    "@/lib/security/rate-limit": { trustedMutationOrigin: r => r.headers.get("origin") === new URL(r.url).origin, rateLimitResponse: async () => state.limited ? Response.json({ error: "Limited" }, { status: 429 }) : null },
    "@/lib/supabase/admin": { createSupabaseAdminClient: () => ({ rpc: async (name, p) => {
      state.calls.push({ name, p });
      try {
        const data = name === "gather_admission_roster" ? await roster(p.p_search, p.p_filter, p.p_page, p.p_organization) : await command({ organization: p.p_organization, auction: p.p_auction, ticket: p.p_ticket, actor: p.p_actor, action: p.p_action, expected: p.p_expected, request: p.p_request, reason: p.p_reason });
        return { data, error: null };
      } catch { return { data: null, error: { message: "database error" } }; }
    } }) },
  };
  function load(file) {
    file = resolve(file); if (cache.has(file)) return cache.get(file).exports;
    const loaded = { exports: {} }; cache.set(file, loaded);
    const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    new Function("require", "module", "exports", code)(name => stubs[name] || (name.startsWith("@/") ? load(resolve(root, name.slice(2) + ".ts")) : name.startsWith(".") ? load(resolve(dirname(file), name + ".ts")) : nativeRequire(name)), loaded, loaded.exports);
    return loaded.exports;
  }
  return { state, api: load(resolve(root, "app/api/tickets/check-in/route.ts")) };
}
const url = `https://sandbox.gatherforgood.bid/api/tickets/check-in?auction=${auction}`;
const payload = () => ({ auctionId: auction, ticketId: ticket, action: "check_in", expectedUpdatedAt: original, requestKey: crypto.randomUUID() });
const post = (body, origin = "https://sandbox.gatherforgood.bid") => new Request(url, { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
test("API requires authentication, ownership, same-origin writes and rate limits", async () => {
  const { state, api } = apiFixture();
  state.user = null; assert.equal((await api.GET(new Request(url))).status, 401);
  assert.equal((await api.POST(post(payload()))).status, 401);
  state.user = { userId: actor }; state.managed = false;
  assert.equal((await api.GET(new Request(url))).status, 403);
  assert.equal((await api.POST(post(payload()))).status, 403);
  state.managed = true;
  assert.equal((await api.POST(post(payload(), "https://evil.example"))).status, 403);
  state.limited = true;
  assert.equal((await api.POST(post(payload()))).status, 429);
  assert.equal(state.calls.length, 0);
});
test("API rejects forged organization/actor fields and invalid payloads, scopes RPC parameters", async () => {
  const { state, api } = apiFixture();
  assert.equal((await api.POST(post({ ...payload(), organizationId: other }))).status, 400);
  assert.equal((await api.POST(post({ ...payload(), actor: other }))).status, 400);
  assert.equal((await api.POST(post({ ...payload(), action: "undo", reason: "" }))).status, 400);
  assert.equal((await api.POST(post({ ...payload(), reason: "x".repeat(3000) }))).status, 413);
  const response = await api.POST(post(payload())); assert.equal(response.status, 200);
  assert.equal((await response.json()).outcome, "checked_in");
  assert.equal(state.calls[0].p.p_organization, org); assert.equal(state.calls[0].p.p_actor, actor);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const rosterResponse = await api.GET(new Request(url)); assert.equal(rosterResponse.status, 200);
  assert.equal((await rosterResponse.json()).counts.checked_in, 1);
});
