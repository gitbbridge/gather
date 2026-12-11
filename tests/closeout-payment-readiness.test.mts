import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('winner invoices require a ready nonprofit payment account', () => {
  const route = readFileSync(new URL('../app/api/closeout/route.ts', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../app/closeout/closeout-client.tsx', import.meta.url), 'utf8');
  assert.match(route, /account\?\.status!=='ready'/);
  assert.match(route, /Finish Stripe setup before creating and emailing winner invoices/);
  assert.match(client, /!data\.auction\.paymentReady/);
  assert.match(client, /Stripe setup required/);
});
