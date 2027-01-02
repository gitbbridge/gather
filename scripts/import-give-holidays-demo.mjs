import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const SANDBOX = 'https://ysxbxhfvmuvrnmaujqha.supabase.co';
const MARKER = 'give-holidays-demo-2027-01-01';
const required = ['package_code','status','title','destination','region','category','description','named_hotels','inclusions','exclusions','nights','guests','room_type','wholesale_cost_cents','nonprofit_cost_cents','markup_cents','retail_stated_value_cents','starting_bid_cents','buy_now_cents','quantity_available','booking_terms','expiration_terms','blackout_terms','cancellation_terms','refund_terms','redemption_terms','internal_notes'];

export function parseCsv(input) {
  const rows = []; let row = [], value = '', quoted = false, closed = false;
  const source = input.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else value += char;
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(value); value = ''; closed = false;
      if (char !== ',') { if (row.some(x => x !== '')) rows.push(row); row = []; if (char === '\r' && source[i + 1] === '\n') i++; }
    } else if (char === '"' && !value && !closed) quoted = true;
    else { if (closed || char === '"') throw Error('Invalid CSV quoting.'); value += char; }
  }
  if (quoted) throw Error('Unclosed CSV quote.');
  if (value || row.length || closed) { row.push(value); rows.push(row); }
  const headers = rows.shift() || [];
  if (new Set(headers).size !== headers.length || required.some(key => !headers.includes(key))) throw Error('Missing or duplicate CSV columns.');
  return rows.map((cells, index) => {
    if (cells.length !== headers.length) throw Error(`CSV row ${index + 2} has the wrong number of fields.`);
    return Object.fromEntries(headers.map((key, i) => [key, cells[i].trim()]));
  });
}

export function demoRecords(rows) {
  const codes = new Set();
  const integer = (value, field, optional = false) => {
    if (optional && value === '') return 0;
    if (!/^\d+$/.test(value || '') || !Number.isSafeInteger(Number(value)) || Number(value) > 100_000_000) throw Error(`Invalid integer in ${field}.`);
    return Number(value);
  };
  return rows.map(row => {
    if (row.status !== 'draft_demo') throw Error('Only draft_demo input is accepted.');
    const code = row.package_code.toUpperCase();
    if (!/^[A-Z0-9_-]{2,30}$/.test(code) || codes.has(code)) throw Error('Invalid or duplicate package code.');
    codes.add(code);
    for (const field of ['title','destination','region','category']) if (!row[field] || row[field].length > (field === 'title' ? 140 : 100)) throw Error(`Invalid ${field}.`);
    const wholesale = integer(row.wholesale_cost_cents, 'wholesale_cost_cents');
    const markup = integer(row.markup_cents, 'markup_cents');
    const nonprofit = integer(row.nonprofit_cost_cents, 'nonprofit_cost_cents');
    if (wholesale + markup !== nonprofit) throw Error(`Cost reconciliation failed for ${code}.`);
    const quantity = integer(row.quantity_available, 'quantity_available');
    if (quantity > 10000) throw Error('Quantity exceeds the catalogue limit.');
    const nights = integer(row.nights, 'nights');
    const guests = integer(row.guests, 'guests');
    const lead = row.booking_terms.match(/(?:at least|minimum(?: of)?)\s+(\d+)\s+days/i);
    return {
      provider_code: code, slug: `demo-${code.toLowerCase().replace(/_/g, '-')}`,
      destination: row.destination, region: row.region, title: row.title, category: row.category,
      summary: row.description, card_description: row.description, full_description: row.description,
      included: row.inclusions, not_included: row.exclusions,
      // All images remain pending until approved image URLs are supplied.
      image_url: null, hero_image_url: null, gallery_urls: [],
      wholesale_cost_cents: wholesale, platform_markup_cents: markup,
      fair_market_value_cents: integer(row.retail_stated_value_cents, 'retail_stated_value_cents', true),
      suggested_starting_bid_cents: integer(row.starting_bid_cents, 'starting_bid_cents'),
      buy_now_price_cents: integer(row.buy_now_cents, 'buy_now_cents', true) || null,
      minimum_sale_floor_cents: nonprofit, inventory_total: quantity, inventory_sold: 0,
      stay_length: `${nights} night${nights === 1 ? '' : 's'}`, occupancy: `${guests} guest${guests === 1 ? '' : 's'}`, room_type: row.room_type,
      expiration_date: null, booking_lead_time_days: lead ? Number(lead[1]) : null,
      cancellation_terms: row.cancellation_terms, refund_terms: row.refund_terms,
      redemption_instructions: row.redemption_terms, supplier_name: 'Give Holidays',
      internal_notes: `[${MARKER}]\n${row.internal_notes}`,
      status: 'draft', is_active: false, direct_offer_eligible: false, direct_offer_authorized_quantity: 0,
      terms: {demo: true, namedHotels: row.named_hotels, bookingTerms: row.booking_terms,
        validity: row.expiration_terms, blackoutDates: row.blackout_terms, nights: `${nights}`, guests: `${guests}`},
    };
  });
}

async function main() {
  const input = process.argv[2];
  if (!input || input.startsWith('--')) throw Error('Supply the local CSV filename; add --apply to insert sandbox drafts.');
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') !== SANDBOX) throw Error('This importer only supports the isolated Gather sandbox.');
  const records = demoRecords(parseCsv(await readFile(input, 'utf8')));
  if (!records.length) throw Error('The catalogue has no packages.');
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!secret) throw Error('Sandbox server credentials are required.');
  const client = createClient(SANDBOX, secret, {auth: {persistSession: false, autoRefreshToken: false}});
  const existing = await client.from('travel_packages').select('provider_code,status,is_active,internal_notes').in('provider_code', records.map(row => row.provider_code));
  if (existing.error) throw Error(`Unable to check existing sandbox packages: ${existing.error.code}`);
  for (const row of existing.data) if (!row.internal_notes?.startsWith(`[${MARKER}]`) || row.is_active || row.status !== 'draft') throw Error(`Refusing to overwrite an existing package: ${row.provider_code}`);
  const present = new Set(existing.data.map(row => row.provider_code));
  const pending = records.filter(row => !present.has(row.provider_code));
  console.log(JSON.stringify({mode: process.argv.includes('--apply') ? 'apply' : 'dry-run', packages: records.length, newDrafts: pending.length, existingDraftsPreserved: present.size, missingValues: records.filter(row => !row.fair_market_value_cents).length, photosPending: records.length}));
  if (!process.argv.includes('--apply')) return;
  // One atomic INSERT. Never update existing records, activation, inventory sales or auction items.
  if (pending.length) {
    const result = await client.from('travel_packages').insert(pending).select('id,provider_code,status,is_active');
    if (result.error) throw Error(`Sandbox draft insert failed: ${result.error.code}`);
    if (result.data.length !== pending.length) throw Error('Unexpected import result count.');
  }
  const verified = await client.from('travel_packages').select('id,status,is_active').in('provider_code', records.map(row => row.provider_code));
  if (verified.error || verified.data?.length !== records.length || verified.data.some(row => row.is_active || row.status !== 'draft')) throw Error('Sandbox draft verification failed.');
  const visible = await client.from('give_holidays_catalog').select('id').in('id', verified.data.map(row => row.id));
  if (visible.error || visible.data?.length) throw Error('Demo drafts unexpectedly appeared in the active catalogue.');
  console.log(`Verified ${verified.data.length} inactive sandbox drafts; none appear in the active catalogue.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
