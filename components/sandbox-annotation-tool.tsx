"use client";

import { useEffect, useRef, useState } from "react";
import { Bug, Check, MousePointer2, Send, X } from "lucide-react";
import {
  annotationIssueTypes,
  annotationPriorities,
  annotationTitle,
  moduleForPath,
  sanitizeElementText,
  type SandboxAnnotation,
} from "@/lib/sandbox-annotations";

type SelectedTarget = {
  element: HTMLElement;
  annotation: SandboxAnnotation;
  rect: DOMRect;
};

function escapeCss(value: string) {
  return typeof CSS !== "undefined" && CSS.escape
    ? CSS.escape(value)
    : value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

function selectorFor(element: HTMLElement) {
  const annotationId = element.dataset.annotationId;
  if (annotationId) return `[data-annotation-id="${escapeCss(annotationId)}"]`;
  if (element.id) return `#${escapeCss(element.id)}`;
  const testId = element.dataset.testid;
  if (testId) return `[data-testid="${escapeCss(testId)}"]`;
  const parts: string[] = [];
  let current: HTMLElement | null = element;
  while (current && current !== document.body && parts.length < 6) {
    let part = current.tagName.toLowerCase();
    const name = current.getAttribute("name");
    if (name) part += `[name="${escapeCss(name)}"]`;
    else {
      const siblings = current.parentElement
        ? Array.from(current.parentElement.children).filter(
            (child) => child.tagName === current?.tagName,
          )
        : [];
      if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
    }
    parts.unshift(part);
    current = current.parentElement;
  }
  return parts.join(" > ").slice(0, 1000) || element.tagName.toLowerCase();
}

function labelFor(element: HTMLElement) {
  const labelledBy = element.getAttribute("aria-labelledby");
  const labelledText = labelledBy
    ?.split(/\s+/)
    .map((id) => document.getElementById(id)?.textContent || "")
    .join(" ");
  return sanitizeElementText(
    element.getAttribute("aria-label") ||
      labelledText ||
      element.getAttribute("title") ||
      (element instanceof HTMLInputElement ? element.placeholder || element.value : "") ||
      element.innerText ||
      element.textContent ||
      element.tagName.toLowerCase(),
  ).slice(0, 240);
}

function targetFrom(element: HTMLElement): SelectedTarget {
  const rect = element.getBoundingClientRect();
  const url = new URL(window.location.href);
  const text = sanitizeElementText(element.innerText || element.textContent || "");
  return {
    element,
    rect,
    annotation: {
      selectedElementLabel: labelFor(element),
      selectedElementTag: element.tagName.toLowerCase(),
      selectedElementSelector: selectorFor(element),
      selectedElementText: text,
      module: moduleForPath(url.pathname),
      auctionId: url.searchParams.get("auction"),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      elementBounds: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      userAgent: navigator.userAgent,
      language: navigator.language,
    },
  };
}

export function SandboxAnnotationTool() {
  const [authorized, setAuthorized] = useState(false);
  const [active, setActive] = useState(false);
  const [hovered, setHovered] = useState<DOMRect | null>(null);
  const [selected, setSelected] = useState<SelectedTarget | null>(null);
  const [note, setNote] = useState("");
  const [issueType, setIssueType] = useState<(typeof annotationIssueTypes)[number]>("Requested Change");
  const [priority, setPriority] = useState<(typeof annotationPriorities)[number]>("Medium");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/testing/annotation-access", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return { allowed: false };
        return (await response.json()) as { allowed: boolean };
      })
      .then(async (value) => {
        if (!value.allowed) return;
        const initialized = await fetch("/api/testing/annotation-access", {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: controller.signal,
        });
        if (initialized.ok) setAuthorized(true);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!active || selected) return;
    const selectable = (event: Event) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      return target && !target.closest("[data-annotation-ui]") ? target : null;
    };
    const move = (event: PointerEvent) => {
      const target = selectable(event);
      if (target) setHovered(target.getBoundingClientRect());
    };
    const leave = () => setHovered(null);
    const choose = (event: MouseEvent) => {
      const target = selectable(event);
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      setSelected(targetFrom(target));
      setHovered(null);
    };
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch") touchStart.current = { x: event.clientX, y: event.clientY };
    };
    const pointerUp = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !touchStart.current) return;
      const distance = Math.hypot(event.clientX - touchStart.current.x, event.clientY - touchStart.current.y);
      touchStart.current = null;
      if (distance > 12) return;
      const target = selectable(event);
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      setSelected(targetFrom(target));
      setHovered(null);
    };
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerleave", leave, true);
    document.addEventListener("dblclick", choose, true);
    document.addEventListener("pointerdown", pointerDown, true);
    document.addEventListener("pointerup", pointerUp, true);
    return () => {
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerleave", leave, true);
      document.removeEventListener("dblclick", choose, true);
      document.removeEventListener("pointerdown", pointerDown, true);
      document.removeEventListener("pointerup", pointerUp, true);
    };
  }, [active, selected]);

  useEffect(() => {
    if (!active) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (selected) setSelected(null);
      else setActive(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [active, selected]);

  const cancel = () => {
    setSelected(null);
    setHovered(null);
    setNote("");
    setMessage("");
  };

  const submit = async () => {
    if (!selected || note.trim().length < 5) {
      setMessage("Enter at least five characters describing the issue or change.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const url = new URL(window.location.href);
      const journeyRunId = url.searchParams.get("journeyRun");
      const journeyStepId = url.searchParams.get("journeyStep");
      const journeyRole = url.searchParams.get("journeyRole");
      const response = await fetch("/api/testing/issues", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: annotationTitle(selected.annotation.module, selected.annotation.selectedElementLabel),
          userRole: "Gather Platform Administrator",
          workflowArea: selected.annotation.module,
          issueType,
          priority,
          description: note.trim(),
          expectedBehavior: "",
          actualBehavior: selected.annotation.selectedElementText,
          pageUrl: window.location.href,
          annotation: selected.annotation,
          journeyContext: journeyRunId && journeyStepId && journeyRole ? {
            runId: journeyRunId,
            stepId: journeyStepId,
            role: journeyRole,
          } : undefined,
        }),
      });
      const result = (await response.json()) as { error?: string; duplicate?: boolean };
      if (!response.ok) throw new Error(result.error || "Unable to submit annotation.");
      setMessage(result.duplicate ? "This annotation is already in the review queue." : "Annotation submitted to the sandbox review queue.");
      setNote("");
      setSelected(null);
      setTimeout(() => setMessage(""), 5000);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to submit annotation.");
    } finally {
      setSaving(false);
    }
  };

  if (!authorized) return null;
  const outline = selected?.rect || hovered;
  return (
    <div data-annotation-ui>
      {outline && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed z-[998] rounded-md border-2 ${selected ? "border-amber-500 bg-amber-300/15" : "border-sky-500 bg-sky-300/10"}`}
          style={{ left: outline.x, top: outline.y, width: outline.width, height: outline.height }}
        />
      )}
      {!active ? (
        <button
          type="button"
          onClick={() => setActive(true)}
          className="fixed bottom-4 right-4 z-[997] flex min-h-12 items-center gap-2 rounded-full bg-[#175b47] px-5 font-semibold text-white shadow-xl hover:bg-[#104737] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175b47]"
        >
          <MousePointer2 size={18} /> Annotate page
        </button>
      ) : (
        <div className="fixed bottom-4 left-1/2 z-[999] flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-white p-3 shadow-2xl">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><Bug size={18} /></span>
            <div className="min-w-0"><p className="font-semibold text-[#173d31]">Annotation mode</p><p className="truncate text-sm text-[#66786f]">Double-click an element. On touch, tap it once.</p></div>
          </div>
          <button type="button" onClick={() => { cancel(); setActive(false); }} className="grid size-11 shrink-0 place-items-center rounded-xl border" aria-label="Exit annotation mode"><X size={18} /></button>
        </div>
      )}
      {selected && (
        <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-950/25 p-0 sm:items-center sm:p-5" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="annotation-title" className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#56806d]">Sandbox annotation</p><h2 id="annotation-title" className="mt-1 text-xl font-semibold text-[#173d31]">Add a review note</h2></div><button type="button" onClick={cancel} className="grid size-11 shrink-0 place-items-center rounded-xl border" aria-label="Cancel annotation"><X size={18} /></button></div>
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"><p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Selected element</p><p className="mt-1 break-words text-sm font-semibold text-amber-950">{selected.annotation.selectedElementLabel}</p><p className="mt-1 text-xs text-amber-800">{selected.annotation.module} · &lt;{selected.annotation.selectedElementTag}&gt;</p></div>
            <label className="mt-5 block"><span className="mb-2 block text-sm font-semibold text-[#30483e]">What needs attention?</span><textarea autoFocus value={note} onChange={(event) => setNote(event.target.value)} rows={5} maxLength={5000} className="w-full resize-y rounded-xl border border-[#cfdad3] px-3 py-3 text-base outline-none focus:border-[#175b47] focus:ring-2 focus:ring-[#175b47]/15" placeholder="Describe the problem or requested change…" /></label>
            <div className="mt-4 grid gap-3 sm:grid-cols-2"><label><span className="mb-2 block text-sm font-semibold text-[#30483e]">Type</span><select value={issueType} onChange={(event) => setIssueType(event.target.value as typeof issueType)} className="min-h-11 w-full rounded-xl border border-[#cfdad3] bg-white px-3 text-base">{annotationIssueTypes.map((value) => <option key={value}>{value}</option>)}</select></label><label><span className="mb-2 block text-sm font-semibold text-[#30483e]">Priority</span><select value={priority} onChange={(event) => setPriority(event.target.value as typeof priority)} className="min-h-11 w-full rounded-xl border border-[#cfdad3] bg-white px-3 text-base">{annotationPriorities.map((value) => <option key={value}>{value}</option>)}</select></label></div>
            {message && <p role="status" className="mt-4 rounded-xl bg-[#edf5f0] px-4 py-3 text-sm font-semibold text-[#315a49]">{message}</p>}
            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"><button type="button" onClick={cancel} className="min-h-11 rounded-full border px-5 font-semibold">Cancel</button><button type="button" disabled={saving} onClick={() => void submit()} className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#175b47] px-5 font-semibold text-white disabled:opacity-60">{saving ? "Submitting…" : <><Send size={16} /> Submit annotation</>}</button></div>
          </section>
        </div>
      )}
      {message && !selected && <div role="status" className="fixed bottom-20 right-4 z-[1001] flex max-w-sm items-center gap-2 rounded-xl bg-[#173d31] px-4 py-3 text-sm font-semibold text-white shadow-xl"><Check size={17} />{message}</div>}
    </div>
  );
}
