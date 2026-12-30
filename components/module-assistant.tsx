"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  assistantModules,
  type AssistantSelection,
  type AssistantContext,
  type AssistantOutput,
  type AssistantSource,
} from "@/lib/module-assistant";

type Budget = {
  enabled: boolean;
  period: string;
  limitMicros: number;
  usedMicros: number;
  remainingMicros: number;
  requests: number;
  requestLimit: number;
  available: boolean;
};
type Preview = {
  providerCreditWarning: boolean;
  selectionKey: string;
  context: AssistantContext;
  contextHash: string;
  configured: boolean;
  budget: Budget;
  globalBudget: {
    limitMicros: number;
    usedMicros: number;
    requests: number;
  } | null;
  recent: {
    module: string;
    status: string;
    chargedMicros: number;
    createdAt: number;
  }[];
  model: string;
};
type Result = {
  contextHash: string;
  output: AssistantOutput;
  sources: AssistantSource[];
  cached: boolean;
  requestId: string;
  budget: Budget;
  model: string;
};
const money = (micros: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(micros / 1000000);
const button =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border bg-white px-4 py-2 font-semibold text-[#175b47] disabled:opacity-50";
export default function ModuleAssistant({
  selection,
  label = "Ask your AI assistant",
}: {
  selection: AssistantSelection;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loadedPreview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [intent, setIntent] = useState<"draft" | "review" | "next_steps">(
    "review",
  );
  const [instructions, setInstructions] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const key = useRef<string | null>(null);
  const selectionJson = JSON.stringify(selection);
  const stableSelection = useMemo(
    () => JSON.parse(selectionJson) as AssistantSelection,
    [selectionJson],
  );
  const preview =
    loadedPreview?.selectionKey === selectionJson ? loadedPreview : null;
  async function call<T>(
    body: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<T> {
    const response = await fetch("/api/module-assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const value = (await response.json()) as T & { error?: string };
    if (!response.ok)
      throw Error(value.error || "Unable to use AI assistance.");
    return value;
  }
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void call<Omit<Preview, "selectionKey">>(
      { action: "preview", selection: stableSelection },
      controller.signal,
    )
      .then((value) => {
        if (!controller.signal.aborted) {
          setPreview({ ...value, selectionKey: selectionJson });
          setReviewed(false);
          setError("");
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, [open, stableSelection, selectionJson]);
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      setPreview({
        ...(await call<Omit<Preview, "selectionKey">>({
          action: "preview",
          selection: stableSelection,
        })),
        selectionKey: selectionJson,
      });
      setReviewed(false);
      key.current = null;
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to refresh sources.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function generate() {
    if (!preview) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      key.current ??= crypto.randomUUID();
      const value = await call<Omit<Result, "contextHash">>({
        action: "generate",
        selection: stableSelection,
        contextHash: preview.contextHash,
        key: key.current,
        intent,
        instructions,
      });
      setResult({ ...value, contextHash: preview.contextHash });
      setPreview((previous) =>
        previous ? { ...previous, budget: value.budget } : previous,
      );
      setMessage(
        value.cached
          ? "Reused your saved draft; no new model request was made."
          : "Draft ready for review. Nothing was applied or sent.",
      );
      key.current = null;
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "AI assistance failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  const config = assistantModules[selection.module];
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) setReviewed(false);
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className={button}>
          <Sparkles size={17} aria-hidden="true" />
          {label}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="pr-7 text-2xl">
            {config.label} assistant
          </DialogTitle>
          <DialogDescription>
            Get a draft or explanation based on authorized Gather records.
            Review the sources before asking AI, then check the output before
            using it.
          </DialogDescription>
        </DialogHeader>
        <label className="block font-semibold">
          What would you like help with?
          <select
            className="mt-2 min-h-12 w-full rounded-lg border bg-white px-3"
            value={intent}
            disabled={busy}
            onChange={(event) => {
              setIntent(event.target.value as typeof intent);
              key.current = null;
            }}
          >
            {(["review", "draft", "next_steps"] as const).map((value) => (
              <option key={value} value={value}>
                {config[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="block font-semibold">
          Additional instructions (optional)
          <textarea
            className="mt-2 min-h-24 w-full rounded-lg border p-3 font-normal"
            maxLength={1000}
            disabled={busy}
            value={instructions}
            onChange={(event) => {
              setInstructions(event.target.value);
              key.current = null;
            }}
            placeholder="For example: keep this concise and friendly. Avoid personal contact details or secrets."
          />
        </label>
        {preview ? (
          <>
            <section className="rounded-xl border bg-[#f3f7f4] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Source information</h2>
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() => void refresh()}
                >
                  Refresh sources
                </button>
              </div>
              <ul className="mt-3 space-y-2">
                {preview.context.sources.map((source) => (
                  <li key={source.id}>
                    <details>
                      <summary className="min-h-11 cursor-pointer py-2 font-medium">
                        {source.label}
                      </summary>
                      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-sm">
                        {JSON.stringify(source.data, null, 2)}
                      </pre>
                    </details>
                  </li>
                ))}
              </ul>
              {preview.context.warnings.length > 0 && (
                <ul className="mt-3 space-y-2 text-sm leading-6 text-amber-950">
                  {preview.context.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
            </section>
            <section className="rounded-xl border p-4 text-sm leading-6">
              {preview.providerCreditWarning && (
                <p className="mb-3 font-semibold text-amber-900">
                  The provider’s last credit check reported no available API
                  credits. An administrator needs to fund API usage before new
                  drafts can be generated. A successful funded request clears
                  this notice.
                </p>
              )}
              <p>
                <strong>Module allowance:</strong>{" "}
                {money(preview.budget.remainingMicros)} remaining of{" "}
                {money(preview.budget.limitMicros)} for {preview.budget.period}{" "}
                · {preview.budget.requests}/{preview.budget.requestLimit}{" "}
                requests.
              </p>
              <p className="mt-2">
                A new request temporarily reserves $0.06; unused allowance is
                released after usage is reconciled. Usage includes a
                conservative pricing buffer. Active or interrupted requests
                retain their allowance reservation. Reusing an unchanged saved
                draft avoids a new model call.
              </p>
              {preview.globalBudget && (
                <div>
                  <p className="mt-2">
                    <strong>Gather text-AI allowance:</strong>{" "}
                    {money(preview.globalBudget.usedMicros)} used or reserved of{" "}
                    {money(preview.globalBudget.limitMicros)} this month.
                  </p>
                  <Link
                    className="inline-flex min-h-11 items-center font-semibold underline"
                    href="/admin/ai-usage"
                  >
                    Open AI usage &amp; cost dashboard
                  </Link>
                </div>
              )}
              {!preview.configured && (
                <p className="mt-3 font-semibold text-amber-900">
                  AI needs administrator configuration before it can generate
                  drafts.
                </p>
              )}
              {!preview.budget.available && (
                <p className="mt-3 font-semibold text-amber-900">
                  An AI allowance or request limit has been reached. New model
                  requests are stopped.
                </p>
              )}
            </section>
            <label className="flex min-h-12 items-start gap-3 py-2">
              <input
                type="checkbox"
                className="mt-1 size-5 shrink-0"
                checked={reviewed}
                disabled={busy}
                onChange={(event) => setReviewed(event.target.checked)}
              />
              <span>
                I reviewed the source information. I understand this request
                uses Gather’s AI allowance and may share the displayed
                information with the configured AI provider.
              </span>
            </label>
            <button
              type="button"
              className={`${button} border-[#175b47] bg-[#175b47] text-white`}
              disabled={busy || !reviewed || !preview.configured}
              onClick={() => void generate()}
            >
              {busy ? "Preparing assistance…" : "Ask AI / reuse saved draft"}
            </button>
          </>
        ) : !error ? (
          <p role="status">Loading authorized source information…</p>
        ) : (
          <button
            className={button}
            disabled={busy}
            onClick={() => void refresh()}
          >
            Try loading sources again
          </button>
        )}
        <div aria-live="polite">
          {error && (
            <div>
              <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-900">
                {error}
              </p>
              {error.startsWith("Sign in") && (
                <Link
                  className="inline-flex min-h-11 items-center font-semibold underline"
                  href="/auth"
                >
                  Sign in to use AI assistance
                </Link>
              )}
            </div>
          )}
          {message && (
            <p role="status" className="rounded-lg bg-green-50 p-4">
              {message}
            </p>
          )}
        </div>
        {result && preview && result.contextHash === preview.contextHash && (
          <section className="space-y-4 rounded-xl border p-5">
            <p className="text-sm font-semibold text-[#526b5e]">
              AI-assisted draft · Review required
              {result.cached ? " · Saved result" : ""}
            </p>
            <h2 className="text-xl font-semibold">{result.output.title}</h2>
            <p className="whitespace-pre-wrap leading-7">
              {result.output.summary}
            </p>
            {result.output.draft && (
              <div className="whitespace-pre-wrap rounded-lg bg-[#f3f7f4] p-4 leading-7">
                {result.output.draft}
              </div>
            )}
            {result.output.suggestions.length > 0 && (
              <div>
                <h3 className="font-semibold">Suggestions</h3>
                <ul className="mt-2 list-disc space-y-2 pl-5">
                  {result.output.suggestions.map((suggestion, index) => (
                    <li key={index}>{suggestion}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.output.missingInformation.length > 0 && (
              <div>
                <h3 className="font-semibold">Needs confirmation</h3>
                <ul className="mt-2 list-disc space-y-2 pl-5">
                  {result.output.missingInformation.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              {result.output.sourceIds
                .map((id) => result.sources.find((source) => source.id === id))
                .filter((source): source is AssistantSource => Boolean(source))
                .map((source) => (
                  <Link
                    key={source.id}
                    className="min-h-11 py-2 font-semibold text-[#175b47] underline"
                    href={source.href}
                  >
                    {source.label}
                  </Link>
                ))}
            </div>
            <button
              type="button"
              className={button}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    [
                      result.output.title,
                      result.output.summary,
                      result.output.draft,
                      ...result.output.suggestions,
                      ...result.output.missingInformation.map(
                        (item) => `Needs confirmation: ${item}`,
                      ),
                    ]
                      .filter(Boolean)
                      .join("\n\n"),
                  );
                  setMessage(
                    "Draft copied. Review and paste it into the relevant editor.",
                  );
                } catch {
                  setError(
                    "Clipboard access is unavailable. You can select and copy the draft text.",
                  );
                }
              }}
            >
              Copy for review
            </button>
            <p className="text-sm leading-6 text-[#526b5e]">
              AI can make mistakes. No content, messages, payments, readiness
              scores or task statuses were changed. This draft can become
              outdated when the source records change.
            </p>
          </section>
        )}
        {preview?.recent.length ? (
          <details className="border-t pt-4">
            <summary className="min-h-11 cursor-pointer font-semibold">
              Your recent AI requests in this module
            </summary>
            <ul className="mt-2 space-y-2 text-sm">
              {preview.recent.map((item, index) => (
                <li key={index}>
                  {new Date(item.createdAt).toLocaleString()} · {item.status} ·{" "}
                  {money(item.chargedMicros)} used or reserved
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
