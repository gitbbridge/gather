import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('unpaid winner reminders open the invoice payment destination', () => {
  const route = readFileSync(new URL('../app/api/messages/announcements/route.ts', import.meta.url), 'utf8');
  const closeout = readFileSync(new URL('../app/closeout/closeout-client.tsx', import.meta.url), 'utf8');
  const messages = readFileSync(new URL('../app/messages/messages-client.tsx', import.meta.url), 'utf8');
  assert.match(route, /input\.audience === "unpaid_winners" \? "\/my-wins"/);
  assert.match(closeout, /Remind \{unpaidCount\} unpaid winner/);
  assert.match(closeout, /audience=unpaid_winners/);
  assert.match(messages, /params\.audience === "unpaid_winners"/);
});
