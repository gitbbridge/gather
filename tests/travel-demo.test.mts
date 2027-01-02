import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoRecords, parseCsv } from '../scripts/import-give-holidays-demo.mjs';
import { cataloguePackage } from '../lib/travel-package-display.ts';

const row = () => ({package_code:'GH-DEMO-3N',status:'draft_demo',title:'Charleston getaway',destination:'Charleston',region:'South Carolina',category:'City',description:'A three-night stay.',named_hotels:'Named hotel A; named hotel B',inclusions:'Hotel and tour',exclusions:'Flights',nights:'3',guests:'2',room_type:'King',wholesale_cost_cents:'90000',markup_cents:'50000',nonprofit_cost_cents:'140000',retail_stated_value_cents:'',starting_bid_cents:'175000',buy_now_cents:'',quantity_available:'50',booking_terms:'Book at least 45 days ahead.',expiration_terms:'Travel within 12 months.',blackout_terms:'Holiday weekends',cancellation_terms:'See agreement',refund_terms:'See terms',redemption_terms:'Contact concierge',internal_notes:'PRIVATE-NOTES'});

test('demo import preserves supplied facts and keeps missing values unset and packages inactive', () => {
  const [record] = demoRecords([row()]);
  assert.equal(record.status, 'draft'); assert.equal(record.is_active, false);
  assert.equal(record.direct_offer_eligible, false); assert.equal(record.inventory_sold, 0);
  assert.equal(record.fair_market_value_cents, 0); assert.equal(record.buy_now_price_cents, null);
  assert.equal(record.minimum_sale_floor_cents, 140000);
  assert.equal(record.stay_length, '3 nights'); assert.equal(record.booking_lead_time_days, 45);
  assert.equal(record.terms.validity, 'Travel within 12 months.');
  assert.equal(record.terms.namedHotels, row().named_hotels); assert.equal(record.terms.demo, true);
});

test('import rejects invalid costs, duplicate codes, live status and decimal cents', () => {
  assert.throws(() => demoRecords([{...row(),nonprofit_cost_cents:'1'}]), /reconciliation/);
  assert.throws(() => demoRecords([row(),row()]), /duplicate/);
  assert.throws(() => demoRecords([{...row(),status:'active'}]), /draft_demo/);
  assert.throws(() => demoRecords([{...row(),starting_bid_cents:'100.5'}]), /integer/);
});

test('CSV parser handles quoted commas, multiline descriptions and rejects malformed rows', () => {
  const headers = Object.keys(row());
  const quote = (s:string) => '"' + s.replaceAll('"','""') + '"';
  const values = {...row(),description:'A trip, with "views"\nand a tour'};
  const csv = headers.join(',') + '\r\n' + Object.values(values).map(quote).join(',') + '\r\n';
  assert.equal(parseCsv(csv)[0].description, values.description);
  assert.throws(() => parseCsv(headers.join(',') + '\n"unfinished'), /Unclosed/);
  assert.throws(() => parseCsv(headers.join(',') + '\nshort,row'), /number of fields/);
});

test('catalogue projection cannot serialize private economics or internal notes', () => {
  const [record] = demoRecords([row()]);
  const projected = cataloguePackage({...record,id:'demo-id',terms:{...record.terms,wholesale:'PRIVATE-TERM'},supplier_reference:'PRIVATE-REFERENCE'});
  const json = JSON.stringify(projected);
  for (const secret of ['PRIVATE-NOTES','PRIVATE-TERM','PRIVATE-REFERENCE','wholesale','platform_markup','internal_notes','supplier_reference']) assert.ok(!json.includes(secret), secret);
  assert.equal(projected.demo, true); assert.equal(projected.namedHotels, row().named_hotels);
  assert.equal(projected.expirationTerms, row().expiration_terms);
});
