import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('winner checkout builds return URLs from the current trusted request origin', () => {
  const route = readFileSync(new URL('../app/api/invoices/checkout/route.ts', import.meta.url), 'utf8');
  assert.match(route, /const origin = new URL\(request\.url\)\.origin/);
  assert.match(route, /success_url: `\$\{origin\}\/my-wins\?payment=success&session_id=\{CHECKOUT_SESSION_ID\}`/);
});

test('My Wins polls for webhook-confirmed payment and explains failures', () => {
  const client = readFileSync(new URL('../app/my-wins/my-wins-client.tsx', import.meta.url), 'utf8');
  const invoices = readFileSync(new URL('../app/api/invoices/route.ts', import.meta.url), 'utf8');
  assert.match(invoices, /stripe_checkout_session_id/);
  assert.match(invoices, /last_payment_error/);
  assert.match(client, /Confirming your payment securely with Stripe/);
  assert.match(client, /invoice\?\.status==='paid'/);
  assert.match(client, /Payment was not completed/);
});
