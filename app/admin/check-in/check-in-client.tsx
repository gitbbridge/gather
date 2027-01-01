"use client";
import {OrganizerModule} from "@/components/organizer-module";
import {WorkspaceLoading} from "@/components/workspace-loading";
import { useCallback, useEffect, useRef, useState } from "react";
import { OrganizerShell } from "@/components/organizer-shell";
import type { AdmissionRoster, AdmissionRow } from "@/lib/admissions";

const button = "min-h-12 rounded-lg border bg-white px-4 py-2 font-semibold disabled:opacity-50";
const field = "min-h-12 rounded-lg border bg-white px-3 py-2";
const time = (at: string) => new Date(at).toLocaleString();
type Pending = { ticket: AdmissionRow; action: "check_in" | "undo"; reason: string; requestKey: string };

export default function CheckInClient({ auctionId }: { auctionId: string }) {
  const [data, setData] = useState<AdmissionRoster | null>(null);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [undo, setUndo] = useState<AdmissionRow | null>(null);
  const [reason, setReason] = useState("");
  const generation = useRef(0);
  const mutationLock = useRef(false);
  const load = useCallback(async () => {
    const version = ++generation.current;
    setLoading(true);
    try {
      const response = await fetch(`/api/tickets/check-in?${new URLSearchParams({ auction: auctionId, search, filter, page: String(page) })}`, { cache: "no-store" });
      const body = await response.json() as AdmissionRoster & { error?: string };
      if (version !== generation.current) return;
      if (!response.ok) throw Error(body.error || "Unable to load admissions.");
      setData(body); setError("");
    } catch (e) {
      if (version === generation.current) { setError(e instanceof Error ? e.message : "Unable to load admissions."); setData(null); }
    } finally { if (version === generation.current) setLoading(false); }
  }, [auctionId, search, filter, page]);
  useEffect(() => { if (auctionId) void load(); else setLoading(false); return () => { generation.current++; }; }, [auctionId, load]);

  async function submit(command: Pending) {
    if (mutationLock.current) return;
    mutationLock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/tickets/check-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        auctionId, ticketId: command.ticket.id, action: command.action, expectedUpdatedAt: command.ticket.updated_at,
        requestKey: command.requestKey, reason: command.reason,
      }) });
      const body = await response.json() as { error?: string; message?: string; checkedInAt?: string };
      // A 503/network failure can follow a committed mutation: retain the same key for explicit retry.
      if (response.status >= 500) { setPending(command); throw Error(body.error || "Outcome unknown. Retry the same request or refresh before admitting anyone."); }
      setPending(null);
      if (!response.ok) { await load(); setError(body.message || body.error || "Admission was not changed."); return; }
      setNotice(`${command.ticket.ticket_number}: ${body.message}${body.checkedInAt ? ` (${time(body.checkedInAt)})` : ""}`);
      setUndo(null); setReason(""); await load();
    } catch (e) { setPending(command); setError(e instanceof Error ? e.message : "Outcome unknown. Retry the same request or refresh."); }
    finally { mutationLock.current = false; setBusy(false); }
  }
  const start = (ticket: AdmissionRow, action: Pending["action"], correction = "") => void submit({ ticket, action, reason: correction, requestKey: crypto.randomUUID() });
  const disabled = busy || loading || !!pending;
  if (auctionId && !data && loading && !error) return <WorkspaceLoading/>;
  const content = <div className="mx-auto max-w-6xl space-y-6">
    <header><p className="text-sm font-semibold text-[#175b47]">Event-day operations</p><h1 className="mt-2 text-3xl font-semibold">Guest check-in</h1>
      <p className="mt-3 text-muted-foreground">Find an admission, confirm the guest’s name, then select Check in. Group orders have a separate admission for each guest.</p>
      <p className="mt-2 text-sm text-muted-foreground">Enter or scan the printed ticket number with a keyboard scanner. Camera QR scanning is not available in this release.</p>
      <a className="mt-3 inline-block underline" href={auctionId ? `/admin/event-day?auction=${encodeURIComponent(auctionId)}` : "/admin"}>Back to event workspace</a>
    </header>
    {!auctionId && <p>Select an event from your organizer dashboard.</p>}
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 font-medium">{notice}</div>}
    {pending && <div className="rounded-lg border border-amber-300 bg-amber-50 p-4"><p>The result for {pending.ticket.ticket_number} is uncertain. Do not admit again until confirmed.</p><button className={`${button} mt-3`} disabled={busy} onClick={() => void submit(pending)}>Retry the same request</button></div>}
    {auctionId && <>
      {data && <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[["Total admissions", data.counts.total], ["Ready to arrive", data.counts.ready], ["Checked in", data.counts.checked_in], ["Needs review", data.counts.blocked]].map(([label, value]) => <div key={label} className="rounded-xl border bg-white p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-2 text-3xl font-semibold">{value}</dd></div>)}</dl>}
      <form onSubmit={e => { e.preventDefault(); setSearch(draft.trim()); setPage(1); }} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-56 flex-1 flex-col gap-2">Guest, purchaser, email or ticket number<input className={field} value={draft} maxLength={120} onChange={e => setDraft(e.target.value)} placeholder="Name or GTK-…" /></label>
        <label className="flex flex-col gap-2">Show<select className={field} value={filter} disabled={busy} onChange={e => { setFilter(e.target.value); setPage(1); }}><option value="all">All admissions</option><option value="ready">Ready to arrive</option><option value="checked_in">Checked in</option><option value="blocked">Needs review</option></select></label>
        <button className={button} disabled={busy}>Search</button><button className={button} type="button" disabled={busy || loading} onClick={() => void load()}>Refresh</button>
      </form>
      <p className="text-sm text-muted-foreground">Payment and admission status are checked again when you submit. Refunds, void tickets and incomplete payments require review; this desk cannot override them.</p>
      {loading && <p role="status">Loading admissions…</p>}
      {data && <><p className="text-sm">{data.total} matching admissions · page {data.page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}</p>
        <div className="space-y-3">{data.rows.map(ticket => <article key={ticket.id} className="rounded-xl border bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 break-words"><h2 className="text-lg font-semibold">{ticket.attendee_name || "Guest name not supplied"}</h2><p>{ticket.attendee_email || "No guest email"}</p><p className="mt-2 font-mono text-sm">{ticket.ticket_number}</p><p className="mt-1 text-sm text-muted-foreground">Purchased by {ticket.purchaser_name} · {ticket.purchaser_email}</p><p className="mt-2 font-semibold">{ticket.eligibility === "ready" ? "Ready to check in" : ticket.eligibility === "checked_in" ? "Already checked in" : "Admission requires review"}</p><p className="text-sm">Ticket: {ticket.status.replaceAll("_", " ")} · Order: {ticket.order_status.replaceAll("_", " ")}</p>{ticket.checked_in_at && <p className="text-sm">Arrival recorded {time(ticket.checked_in_at)}</p>}</div>
          {ticket.eligibility === "ready" && <button className={`${button} !bg-[#175b47] text-white`} disabled={disabled} onClick={() => start(ticket, "check_in")}>Check in {ticket.ticket_number}</button>}
          {ticket.eligibility === "checked_in" && <button className={button} disabled={disabled} onClick={() => { setUndo(ticket); setReason(""); }}>Correct check-in</button>}
        </div>{undo?.id === ticket.id && <form className="mt-4 rounded-lg bg-[#f1f6f3] p-4" onSubmit={e => { e.preventDefault(); start(ticket, "undo", reason.trim()); }}><label className="flex flex-col gap-2">Reason for undoing this check-in<textarea className={field} value={reason} onChange={e => setReason(e.target.value)} required minLength={5} maxLength={500} /></label><p className="mt-2 text-sm">This returns the admission to the arrival list. The original check-in and your correction remain in the audit trail.</p><div className="mt-3 flex gap-3"><button className={button} disabled={disabled || reason.trim().length < 5}>Confirm undo</button><button className={button} type="button" disabled={busy} onClick={() => setUndo(null)}>Cancel</button></div></form>}</article>)}</div>
        {!data.rows.length && <p className="rounded-xl border bg-white p-6">{data.counts.total === 0 ? "No admissions have been issued for this event." : "No admissions match these filters."}</p>}
        <div className="flex gap-3"><button className={button} disabled={busy || loading || page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button><button className={button} disabled={busy || loading || page * data.pageSize >= data.total} onClick={() => setPage(p => p + 1)}>Next</button></div>
        <details className="rounded-xl border bg-white p-5"><summary className="cursor-pointer font-semibold">Recent admission activity (latest 30)</summary><ul className="mt-4 space-y-3">{data.activity.map(event => <li key={event.id} className="border-t pt-3 text-sm"><p className="font-semibold">{event.ticket_number} · {event.action.replaceAll("_", " ")}</p><p>{time(event.occurred_at)} · Account {event.performed_by}</p>{event.reason && <p>Correction reason: {event.reason}</p>}</li>)}</ul>{!data.activity.length && <p className="mt-3">No admission activity recorded yet.</p>}</details>
      </>}
    </>}
  </div>;
  return data ? <OrganizerShell auctionId={auctionId} auctionName={data.event.name} organizationId={data.event.organizationId} organizationName={data.event.organizationName} nonprofitSlug={data.event.slug} activeItem="Guest check-in">{content}</OrganizerShell> : <OrganizerModule className="min-h-screen bg-[#f8faf9] p-6">{content}</OrganizerModule>;
}
