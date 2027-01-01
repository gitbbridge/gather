"use client";
import {OrganizerModule} from "@/components/organizer-module";
import {WorkspaceLoading} from "@/components/workspace-loading";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { OrganizerShell } from "@/components/organizer-shell";
import {
  financeChannelLabels,
  type FinancialReport,
} from "@/lib/financial-report";

const money = (amount: number | null) =>
  amount === null
    ? "Unavailable"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(amount / 100);
const button =
  "inline-flex min-h-12 items-center justify-center rounded-lg border bg-white px-4 py-2 font-semibold text-[#175b47] disabled:opacity-50";
const input = "mt-2 min-h-12 w-full rounded-lg border bg-white px-3 py-2";
function date(value: string | null) {
  if (!value) return "Not recorded";
  const at = new Date(value);
  return Number.isFinite(at.getTime()) ? at.toLocaleString() : "Not recorded";
}

export default function FinancialReportPanel({
  auctionId,
  compact = false,
  initialScope = "event",
}: {
  auctionId: string;
  compact?: boolean;
  initialScope?: FinancialReport["scope"];
}) {
  const [scope, setScope] = useState<FinancialReport["scope"]>(initialScope);
  const [data, setData] = useState<FinancialReport | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [channel, setChannel] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({
    auction: auctionId,
    scope,
    ...(compact ? { view: "summary" } : {}),
  }).toString();
  const fetchReport = useCallback(
    async (signal?: AbortSignal) => {
      const response = await fetch(`/api/financial-report?${query}`, {
        cache: "no-store",
        signal,
      });
      const body = (await response.json()) as FinancialReport & {
        error?: string;
      };
      if (!response.ok)
        throw Error(body.error || "Unable to load financial report.");
      return body;
    },
    [query],
  );
  useEffect(() => {
    if (!auctionId) return;
    const controller = new AbortController();
    void fetchReport(controller.signal)
      .then((body) => {
        if (!controller.signal.aborted) {
          setData(body);
          setError("");
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, [auctionId, fetchReport]);
  async function refresh() {
    setRefreshing(true);
    try {
      setData(await fetchReport());
      setError("");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to refresh report.",
      );
    } finally {
      setRefreshing(false);
    }
  }
  const rows = useMemo(
    () =>
      (data?.rows || [])
        .filter(
          (row) =>
            (channel === "all" || row.channel === channel) &&
            (status === "all" ||
              (status === "issues"
                ? Boolean(row.issue)
                : row.status === status)) &&
            `${row.id} ${row.receipt || ""} ${row.paymentReference || ""}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .sort(
          (a, b) =>
            b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
        ),
    [data, channel, status, search],
  );
  const statuses = useMemo(
    () => [...new Set((data?.rows || []).map((row) => row.status))].sort(),
    [data],
  );
  const reportUrl = `/admin/financial-report?auction=${encodeURIComponent(auctionId)}`;
  if (!auctionId)
    return (
      <OrganizerModule className="mx-auto max-w-xl p-8">
        <h1 className="text-2xl font-semibold">Choose an event</h1>
        <p className="mt-3">
          Open Financial reports from your organizer dashboard.
        </p>
        <Link className={`${button} mt-5`} href="/admin">
          My events
        </Link>
      </OrganizerModule>
    );
  if (!error && (!data || data.scope !== scope || data.event.id !== auctionId)) return <WorkspaceLoading/>;
  if (!data || data.scope !== scope || data.event.id !== auctionId)
    return (
      <section className="rounded-xl border bg-white p-5">
        <h2 className="text-xl font-semibold">Payment activity</h2>
        <p className="mt-3" role={error ? "alert" : "status"}>
          {error || "Loading payment records…"}
        </p>
        {error && (
          <div className="mt-4 flex gap-3">
            <button
              className={button}
              disabled={refreshing}
              onClick={() => void refresh()}
            >
              Try again
            </button>
            <Link
              className={button}
              href={`/admin?auction=${encodeURIComponent(auctionId)}`}
            >
              Event overview
            </Link>
            {scope === "organization" && (
              <button
                className={button}
                onClick={() => {
                  setScope("event");
                  setError("");
                }}
              >
                Return to event report
              </button>
            )}
          </div>
        )}
      </section>
    );
  const summary = data.summary;
  const overview = (
    <section className="space-y-4" aria-label="Payment activity summary">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Recorded payments</h2>
          <p className="mt-2 text-sm leading-6 text-[#526b5e]">
            {scope === "event"
              ? "This event’s auction invoices and ticket orders."
              : "Organization-wide auction invoices, ticket orders and direct offers."}{" "}
            {data.sandbox ? "Sandbox figures are test activity." : ""}
          </p>
        </div>
        {compact ? (
          <Link className={button} href={reportUrl}>
            Open financial report
          </Link>
        ) : (
          <button
            className={button}
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            {refreshing ? "Refreshing…" : "Refresh records"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">
          {error}
        </p>
      )}
      {!data.complete && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"
        >
          <strong>Payment report is incomplete.</strong> One or more sources are
          unavailable or need reconciliation. The combined amount is
          unavailable. The known subtotal from reconciled records is{" "}
          {money(summary.knownRetainedCents)}.
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Payments less refunds", summary.retainedCents],
          ["Known payments received", summary.receivedCents],
          ["Known successful refunds", summary.refundCents],
          ["Known unpaid auction invoices", summary.unpaidInvoiceCents],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border bg-white p-5">
            <p className="text-sm text-[#526b5e]">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              {money(value as number | null)}
            </p>
          </div>
        ))}
      </div>
      <p className="text-sm leading-6 text-[#526b5e]">
        Payment totals may include tax, optional Gather support and supplier
        costs. They are before operating costs and are not nonprofit net
        proceeds or bank payouts. Unpaid invoices and pending checkouts are
        excluded from payments received.
      </p>
    </section>
  );
  if (compact)
    return <div className="rounded-xl border bg-white p-5">{overview}</div>;
  const pageCount = Math.max(1, Math.ceil(rows.length / 25));
  const currentPage = Math.min(page, pageCount);
  const visible = rows.slice((currentPage - 1) * 25, currentPage * 25);
  return (
    <OrganizerShell
      auctionId={data.event.id}
      auctionName={data.event.name}
      organizationId={data.event.organizationId}
      organizationName={data.event.organizationName}
      nonprofitSlug={data.event.slug}
      activeItem="Financial reports"
    >
      <div className="mx-auto max-w-7xl space-y-7">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-[#526b5e]">
              {data.event.organizationName}
            </p>
            <h1 className="mt-2 text-3xl font-semibold">Financial reports</h1>
            <p className="mt-3 text-[#526b5e]">
              {scope === "event"
                ? data.event.name
                : "All organization events and direct offers"}{" "}
              · All recorded dates · USD
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              className={button}
              href={`/admin/settlement?auction=${encodeURIComponent(auctionId)}`}
            >
              Event settlement details
            </Link>
            <a
              className={button}
              href={`/api/financial-report?${new URLSearchParams({ auction: auctionId, scope, format: "csv" })}`}
            >
              Download full report CSV
            </a>
          </div>
        </header>
        <label className="block max-w-md font-semibold">
          Report scope
          <select
            className={input}
            value={scope}
            onChange={(event) => {
              setScope(event.target.value as FinancialReport["scope"]);
              setError("");
              setPage(1);
              setChannel("all");
              setStatus("all");
            }}
          >
            <option value="event">Selected event</option>
            <option value="organization">Entire organization</option>
          </select>
        </label>
        {overview}
        <section className="rounded-xl border bg-white p-5">
          <h2 className="text-xl font-semibold">Source coverage</h2>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            {data.sources.map((source) => (
              <article key={source.channel} className="rounded-xl border p-4">
                <h3 className="font-semibold">
                  {financeChannelLabels[source.channel]}
                </h3>
                <p className="mt-2 text-sm text-[#526b5e]">
                  {source.status === "not_applicable"
                    ? "Not attributed to an individual event. Choose Entire organization to include direct offers."
                    : source.status === "unavailable"
                      ? "Unavailable. No zero balance is assumed."
                      : `${source.records} records · ${source.issues ? `${source.issues} need reconciliation` : "Source loaded"}`}
                </p>
                {source.status === "available" && (
                  <p className="mt-3 text-lg font-semibold">
                    {money(source.retainedCents)}
                    <span className="mt-1 block text-sm font-normal text-[#526b5e]">
                      Payments less successful refunds
                    </span>
                  </p>
                )}
              </article>
            ))}
          </div>
          <p className="mt-4 text-sm leading-6 text-[#526b5e]">
            Recorded processing fees: {money(summary.processingFeeCents)}. Open
            ticket/direct-offer checkouts: {money(summary.pendingCheckoutCents)}
            ; these are reservations, not collected funds or unpaid auction
            invoices. Missing sources and reconciliation issues can make these
            subtotals incomplete.
          </p>
        </section>
        <section className="rounded-xl border bg-white p-5">
          <h2 className="text-xl font-semibold">
            Recorded outside payment totals
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {[
              ["Donation commitments", data.commitments.donations.amountCents],
              [
                "Sponsorship commitments",
                data.commitments.sponsorships.commitmentCents,
              ],
              [
                "Recorded sponsorship receipts",
                data.commitments.sponsorships.recordedReceivedCents,
              ],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl bg-[#f3f7f4] p-4">
                <p className="text-sm text-[#526b5e]">{label}</p>
                <p className="mt-2 text-xl font-semibold">
                  {money(value as number | null)}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm leading-6 text-[#526b5e]">
            Donation entries are commitments without a linked collection record.
            Sponsorship figures are recorded separately and are not matched to
            payment transactions here. They are excluded from payment totals to
            prevent double counting. CRM giving history, fee-sponsor charges and
            supplier settlements are also excluded.
          </p>
        </section>
        <section className="overflow-hidden rounded-xl border bg-white">
          <div className="p-5">
            <h2 className="text-xl font-semibold">Payment records</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <label className="font-medium">
                Channel
                <select
                  className={input}
                  value={channel}
                  onChange={(event) => {
                    setChannel(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All channels</option>
                  {Object.entries(financeChannelLabels).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="font-medium">
                Status
                <select
                  className={input}
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All statuses</option>
                  <option value="issues">Needs reconciliation</option>
                  {statuses.map((value) => (
                    <option key={value} value={value}>
                      {value.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </label>
              <label className="font-medium">
                Search references
                <input
                  className={input}
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Record, payment or receipt ID"
                />
              </label>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <caption className="sr-only">
                Payment records for the selected scope. CSV export includes all
                records and source coverage.
              </caption>
              <thead className="bg-[#f3f7f4]">
                <tr>
                  {[
                    "Record",
                    "Channel",
                    "Status",
                    "Order amount",
                    "Payments received",
                    "Refunds",
                    "Payments less refunds",
                    "Paid at",
                  ].map((label) => (
                    <th key={label} className="px-4 py-3 font-semibold">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {visible.map((row) => (
                  <tr key={`${row.channel}:${row.id}`} className="align-top">
                    <td className="max-w-64 break-words px-4 py-4">
                      <p className="font-medium">{row.receipt || row.id}</p>
                      <p className="mt-1 text-xs text-[#526b5e]">{row.id}</p>
                      {row.issue && (
                        <p className="mt-2 font-medium text-amber-900">
                          {row.issue}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      {financeChannelLabels[row.channel]}
                    </td>
                    <td className="px-4 py-4">
                      {row.status.replaceAll("_", " ")}
                    </td>
                    <td className="px-4 py-4 tabular-nums">
                      {money(row.amountCents)}
                    </td>
                    <td className="px-4 py-4 tabular-nums">
                      {money(row.receivedCents)}
                    </td>
                    <td className="px-4 py-4 tabular-nums">
                      {money(row.refundCents)}
                    </td>
                    <td className="px-4 py-4 font-semibold tabular-nums">
                      {money(row.retainedCents)}
                    </td>
                    <td className="px-4 py-4">{date(row.paidAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && (
            <p className="p-6 text-[#526b5e]">
              No payment records match these filters. Unavailable sources are
              listed above.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
            <p className="text-sm">
              {rows.length} matching records · Page {currentPage} of {pageCount}
            </p>
            <div className="flex gap-3">
              <button
                className={button}
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
              >
                Previous
              </button>
              <button
                className={button}
                disabled={currentPage >= pageCount}
                onClick={() => setPage(currentPage + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </section>
        <p className="text-sm text-[#526b5e]">
          Generated {date(data.generatedAt)}. Refresh to load current records.
          CSV includes the full selected scope, rather than just the current
          table filters.
        </p>
      </div>
    </OrganizerShell>
  );
}
