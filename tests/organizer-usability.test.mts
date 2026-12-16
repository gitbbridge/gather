import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('organizer navigation uses comfortable labels and 48px targets', async () => {
  const shell = await read('components/organizer-shell.tsx');
  assert.match(shell, /min-h-12 items-center gap-3 rounded-lg px-3 text-base/);
  assert.match(shell, /min-h-12 cursor-pointer[^>]+text-base/);
});

test('onboarding progress and primary actions remain readable', async () => {
  const onboarding = await read('app/onboarding/onboarding-client.tsx');
  assert.match(onboarding, /aria-label="Setup progress"/);
  assert.match(onboarding, /className="h-12 px-6 text-base"/);
  assert.match(onboarding, /hasCustomItems = draft\.items\.some/);
  assert.match(onboarding, /Give Holidays claim workflow only/);
});

test('organizers get a dedicated item editing path', async () => {
  const client = await read('app/auction-app.tsx');
  const route = await read('app/api/auction/route.ts');
  assert.match(client, /setModal\("edit-item"\)/);
  assert.match(client, />\s*Edit item\s*</);
  assert.match(client, /act\(editingItem \? "update_item" : "item"/);
  assert.match(route, /if \(x\.action === "update_item"\)/);
  assert.match(route, /Pricing and tax settings cannot change after bidding begins/);
  assert.match(client, /Visible to bidders/);
  assert.match(client, /Charge sales tax/);
  assert.match(client, /Remove item/);
});

test('dashboard item count has correct singular grammar', async () => {
  const dashboard = await read('components/tailwind-ui/admin-dashboard.tsx');
  assert.match(dashboard, /auction\.items === 1 \? "" : "s"/);
});

test('organizers can duplicate custom items into safe drafts', async () => {
  const client = await read('app/auction-app.tsx');
  const route = await read('app/api/auction/route.ts');
  assert.match(client, /act\("duplicate_item", \{ item: i\.id \}\)/);
  assert.match(client, /Draft copy created/);
  assert.match(route, /if \(x\.action === "duplicate_item"\)/);
  assert.match(route, /isPublished: false/);
  assert.match(route, /Give Holidays packages must be added from the package catalog/);
});

test('organizers can search and filter a growing item catalog', async () => {
  const client = await read('app/auction-app.tsx');
  assert.match(client, /aria-label="Search auction items"/);
  assert.match(client, /aria-label="Filter items by status"/);
  assert.match(client, /manageStatus === "draft"/);
  assert.match(client, /manageStatus === "bids"/);
  assert.match(client, /No auction items match these filters/);
});

test('organizers can publish and unpublish untouched items from the catalog', async () => {
  const client = await read('app/auction-app.tsx');
  const route = await read('app/api/auction/route.ts');
  assert.match(client, /act\("publish_item", \{ item: i\.id, publish \}\)/);
  assert.match(client, /Item moved to drafts/);
  assert.match(client, /!i\.bidCount && !i\.sold/);
  assert.match(route, /item\.bids\.length \|\| item\.sold/);
  assert.match(route, /Items with bids or purchases cannot be changed/);
});

test('organizers can preview bidder-facing item details without bidding', async () => {
  const client = await read('app/auction-app.tsx');
  assert.match(client, /openItem\(i, true\)/);
  assert.match(client, /Organizer preview/);
  assert.match(client, /Bidding and purchase actions are disabled here/);
  assert.match(client, /!previewingItem && <form/);
  assert.match(client, /Draft item · not visible to bidders/);
});

test('organizers can sort the item catalog for common event tasks', async () => {
  const client = await read('app/auction-app.tsx');
  assert.match(client, /aria-label="Sort auction items"/);
  assert.match(client, /manageSort === "title"/);
  assert.match(client, /manageSort === "value"/);
  assert.match(client, /manageSort === "bids"/);
  assert.match(client, /manageSort === "closing"/);
});

test('organizers can publish filtered drafts in one reviewed batch', async () => {
  const client = await read('app/auction-app.tsx');
  const route = await read('app/api/auction/route.ts');
  assert.match(client, /act\("publish_drafts", \{ itemIds: filteredDraftIds \}\)/);
  assert.match(client, /Publish \$\{filteredDraftIds\.length\} filtered draft/);
  assert.match(route, /if \(x\.action === "publish_drafts"\)/);
  assert.match(route, /Only draft items can be published in bulk/);
  assert.match(route, /for \(const draft of drafts\) draft\.isPublished = true/);
});

test('auction scheduling is editable and enforced before bidding opens', async () => {
  const client = await read('app/auction-app.tsx');
  const route = await read('app/api/auction/route.ts');
  assert.match(client, /name="openAt"/);
  assert.match(client, /name="closeAt"/);
  assert.match(client, /After bidding begins, the closing time may only be extended/);
  assert.match(client, /now < a\.starts \|\| now >= current\.ends/);
  assert.match(client, /Auction has not opened/);
  assert.match(route, /This auction is not open yet/);
  assert.match(route, /The opening time cannot change after bidding begins/);
  assert.match(route, /The closing time can only be extended after bidding begins/);
});

test('last-minute bidding rules are configurable and remain consistent after bids', async () => {
  const client = await read('app/auction-app.tsx');
  const route = await read('app/api/auction/route.ts');
  assert.match(client, /name="bidExtensionMinutes"/);
  assert.match(client, /Use 0 to disable extensions/);
  assert.match(route, /a\.bidExtensionMinutes \?\? 2/);
  assert.match(route, /if \(item!\.ends > a\.ends\) a\.ends = item!\.ends/);
  assert.match(route, /Bid extension rules cannot change after bidding begins/);
});

test('outbid bidders receive platform alerts and transactional email', async () => {
  const client = await read('app/auction-app.tsx');
  const route = await read('app/api/auction/route.ts');
  assert.match(route, /templateId: "outbid"/);
  assert.match(route, /You have been outbid on \$\{item!\.title\}/);
  assert.match(route, /outbidUserId = uid/);
  assert.match(client, /toast\.warning\(notification\.message\)/);
  assert.match(client, /unreadNotifications/);
  assert.match(client, /registered email\. SMS alerts are not connected yet/);
});
