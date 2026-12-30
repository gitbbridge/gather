"use client";
import { useState } from "react";
import { catalogueTemplate, catalogueWarnings, parseCatalogueCsv, type CatalogueRow } from "@/lib/catalogue";
import { Button } from "@/components/ui/button";

export default function CatalogueImport({ remaining, busy, save }: { remaining: number; busy: boolean; save: (rows: CatalogueRow[], key: string) => Promise<unknown> }) {
  const [requestKey, setRequestKey] = useState("");
  const [rows, setRows] = useState<CatalogueRow[]>([]);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  return <details className="mb-6 rounded-xl border bg-white p-5"><summary className="cursor-pointer text-lg font-semibold">Import items from CSV</summary>
    <p className="mt-3 text-sm text-muted-foreground">Use dollars in the value, start, increment and buyNow columns. Images accept HTTPS URLs. This import is for independently donated items; add supplier and Give Holidays inventory through their catalogues.</p>
    <a className="my-3 inline-block font-semibold underline" download="gather-items-template.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(catalogueTemplate)}`}>Download CSV template</a>
    <label className="block">Choose a CSV file<input type="file" accept=".csv,text/csv" disabled={busy || reading} className="mt-2 block w-full rounded-lg border p-3" onChange={async e => {
      const file = e.target.files?.[0]; setRows([]); setError(""); setMessage(""); if (!file) return;
      setReading(true); setRequestKey(crypto.randomUUID());
      try { if (file.size > 250000) throw Error("Choose a CSV file smaller than 250 KB."); const parsed = parseCatalogueCsv(await file.text()); if (parsed.length > remaining) throw Error(`Only ${remaining} item spaces remain.`); setRows(parsed); }
      catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to read CSV."); } finally { setReading(false); }
    }} /></label>
    {error && <p className="mt-3 text-red-800" role="alert">{error}</p>}{message && <p className="mt-3" role="status">{message}</p>}
    {!!rows.length && <><h3 className="mt-5 font-semibold">Preview {rows.length} draft items</h3><p className="text-sm">Nothing is saved until you select Import drafts. No imported item is automatically published.</p><div className="my-4 max-h-80 overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Title</th><th>Value</th><th>Starting bid</th><th>Review</th></tr></thead><tbody>{rows.map((r, index) => <tr className="border-t" key={index}><td className="p-2">{r.title}</td><td>${(r.value / 100).toFixed(2)}</td><td>${(r.start / 100).toFixed(2)}</td><td>{catalogueWarnings(r).join(" · ") || "Details supplied"}</td></tr>)}</tbody></table></div><Button disabled={busy || reading} onClick={async () => { setError(""); try { if (await save(rows, requestKey)) { setMessage(`${rows.length} drafts imported. Review them before publishing.`); setRows([]); } } catch { setError("Import did not finish. Refresh the catalogue before trying again."); } }}>Import {rows.length} drafts</Button></>}
  </details>;
}
