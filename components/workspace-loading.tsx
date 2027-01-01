"use client";

import { OrganizerModule } from "@/components/organizer-module";
import { LoaderCircle } from "lucide-react";
import { useContext } from "react";
import { OrganizerPageLabelContext } from "@/components/organizer-module";
import { workspaceLoadingLabel } from "@/lib/workspace-navigation";

/** One loading treatment for route changes, code loading, and initial data. */
export function WorkspaceLoading({label,inline=false}:{label?:string;inline?:boolean}={}) {
  const page=useContext(OrganizerPageLabelContext);
  return <OrganizerModule standaloneTag="div" className={inline?"w-full":"min-h-screen bg-[#f8faf9] p-6 sm:p-8"}>
    <section role="status" aria-live="polite" aria-busy="true" className="flex min-h-28 w-full items-center gap-3 rounded-xl border bg-white px-6 py-8 text-muted-foreground">
      <LoaderCircle aria-hidden="true" className="size-5 shrink-0 text-[#175b47] motion-safe:animate-spin"/><p className="text-base">{label||workspaceLoadingLabel(page)}</p>
    </section>
  </OrganizerModule>;
}

export function WorkspaceState({title,description,children}:{title:string;description:string;children?:React.ReactNode}) {
  return <OrganizerModule standaloneTag="div" className="min-h-screen bg-[#f8faf9] p-6 sm:p-8"><section className="rounded-xl border bg-white p-6"><h1 className="text-2xl font-semibold text-[#173f34]">{title}</h1><p role="alert" className="mt-3 max-w-2xl text-muted-foreground">{description}</p>{children}</section></OrganizerModule>;
}
