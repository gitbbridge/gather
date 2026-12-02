"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Circle, ExternalLink, History, Play, RotateCcw, ShieldCheck } from "lucide-react";
import {
  journeyProgress,
  journeyStatuses,
  journeyStepHref,
  latestStepResults,
  type JourneyDefinition,
  type JourneyRole,
  type JourneyStatus,
} from "@/lib/sandbox-user-journeys";

type JourneyRun = { id: string; role: JourneyRole; startedByEmail: string; implementationVersion: string; status: string; startedAt: number; updatedAt: number; completedAt: number | null };
type JourneyResult = { id: string; runId: string; stepId: string; status: JourneyStatus; comments: string; recordedByEmail: string; testedAt: number; createdAt: number };
type JourneyIssue = { runId: string; stepId: string; id: string; title: string; status: string; priority: string; pageUrl: string };
type JourneyData = { journeys: JourneyDefinition[]; runs: JourneyRun[]; results: JourneyResult[]; issues: JourneyIssue[] };

const statusStyle: Record<JourneyStatus, string> = {
  "Not Tested": "border-slate-200 bg-slate-50 text-slate-700",
  Passed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  Failed: "border-red-200 bg-red-50 text-red-800",
  Blocked: "border-amber-200 bg-amber-50 text-amber-900",
};

export default function UserJourneys() {
  const [data, setData] = useState<JourneyData | null>(null);
  const [selectedRole, setSelectedRole] = useState<JourneyRole>("Nonprofit Organizer");
  const [activeRunId, setActiveRunId] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { status: JourneyStatus; comments: string }>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    const response = await fetch("/api/testing/journeys", { cache: "no-store" });
    const payload = await response.json() as JourneyData & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Unable to load user journeys.");
    setData(payload);
    const selectedRuns = payload.runs.filter((run) => run.role === selectedRole);
    if (!activeRunId && selectedRuns[0]) setActiveRunId(selectedRuns[0].id);
  };

  useEffect(() => {
    let mounted = true;
    fetch("/api/testing/journeys", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as JourneyData & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Unable to load user journeys.");
        if (!mounted) return;
        setData(payload);
        const selectedRuns = payload.runs.filter((run) => run.role === "Nonprofit Organizer");
        if (selectedRuns[0]) setActiveRunId(selectedRuns[0].id);
      })
      .catch((loadError: unknown) => { if (mounted) setError(loadError instanceof Error ? loadError.message : "Unable to load user journeys."); });
    return () => { mounted = false; };
  }, []);

  const definition = data?.journeys.find((journey) => journey.role === selectedRole);
  const activeRun = data?.runs.find((run) => run.id === activeRunId);
  const runResults = useMemo(() => data?.results.filter((result) => result.runId === activeRunId) || [], [data, activeRunId]);
  const latest = useMemo(() => latestStepResults(runResults), [runResults]);
  const progress = definition ? journeyProgress(definition.steps.map((step) => step.id), runResults) : { passed: 0, failed: 0, blocked: 0, untested: 0, total: 0, percent: 0, verified: false };

  const start = async (newRun = false) => {
    setBusy("start"); setError("");
    try {
      const response = await fetch("/api/testing/journeys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "start", role: selectedRole, newRun }) });
      const payload = await response.json() as { runId?: string; error?: string };
      if (!response.ok || !payload.runId) throw new Error(payload.error || "Unable to start this journey.");
      setActiveRunId(payload.runId);
      await load();
    } catch (startError) { setError(startError instanceof Error ? startError.message : "Unable to start this journey."); }
    finally { setBusy(""); }
  };

  const save = async (stepId: string) => {
    if (!activeRunId) return;
    const current = latest.get(stepId);
    const draft = drafts[stepId] || { status: current?.status || "Not Tested", comments: current?.comments || "" };
    setBusy(stepId); setError("");
    try {
      const response = await fetch("/api/testing/journeys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "record", runId: activeRunId, role: selectedRole, stepId, ...draft }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Unable to save this result.");
      setDrafts((items) => { const next = { ...items }; delete next[stepId]; return next; });
      await load();
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Unable to save this result."); }
    finally { setBusy(""); }
  };

  if (!data && !error) return <section id="user-journeys" className="rounded-3xl border border-[#dce5df] bg-white p-8 text-center text-[#66786f]">Loading User Journey Validation…</section>;
  if (!data) return <section id="user-journeys" className="rounded-3xl border border-red-200 bg-red-50 p-8 text-red-800"><AlertTriangle className="mr-2 inline h-5 w-5" />{error || "Unable to load User Journey Validation."}</section>;

  return (
    <section id="user-journeys" className="scroll-mt-16 overflow-hidden rounded-3xl border border-[#dce5df] bg-white shadow-sm">
      <div className="border-b border-[#e4ebe6] bg-gradient-to-br from-[#f8fbf9] to-[#e8f3ed] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div><p className="text-xs font-bold uppercase tracking-[0.17em] text-[#56806d]">End-to-end sandbox verification</p><h2 className="mt-2 text-2xl font-semibold text-[#173d31]">User Journey Validation</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-[#60736a]">Test complete workflows across modules. Opening a page never marks a step passed; an administrator must record every result after performing the action.</p></div>
          <div className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${progress.verified ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-[#cadbd1] bg-white text-[#315a49]"}`}><ShieldCheck className="mr-2 inline h-4 w-4" />{progress.verified ? "Journey verified" : `${progress.passed} of ${progress.total} passed`}</div>
        </div>
        <div className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {data.journeys.map((journey) => {
            const latestRun = data.runs.find((run) => run.role === journey.role);
            const results = latestRun ? data.results.filter((result) => result.runId === latestRun.id) : [];
            const roleProgress = journeyProgress(journey.steps.map((step) => step.id), results);
            return <button key={journey.role} type="button" onClick={() => { setSelectedRole(journey.role); setActiveRunId(data.runs.find((run) => run.role === journey.role)?.id || ""); }} className={`min-h-24 rounded-2xl border p-4 text-left transition ${selectedRole === journey.role ? "border-[#175b47] bg-white shadow-sm" : "border-[#d9e4de] bg-white/60 hover:bg-white"}`}><span className="block text-sm font-semibold text-[#173d31]">{journey.role}</span><span className="mt-2 block text-xs text-[#66786f]">{roleProgress.passed}/{roleProgress.total} passed · {roleProgress.percent}%</span><span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#e4ece7]"><span className="block h-full bg-[#27815f]" style={{ width: `${roleProgress.percent}%` }} /></span></button>;
          })}
        </div>
      </div>

      <div className="p-5 sm:p-8">
        {error && <div role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800"><AlertTriangle className="mr-2 inline h-4 w-4" />{error}</div>}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><h3 className="text-xl font-semibold text-[#173d31]">{selectedRole}</h3><p className="mt-1 max-w-2xl text-sm text-[#66786f]">{definition?.summary}</p>{activeRun && <p className="mt-2 text-xs text-[#718078]">Run started {new Date(activeRun.startedAt).toLocaleString()} by {activeRun.startedByEmail || "sandbox administrator"}{activeRun.implementationVersion ? ` · ${activeRun.implementationVersion.slice(0, 12)}` : ""}</p>}</div>
          <div className="flex flex-wrap gap-2">{activeRunId ? <><button type="button" disabled={busy === "start"} onClick={() => void start(true)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#cfdad3] px-4 text-sm font-semibold text-[#175b47]"><RotateCcw size={15} /> New run</button></> : <button type="button" disabled={busy === "start"} onClick={() => void start(false)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#175b47] px-5 text-sm font-semibold text-white"><Play size={15} /> Start journey</button>}</div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Metric label="Passed" value={progress.passed} tone="text-emerald-700" /><Metric label="Failed" value={progress.failed} tone="text-red-700" /><Metric label="Blocked" value={progress.blocked} tone="text-amber-800" /><Metric label="Not tested" value={progress.untested} tone="text-slate-700" /><Metric label="Completion" value={`${progress.percent}%`} tone="text-[#175b47]" />
        </div>

        {!activeRunId ? <div className="mt-7 rounded-2xl border border-dashed border-[#bdcec4] bg-[#fafcfb] p-8 text-center"><Circle className="mx-auto h-7 w-7 text-[#7a9185]" /><p className="mt-3 font-semibold text-[#30483e]">Start this journey to record persistent results.</p></div> : (
          <div className="mt-7 space-y-4">
            {definition?.steps.map((step, index) => {
              const current = latest.get(step.id);
              const status = drafts[step.id]?.status || current?.status || "Not Tested";
              const comments = drafts[step.id]?.comments ?? current?.comments ?? "";
              const issues = data.issues.filter((issue) => issue.runId === activeRunId && issue.stepId === step.id);
              const history = runResults.filter((result) => result.stepId === step.id);
              return <article key={step.id} className="rounded-2xl border border-[#dce5df] p-4 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e5f1ea] text-sm font-bold text-[#175b47]">{index + 1}</span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h4 className="font-semibold text-[#173d31]">{step.title}</h4><span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusStyle[status]}`}>{status}</span></div><p className="mt-1 text-sm leading-6 text-[#66786f]">{step.instruction}</p><div className="mt-2 flex flex-wrap gap-1.5">{step.modules.map((module) => <span key={module} className="rounded-full bg-[#edf5f0] px-2.5 py-1 text-[10px] font-semibold text-[#315a49]">{module}</span>)}</div></div></div>
                  <a href={journeyStepHref(step.href, { runId: activeRunId, role: selectedRole, stepId: step.id })} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-[#bfd0c6] px-4 text-sm font-semibold text-[#175b47]">Open test page <ExternalLink size={14} /></a>
                </div>
                <div className="mt-4 grid gap-3 border-t border-[#e5ebe7] pt-4 md:grid-cols-[180px_1fr_auto]">
                  <label><span className="mb-1 block text-xs font-semibold text-[#526a5e]">Test result</span><select value={status} onChange={(event) => setDrafts((items) => ({ ...items, [step.id]: { status: event.target.value as JourneyStatus, comments } }))} className="min-h-11 w-full rounded-xl border border-[#cfdad3] bg-white px-3 text-sm">{journeyStatuses.map((item) => <option key={item}>{item}</option>)}</select></label>
                  <label><span className="mb-1 block text-xs font-semibold text-[#526a5e]">Comments or verification evidence</span><input value={comments} onChange={(event) => setDrafts((items) => ({ ...items, [step.id]: { status, comments: event.target.value } }))} maxLength={3000} className="min-h-11 w-full rounded-xl border border-[#cfdad3] px-3 text-sm" placeholder="What did you verify, or what blocked the test?" /></label>
                  <button type="button" disabled={busy === step.id} onClick={() => void save(step.id)} className="self-end min-h-11 rounded-full bg-[#175b47] px-5 text-sm font-semibold text-white disabled:opacity-60">{busy === step.id ? "Saving…" : "Save result"}</button>
                </div>
                {(issues.length > 0 || history.length > 1) && <div className="mt-4 grid gap-3 md:grid-cols-2">{issues.length > 0 && <div className="rounded-xl border border-red-100 bg-red-50 p-3"><p className="text-xs font-bold uppercase tracking-wide text-red-800">Associated issues</p>{issues.map((issue) => <a key={issue.id} href={`/testing?issue=${issue.id}#report-issue`} className="mt-2 block text-sm font-semibold text-red-900 hover:underline">{issue.title} · {issue.status}</a>)}</div>}{history.length > 1 && <details className="rounded-xl border border-[#e0e8e3] bg-[#fbfcfb] p-3"><summary className="cursor-pointer text-xs font-bold uppercase tracking-wide text-[#526a5e]"><History className="mr-1 inline h-3.5 w-3.5" /> Prior results ({history.length - 1})</summary><div className="mt-2 space-y-2">{history.slice(1).map((item) => <p key={item.id} className="text-xs text-[#66786f]"><strong>{item.status}</strong> · {new Date(item.testedAt).toLocaleString()} · {item.recordedByEmail}{item.comments ? ` — ${item.comments}` : ""}</p>)}</div></details>}</div>}
              </article>;
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function Metric({ label, value, tone }: { label: string; value: string | number; tone: string }) {
  return <div className="rounded-xl border border-[#e0e8e3] bg-[#fbfcfb] p-3"><p className="text-xs text-[#6d8076]">{label}</p><p className={`mt-1 text-xl font-semibold ${tone}`}>{value}</p></div>;
}
