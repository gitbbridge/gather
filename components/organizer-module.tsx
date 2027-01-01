"use client";
import { createContext, useContext, type ReactNode } from "react";
export const OrganizerLayoutContext = createContext(false);
export const OrganizerPageLabelContext = createContext("workspace");
function embeddedClasses(className="") {
  const retained=className.split(/\s+/).filter(token=>!/(^|:)(mx-auto|max-w-|min-h-screen|h-dvh|p[xy]?-|bg-\[)/.test(token));
  return `w-full min-w-0 ${retained.join(" ")}`;
}

/** Standalone modules keep their public layout; organizer routes use the shared shell. */
export function OrganizerModule({ children, className, standaloneTag = "main",organizerClassName }: { children: ReactNode; className?: string; standaloneTag?: "main" | "div";organizerClassName?:string }) {
  const embedded = useContext(OrganizerLayoutContext);
  const Tag = embedded ? "div" : standaloneTag;
  return <Tag className={embedded ? organizerClassName||embeddedClasses(className) : className}>{children}</Tag>;
}
export function OrganizerModuleBody({ children, className, standaloneTag = "div" }: { children: ReactNode; className?: string; standaloneTag?: "main" | "div" }) {
  const embedded = useContext(OrganizerLayoutContext);
  const Tag = embedded ? "div" : standaloneTag;
  return <Tag className={embedded ? embeddedClasses(className) : className}>{children}</Tag>;
}
export function StandaloneModuleHeader({ children, className, organizerActions }: { children: ReactNode; className?: string; organizerActions?: ReactNode }) {
  return useContext(OrganizerLayoutContext)
    ? organizerActions ? <div className="mb-5 flex flex-wrap justify-end gap-3">{organizerActions}</div> : null
    : <header className={className}>{children}</header>;
}
