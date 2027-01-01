"use client";
import {WorkspaceLoading} from "@/components/workspace-loading";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { assistantModules, type AssistantModule } from "@/lib/module-assistant";
type Control = {
  key: string;
  enabled: number;
  monthlyLimitCents: number | null;
  revision: number;
};
type Payload = {
  month: string;
  controls: { text: Control; image: Control };
  configuration: {
    textCeilingCents: number;
    organizationCents: number;
    personalCents: number;
    imageLimits: { global: number; supplier: number };
    providerConfigured: boolean;
    providerCreditWarning: boolean;
    environmentTextEnabled: boolean;
  };
  global: { limitMicros: number; usedMicros: number; requests: number };
  totals: {
    requests: number;
    succeeded: number | null;
    uncertain: number | null;
    heldMicros: number | null;
    rawEstimateMicros: number | null;
  };
  modules: {
    module: string;
    status: string;
    requests: number;
    chargedMicros: number;
  }[];
  scopes: {
    scopeKey: string;
    label: string;
    limitMicros: number;
    usedMicros: number;
    requests: number;
  }[];
  recent: {
    id: string;
    module: string;
    scopeKey: string;
    status: string;
    chargedMicros: number;
    createdAt: number;
    providerRequestId: string | null;
  }[];
  images: { supplierId: string; status: string; attempts: number }[];
};
const money = (micros: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(micros / 1000000);
const button =
  "inline-flex min-h-12 items-center justify-center rounded-lg border bg-white px-4 py-2 font-semibold text-[#175b47] disabled:opacity-50";
export default function AiUsageClient() {
  const [month, setMonth] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const fetchUsage = useCallback(
    async (signal?: AbortSignal) => {
      const response = await fetch(
        `/api/admin/ai-usage?month=${encodeURIComponent(month)}`,
        { cache: "no-store", signal },
      );
      const body = (await response.json()) as Payload & { error?: string };
      if (!response.ok) throw Error(body.error || "Unable to load AI usage.");
      return body;
    },
    [month],
  );
  useEffect(() => {
    const controller = new AbortController();
    void fetchUsage(controller.signal)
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
  }, [fetchUsage]);
  async function refresh() {
    setBusy(true);
    try {
      setData(await fetchUsage());
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Refresh failed.");
    } finally {
      setBusy(false);
    }
  }
  async function save(
    control: Control,
    enabled: boolean,
    monthlyLimitCents: number | null = control.monthlyLimitCents,
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/ai-usage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: control.key,
          revision: control.revision,
          enabled,
          monthlyLimitCents,
        }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw Error(body.error || "Unable to update controls.");
      setData(await fetchUsage());
      setMessage(
        "AI controls saved. In-flight provider requests may still finish.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Control update failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-[#f5f8f6] px-4 py-7 sm:px-7">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              className="font-semibold text-[#175b47]"
              href="/admin/module-planner"
            >
              Gather administration
            </Link>
            <h1 className="mt-4 text-3xl font-semibold">AI usage & costs</h1>
            <p className="mt-3 max-w-3xl leading-7 text-[#526b5e]">
              Monitor Gather’s text allowance and image attempts. These are
              application estimates and reservations; check the provider’s
              billing for actual charges and any usage outside Gather.
            </p>
          </div>
          <button
            className={button}
            disabled={busy}
            onClick={() => void refresh()}
          >
            Refresh usage
          </button>
        </header>
        <label className="block max-w-xs font-semibold">
          Usage month (UTC)
          <input
            className="mt-2 min-h-12 w-full rounded-lg border px-3"
            type="month"
            value={month}
            onChange={(event) => {
              if (event.target.value) setMonth(event.target.value);
            }}
          />
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="rounded-lg bg-green-50 p-4">
            {message}
          </p>
        )}
        {data && data.month === month ? (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                [
                  "Conservative allowance used/reserved",
                  data.global.usedMicros,
                ],
                [
                  "Text allowance remaining",
                  Math.max(0, data.global.limitMicros - data.global.usedMicros),
                ],
                [
                  "Known model-cost estimate",
                  data.totals.rawEstimateMicros || 0,
                ],
                [
                  "Held or unreconciled reservations",
                  data.totals.heldMicros || 0,
                ],
              ].map(([label, value]) => (
                <article
                  className="rounded-xl border bg-white p-5"
                  key={String(label)}
                >
                  <p className="text-sm text-[#526b5e]">{label}</p>
                  <p className="mt-2 text-2xl font-semibold">
                    {money(Number(value))}
                  </p>
                </article>
              ))}
            </section>
            <p className="text-sm leading-6 text-[#526b5e]">
              {data.totals.requests || 0} recorded text requests ·{" "}
              {data.totals.succeeded || 0} succeeded ·{" "}
              {data.totals.uncertain || 0} need usage review. Estimates use
              recorded tokens and configured Standard model rates; allowance
              accounting adds a 25% buffer. Missing usage and interrupted
              requests retain their reservation. Unexpected usage can freeze the
              allowance. Cached draft reuse does not add a provider request.
            </p>
            <section className="grid gap-5 lg:grid-cols-2">
              <article className="rounded-xl border bg-white p-5">
                <h2 className="text-xl font-semibold">Text-AI controls</h2>
                {data.configuration.providerCreditWarning && (
                  <p
                    role="status"
                    className="mt-3 rounded-lg bg-amber-50 p-3 font-semibold text-amber-950"
                  >
                    OpenAI last reported exhausted API credits. The key is
                    configured, but live generation needs available API credits.
                    This notice clears after a successful funded request.
                  </p>
                )}
                <p className="mt-2 text-sm text-[#526b5e]">
                  Controls apply to current and future requests. The month
                  selector only changes reporting.
                </p>
                <p className="mt-3 text-sm leading-6">
                  Current control:{" "}
                  <strong>
                    {data.controls.text.enabled ? "Enabled" : "Paused"}
                  </strong>
                  . Provider key:{" "}
                  {data.configuration.providerConfigured
                    ? "configured"
                    : "missing"}
                  . Environment switch:{" "}
                  {data.configuration.environmentTextEnabled
                    ? "enabled"
                    : "disabled"}
                  .
                </p>
                <p className="mt-2 text-sm leading-6">
                  The dashboard can lower the allowance up to the deployment
                  ceiling of{" "}
                  {money(data.configuration.textCeilingCents * 10000)}.
                  Organization/supplier allowance:{" "}
                  {money(data.configuration.organizationCents * 10000)};
                  personal workspace:{" "}
                  {money(data.configuration.personalCents * 10000)}.
                </p>
                <div className="mt-4 flex gap-3">
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() =>
                      void save(data.controls.text, !data.controls.text.enabled)
                    }
                  >
                    {data.controls.text.enabled
                      ? "Pause new text requests"
                      : "Resume text requests"}
                  </button>
                </div>
                <form
                  className="mt-5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const value = String(
                      new FormData(event.currentTarget).get("limit") || "",
                    );
                    const cents = Math.round(Number(value) * 100);
                    if (
                      !Number.isFinite(Number(value)) ||
                      !Number.isSafeInteger(cents)
                    ) {
                      setError("Enter a valid monthly amount.");
                      return;
                    }
                    void save(
                      data.controls.text,
                      Boolean(data.controls.text.enabled),
                      cents,
                    );
                  }}
                >
                  <label className="block font-semibold">
                    Monthly text allowance (USD)
                    <input
                      key={data.controls.text.revision}
                      name="limit"
                      className="mt-2 min-h-12 w-full rounded-lg border px-3"
                      type="number"
                      min="0"
                      max={data.configuration.textCeilingCents / 100}
                      step="0.01"
                      required
                      defaultValue={
                        (data.controls.text.monthlyLimitCents ??
                          data.configuration.textCeilingCents) / 100
                      }
                    />
                  </label>
                  <button className={`${button} mt-3`} disabled={busy}>
                    Save allowance
                  </button>
                </form>
              </article>
              <article className="rounded-xl border bg-white p-5">
                <h2 className="text-xl font-semibold">Image controls</h2>
                <p className="mt-3 text-sm leading-6">
                  Current control:{" "}
                  <strong>
                    {data.controls.image.enabled ? "Enabled" : "Paused"}
                  </strong>
                  . Images use a separate attempt allowance:{" "}
                  {data.configuration.imageLimits.global} monthly for Gather and{" "}
                  {data.configuration.imageLimits.supplier} per supplier.
                </p>
                <p className="mt-3 text-sm leading-6">
                  {data.images.reduce((sum, row) => sum + row.attempts, 0)}{" "}
                  image attempts recorded in this month. Image billing varies by
                  inputs and quality and is not included in the text-dollar
                  allowance.
                </p>
                <button
                  className={`${button} mt-4`}
                  disabled={busy}
                  onClick={() =>
                    void save(
                      data.controls.image,
                      !data.controls.image.enabled,
                      null,
                    )
                  }
                >
                  {data.controls.image.enabled
                    ? "Pause new image requests"
                    : "Resume image requests"}
                </button>
                <p className="mt-4 text-sm leading-6 text-[#526b5e]">
                  Pausing stops new provider attempts. It does not cancel
                  requests already sent or undo charges. Image reviews and
                  stored drafts remain available.
                </p>
              </article>
            </section>
            <section className="rounded-xl border bg-white p-5">
              <h2 className="text-xl font-semibold">Usage by module</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.modules.map((row) => (
                  <article
                    className="rounded-lg border p-4"
                    key={`${row.module}:${row.status}`}
                  >
                    <h3 className="font-semibold">
                      {assistantModules[row.module as AssistantModule]?.label ||
                        row.module}
                    </h3>
                    <p className="mt-2 text-sm">
                      {row.status} · {row.requests} requests ·{" "}
                      {money(row.chargedMicros)} used/reserved
                    </p>
                  </article>
                ))}
                {!data.modules.length && (
                  <p className="text-[#526b5e]">
                    No text requests recorded this month.
                  </p>
                )}
              </div>
            </section>
            <section className="rounded-xl border bg-white p-5">
              <h2 className="text-xl font-semibold">Workspace allowances</h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead>
                    <tr>
                      {[
                        "Workspace",
                        "Requests",
                        "Used / reserved",
                        "Allowance",
                      ].map((label) => (
                        <th className="border-b px-3 py-3" key={label}>
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.scopes.map((row) => (
                      <tr key={row.scopeKey}>
                        <td className="border-b px-3 py-3 break-words">
                          {row.label}
                        </td>
                        <td className="border-b px-3 py-3">{row.requests}</td>
                        <td className="border-b px-3 py-3">
                          {money(row.usedMicros)}
                        </td>
                        <td className="border-b px-3 py-3">
                          {money(row.limitMicros)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-sm text-[#526b5e]">
                Shows up to 200 workspaces with the highest recorded allowance
                usage for the selected month.
              </p>
            </section>
            <section className="rounded-xl border bg-white p-5">
              <h2 className="text-xl font-semibold">Recent requests</h2>
              <ul className="mt-4 space-y-3">
                {data.recent.map((row) => (
                  <li key={row.id} className="rounded-lg border p-4 text-sm">
                    <p className="font-semibold">
                      {assistantModules[row.module as AssistantModule]?.label ||
                        row.module}{" "}
                      · {row.status}
                    </p>
                    <p className="mt-2 break-words">
                      {row.scopeKey} · {money(row.chargedMicros)} used/reserved
                      · {new Date(row.createdAt).toLocaleString()}
                    </p>
                    <p className="mt-2 break-all text-[#526b5e]">
                      Request: {row.id}
                      {row.providerRequestId
                        ? ` · Provider: ${row.providerRequestId}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-[#526b5e]">
                The latest 50 requests for this month. Prompts, private source
                content and generated drafts are excluded from this dashboard.
              </p>
            </section>
          </>
        ) : !error ? (
          <WorkspaceLoading inline label="Loading AI usage…"/>
        ) : null}
      </div>
    </main>
  );
}
