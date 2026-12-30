"use client";
import { CircleHelp, Info } from "lucide-react";
import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { runSheetHelp, type HelpTopic, type RunSheetHelpId } from "@/lib/help-content";

function Instructions({ topic }: { topic: HelpTopic }) {
  return <><ol className="list-decimal space-y-3 pl-5 text-base leading-7">{topic.instructions.map(step => <li key={step}>{step}</li>)}</ol>{topic.example && <p className="rounded-lg bg-[#edf4ef] p-4 text-base leading-7"><strong>Example: </strong>{topic.example}</p>}</>;
}

export function ContextHelp({ topicId }: { topicId: RunSheetHelpId }) {
  const topic = runSheetHelp[topicId];
  return <Dialog><TooltipProvider delayDuration={250}><Tooltip><TooltipTrigger asChild><DialogTrigger asChild><button type="button" aria-label={`Help: ${topic.title}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full align-middle text-[#175b47] transition hover:bg-[#e8f1ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175b47]"><Info aria-hidden="true" size={18} /></button></DialogTrigger></TooltipTrigger><TooltipContent sideOffset={5} className="max-w-72 px-4 py-3 text-sm leading-6">{topic.summary}<span className="mt-1 block font-semibold">Select for instructions.</span></TooltipContent></Tooltip></TooltipProvider><DialogContent className="sm:max-w-xl"><DialogHeader><DialogTitle>{topic.title}</DialogTitle><DialogDescription className="text-base leading-7">{topic.summary}</DialogDescription></DialogHeader><Instructions topic={topic} /><a className="min-h-11 py-2 text-base font-semibold text-[#175b47] underline" href={`/help/organizers#run-sheet-${topicId}`} target="_blank" rel="noreferrer">Read this in the Organizer Guide<span className="sr-only"> (opens in a new tab)</span></a></DialogContent></Dialog>;
}

export function RunSheetPageHelp() {
  return <Dialog><DialogTrigger asChild><button type="button" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border bg-white px-4 py-2 font-medium text-[#175b47] hover:bg-[#edf4ef] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175b47]"><CircleHelp size={18} aria-hidden="true" />Help with this page</button></DialogTrigger><DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>How to use your event run sheet</DialogTitle><DialogDescription className="text-base leading-7">Plan the work, keep responsibilities clear, and record what is done.</DialogDescription></DialogHeader><p className="text-base leading-7">Start with a suggested checklist or add a task. Choose its phase, add any agreed responsibilities and deadlines, then save. Use filters to focus on the work you need now.</p><div className="space-y-3">{Object.entries(runSheetHelp).map(([id, topic]) => <details key={id} className="rounded-lg border p-4"><summary className="min-h-11 cursor-pointer content-center pr-4 text-base font-semibold">{topic.title}</summary><div className="mt-3 space-y-4"><p className="text-base leading-7 text-muted-foreground">{topic.summary}</p><Instructions topic={topic} /></div></details>)}</div><a className="min-h-11 py-2 text-base font-semibold text-[#175b47] underline" href="/help/organizers#event-run-sheet" target="_blank" rel="noreferrer">Open the Organizer Guide<span className="sr-only"> (opens in a new tab)</span></a></DialogContent></Dialog>;
}

export function HelpFieldLabel({ htmlFor, children, topicId }: { htmlFor: string; children: ReactNode; topicId: RunSheetHelpId }) {
  return <div className="flex items-center gap-1"><label htmlFor={htmlFor} className="font-medium">{children}</label><ContextHelp topicId={topicId} /></div>;
}
