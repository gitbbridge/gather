import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function fixture() {
  const state = { user: { userId: 'owner' }, auction: null, organization: null, rows: [], queries: [] };
  const stubs = {
    '@/lib/auth': { getAppUser: async () => state.user },
    '@/lib/organizer-access': {
      managedAuction: async id => state.auction?.row.id === id ? state.auction : null,
      managedOrganization: async id => state.organization?.nonprofit.id === id ? state.organization : null,
    },
    '@/lib/nonprofits': { database: () => ({ prepare: query => ({ bind: (...args) => ({ first: async () => { state.queries.push({ query, args }); return state.rows.shift() || null; } }) }) }) },
  };
  const module = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL('../lib/organizer-context.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', code)(name => stubs[name], module, module.exports);
  const nonprofit = { id: 'org', owner: 'owner', name: 'Our nonprofit', slug: 'our-nonprofit' };
  state.auction = { row: { id: 'event', nonprofit_id: 'org' }, auction: { name: 'Our auction' }, nonprofit };
  state.organization = { nonprofit };
  return { state, context: module.exports.organizerContext };
}

test('explicit managed event preserves nonprofit identity and owner-only profile editing', async () => {
  const { state, context } = fixture();
  const result = await context({ auction: 'event', organization: 'org' });
  assert.equal(result.auctionId, 'event');
  assert.equal(result.organizationName, 'Our nonprofit');
  assert.equal(result.canEditOrganization, true);
  state.user = { userId: 'platform-admin' };
  assert.equal((await context({ auction: 'event' })).canEditOrganization, false);
  assert.equal(state.queries.length, 0);
});

test('missing sign-in, inaccessible event and mismatched nonprofit never fall back to other data', async () => {
  const { state, context } = fixture();
  assert.equal(await context({ auction: 'unknown' }), null);
  assert.equal(await context({ auction: 'event', organization: 'other' }), null);
  assert.equal(await context({ organization: 'other' }), null);
  state.user = null;
  assert.equal(await context(), null);
  assert.equal(state.queries.length, 0);
});

test('nonprofit-only navigation chooses an event inside that managed nonprofit', async () => {
  const { state, context } = fixture();
  state.rows.push({ id: 'event' });
  assert.equal((await context({ organization: 'org' })).auctionId, 'event');
  assert.match(state.queries[0].query, /WHERE nonprofit_id=\?/);
  assert.deepEqual(state.queries[0].args, ['org']);
});

test('nonprofit without events still has a usable settings workspace', async () => {
  const { context } = fixture();
  const result = await context({ organization: 'org' });
  assert.equal(result.auctionId, '');
  assert.equal(result.organizationId, 'org');
  assert.equal(result.canEditOrganization, true);
});

test('default workspace only searches the signed-in users own events and nonprofits', async () => {
  const { state, context } = fixture();
  state.rows.push(null, { id: 'org' }, null);
  assert.equal((await context()).organizationId, 'org');
  assert.match(state.queries[0].query, /WHERE owner=\?/);
  assert.match(state.queries[0].query, /ORDER BY rowid DESC/);
  assert.match(state.queries[1].query, /WHERE owner=\?/);
  assert.deepEqual(state.queries.slice(0, 2).map(q => q.args), [['owner'], ['owner']]);
});
