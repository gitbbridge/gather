import { createReadStream } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { tmpdir } from "node:os";
import { createClient } from "@supabase/supabase-js";

const [mode, source, yearText] = process.argv.slice(2);
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceRole = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!supabaseUrl || !serviceRole) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required.");
if (!mode || !source || !["zip", "leaders"].includes(mode)) throw new Error("Usage: node scripts/import-capacity-public-data.mjs <zip|leaders> <file-or-url> [tax-year]");
const client = createClient(supabaseUrl, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } });

function csvRow(line) {
  const values = [];
  let current = "", quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') { current += '"'; index++; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) { values.push(current); current = ""; }
    else current += char;
  }
  values.push(current);
  return values;
}

async function localSource(value) {
  if (!/^https?:\/\//i.test(value)) return { path: value, cleanup: false };
  const directory = join(tmpdir(), `gather-capacity-${crypto.randomUUID()}`);
  await mkdir(directory, { recursive: true });
  const path = join(directory, basename(new URL(value).pathname) || "capacity-source.csv");
  const response = await fetch(value);
  if (!response.ok) throw new Error(`Unable to download source (${response.status}).`);
  await writeFile(path, Buffer.from(await response.arrayBuffer()));
  return { path, cleanup: true, directory };
}

async function upsertChunks(table, rows, onConflict) {
  for (let index = 0; index < rows.length; index += 500) {
    const { error } = await client.from(table).upsert(rows.slice(index, index + 500), { onConflict });
    if (error) throw error;
    process.stdout.write(`\r${Math.min(index + 500, rows.length)}/${rows.length}`);
  }
  process.stdout.write("\n");
}

async function importZip(path, taxYear) {
  if (!Number.isInteger(taxYear) || taxYear < 2000 || taxYear > 2100) throw new Error("A valid tax year is required for ZIP imports.");
  const input = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  let headers;
  const totals = new Map();
  for await (const line of input) {
    if (!headers) { headers = csvRow(line).map((value) => value.trim().toLowerCase()); continue; }
    const values = csvRow(line), row = Object.fromEntries(headers.map((header, index) => [header, values[index]]));
    const zip = String(row.zipcode || row.zip || "").padStart(5, "0");
    if (!/^\d{5}$/.test(zip) || zip === "00000") continue;
    const stub = Number(row.agi_stub ?? row.stub ?? 0);
    const returns = Number(row.n1 || 0);
    const agiThousands = Number(row.a00100 || 0);
    const current = totals.get(zip) || { returns: 0, agiThousands: 0, highIncomeReturns: 0 };
    if (stub === 0) { current.returns = returns; current.agiThousands = agiThousands; }
    else if (stub >= 5) current.highIncomeReturns += returns;
    totals.set(zip, current);
  }
  const ranked = [...totals.entries()].map(([zip, value]) => ({ zip, ...value, average: value.returns ? Math.round(value.agiThousands * 1000 / value.returns) : 0 })).filter((row) => row.returns > 0).sort((a, b) => a.average - b.average);
  const sourceUrl = /^https?:\/\//i.test(source) ? source : "https://www.irs.gov/statistics/soi-tax-stats-individual-income-tax-statistics-zip-code-data-soi";
  const rows = ranked.map((row, index) => ({
    zip_code: row.zip,
    tax_year: taxYear,
    returns_count: row.returns,
    average_agi_dollars: row.average,
    high_income_return_share: row.returns ? Number((row.highIncomeReturns / row.returns).toFixed(5)) : null,
    national_income_percentile: Math.round(index / Math.max(1, ranked.length - 1) * 100),
    source_version: `IRS SOI ${taxYear}`,
    source_url: sourceUrl,
  }));
  await upsertChunks("capacity_zip_statistics", rows, "zip_code,tax_year");
}

async function importLeaders(path) {
  const input = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  const rows = [];
  for await (const line of input) {
    if (!line.trim()) continue;
    const record = JSON.parse(line);
    if (!record.filing_id || !record.ein || !record.organization_name || !record.person_name || !record.normalized_person_name || !record.tax_year || !record.source_url) throw new Error("Leader JSONL records require filing_id, ein, organization_name, person_name, normalized_person_name, tax_year, and source_url.");
    rows.push({ ...record, title: record.title || "" });
    if (rows.length === 500) { await upsertChunks("capacity_nonprofit_leaders", rows.splice(0), "filing_id,normalized_person_name,title"); }
  }
  if (rows.length) await upsertChunks("capacity_nonprofit_leaders", rows, "filing_id,normalized_person_name,title");
}

const downloaded = await localSource(source);
try {
  if (mode === "zip") await importZip(downloaded.path, Number(yearText));
  else await importLeaders(downloaded.path);
} finally {
  if (downloaded.cleanup) await rm(downloaded.directory, { recursive: true, force: true });
}
