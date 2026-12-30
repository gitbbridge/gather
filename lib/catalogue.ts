import { z } from "zod";
import type { Item } from "./auction";

export const catalogueRow = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(2000),
  donor: z.string().trim().max(100),
  category: z.enum(["Getaways", "Food & drink", "Art & home", "Wellness", "Experiences"]),
  value: z.number().int().min(0).max(100000000),
  start: z.number().int().min(100).max(100000000),
  increment: z.number().int().min(100).max(1000000),
  buyNow: z.number().int().min(0).max(100000000),
  image: z.union([z.literal(""), z.string().url().refine(s => s.startsWith("https://"))]),
}).strict().refine(r => !r.buyNow || r.buyNow >= r.start, "Buy Now must be at least the starting bid.");
export type CatalogueRow = z.infer<typeof catalogueRow>;
export function reorderCatalogue<T extends { id: string }>(items: T[], ids: string[]): T[] {
  if (ids.length !== items.length || new Set(ids).size !== ids.length) throw Error("The catalogue changed. Refresh before arranging items.");
  const byId = new Map(items.map(item => [item.id, item]));
  return ids.map(id => { const item = byId.get(id); if (!item) throw Error("The catalogue changed. Refresh before arranging items."); return item; });
}
export const catalogueTemplate = 'title,description,donor,category,value,start,increment,buyNow,image\r\n"Sample item","Describe inclusions and restrictions","Donor name",Experiences,100.00,30.00,5.00,0,\r\n';

export function catalogueWarnings(item: { description: string; donor: string; image: string; value: number }) {
  return [!item.description.trim() && "Missing description", !item.donor.trim() && "Missing donor", !item.image && "Missing photo", item.value <= 0 && "Missing value"].filter((v): v is string => !!v);
}

// RFC-style quoted fields, including embedded commas, escaped quotes and newlines.
export function parseCatalogueCsv(source: string): CatalogueRow[] {
  if (new TextEncoder().encode(source).length > 250000) throw Error("Choose a CSV file smaller than 250 KB.");
  const rows: string[][] = []; let row: string[] = [], field = "", quoted = false, closed = false;
  const text = source.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else field += c;
    } else if (c === '"') {
      if (field || closed) throw Error("Unexpected quote in CSV.");
      quoted = true;
    } else if (c === ',' || c === '\n' || c === '\r') {
      row.push(field); field = ""; closed = false;
      if (c !== ',') { if (row.some(s => s.trim())) rows.push(row); row = []; if (c === '\r' && text[i + 1] === '\n') i++; }
    } else { if (closed) throw Error("Unexpected text after a quoted CSV field."); field += c; }
  }
  if (quoted) throw Error("A quoted CSV field was not closed.");
  row.push(field); if (row.some(s => s.trim())) rows.push(row);
  const headers = rows.shift()?.map(s => s.trim());
  const columns = ["title", "description", "donor", "category", "value", "start", "increment", "buyNow", "image"];
  if (!headers || headers.length !== columns.length || new Set(headers).size !== headers.length || columns.some(c => !headers.includes(c))) throw Error("Use the template's nine column names. Extra columns, including supplier costs, are not accepted.");
  if (!rows.length || rows.length > 200) throw Error("Import between 1 and 200 items.");
  const parsedRows = rows.map((cells, index) => {
    if (cells.length !== headers.length) throw Error(`Row ${index + 2}: column count does not match the header.`);
    const values: Record<string, unknown> = Object.fromEntries(headers.map((h, i) => [h, cells[i].trim()]));
    for (const key of ["value", "start", "increment", "buyNow"]) {
      const raw = values[key] as string;
      if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw Error(`Row ${index + 2}: ${key} must be dollars with up to two decimal places (use 0 for no Buy Now).`);
      values[key] = Math.round(Number(raw) * 100);
    }
    const result = catalogueRow.safeParse(values);
    if (!result.success) throw Error(`Row ${index + 2}: ${result.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
    return result.data;
  });
  if (JSON.stringify(parsedRows).length > 58000) throw Error("Split this import into smaller files (the request limit is 64 KB).");
  return parsedRows;
}

export function appendCatalogueDrafts(items: Item[], rows: CatalogueRow[], ends: number): Item[] {
  const validated = z.array(catalogueRow).min(1).max(200).parse(rows);
  if (items.length + validated.length > 200) throw Error("This auction supports 200 items. Reduce the import size.");
  return [...items, ...validated.map(r => ({ ...r, id: crypto.randomUUID(), price: r.start, leader: "", bids: [], sold: false, ends, source: "custom" as const, isPublished: false }))];
}
