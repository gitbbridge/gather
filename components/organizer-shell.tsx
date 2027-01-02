"use client";

import { useContext, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { WorkspaceLoading } from "@/components/workspace-loading";
import { workspaceDestination, workspacePageName } from "@/lib/workspace-navigation";
import { EventFeatureProvider, useEventFeatures } from "@/components/event-feature-workspace";
import { workspaceNavigationVisible } from "@/lib/event-features";
import { OrganizerLayoutContext, OrganizerPageLabelContext } from "@/components/organizer-module";
import ModuleAssistant from "@/components/module-assistant";
import type { AssistantModule } from "@/lib/module-assistant";
import { Bell, Eye, ChevronRight, BadgeDollarSign, Bot, ChevronDown, Contact, FileBarChart, Gavel, HandCoins, Handshake, History, LayoutDashboard, LayoutTemplate, LogOut, Mail, Menu, MessageSquare, PackageSearch, Plane, Plus, Settings, ShieldCheck, Target, Ticket, Users, WandSparkles, X } from "lucide-react";

type OrganizerShellProps = { children: ReactNode; auctionId: string; auctionName: string; organizationId: string; organizationName: string; nonprofitSlug?: string; activeItem?: string; workspace?: "organizer" | "emailMarketing" };
export function OrganizerShell(props: OrganizerShellProps) {
  const embedded = useContext(OrganizerLayoutContext);
  if (embedded) return <>{props.children}</>;
  return <OrganizerLayoutContext.Provider value={true}><EventFeatureProvider auctionId={props.auctionId}><OrganizerShellContent {...props}/></EventFeatureProvider></OrganizerLayoutContext.Provider>;
}
function OrganizerShellContent({ children, auctionId, auctionName, organizationId, organizationName, nonprofitSlug, activeItem = "Overview", workspace = "organizer" }: OrganizerShellProps) {
  const { config, error, loading } = useEventFeatures();
  const [navigating, setNavigating] = useState<string|null>(null);
  useEffect(() => { const reset = () => setNavigating(null); window.addEventListener("pageshow",reset); return () => window.removeEventListener("pageshow",reset); },[]);
  function follow(event:MouseEvent<HTMLDivElement>) {
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const anchor=(event.target as HTMLElement).closest("a");
    if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download"))return;
    const destination=workspaceDestination(anchor.href,window.location.origin);
    if(destination&&destination!==window.location.pathname+window.location.search){anchor.closest("[data-mobile-navigation]")?.removeAttribute("open");setNavigating(workspacePageName(anchor.href,window.location.origin));}
  }
  const assistants:Record<string,AssistantModule>={"Event details":"event_setup","Settings":"branding","Event day":"event_day","Auction page":"branding","Items":"items","Marketplace":"marketplace","Donor CRM":"crm","Contacts":"crm","Opportunities":"crm","CRM Reports":"crm","Messages":"messages","Email Marketing":"marketing","Email Campaigns":"marketing","Audiences":"marketing","Automations":"marketing","Templates":"marketing","Email Reports":"marketing","Email & receipts":"messages","Payments":"finance","Tickets":"tickets","Sponsors":"sponsors","Direct offers":"direct_offers","Gather Live":"live","Financial reports":"finance","Close out event":"closeout","Past auctions":"event_setup"};
  const assistant=assistants[activeItem];
  const query = `organization=${encodeURIComponent(organizationId)}&auction=${encodeURIComponent(auctionId)}`;
  const items = [
    ["Overview", `/admin?auction=${encodeURIComponent(auctionId)}`, LayoutDashboard],
    ["Event details", `/?view=Settings&auction=${encodeURIComponent(auctionId)}`, Settings],
    ["Event day", `/admin/event-day?${query}`, Ticket],
    ["Guest check-in", `/admin/check-in?${query}`, Users],
    ["Winner fulfillment", `/admin/fulfillment?${query}`, PackageSearch],
    ["Auction page", `/homepage?nonprofit=${encodeURIComponent(organizationId)}&auction=${encodeURIComponent(auctionId)}`, LayoutTemplate],
    ["Items", `/?view=Manage%20items&auction=${encodeURIComponent(auctionId)}`, PackageSearch],
    ["Marketplace", `/marketplace?${query}`, PackageSearch],
    ["Donor CRM", `/admin/crm?${query}`, Users],
    ["Messages", `/messages?${query}`, MessageSquare],
    ["Email Marketing", `/admin/email-marketing?${query}`, Mail],
    ["Email & receipts", `/admin/settings/email-receipts?${query}`, Mail],
    ["Payments", `/admin/settlement?auction=${encodeURIComponent(auctionId)}`, BadgeDollarSign],
    ["Tickets", `/admin/tickets?${query}`, Ticket],
    ["Sponsors", `/admin/sponsors?${query}`, Handshake],
    ["Direct offers", `/admin/direct-offers?${query}`, Plane],
    ["Gather Live", `/admin/live?auction=${encodeURIComponent(auctionId)}`, Gavel],
    ["Financial reports", `/admin/financial-report?${query}`, FileBarChart],
    ["Close out event", `/closeout?auction=${encodeURIComponent(auctionId)}`, HandCoins],
    ["Past auctions", `/admin/auctions?auction=${encodeURIComponent(auctionId)}`, History],
  ] as const;
  const marketingItems = [
    ["Email Campaigns", `/admin/email-marketing?${query}`, Mail],
    ["Audiences", `/admin/email-marketing?${query}&view=audiences`, Users],
    ["Contacts", `/admin/crm?${query}`, Contact],
    ["Opportunities", `/admin/crm?${query}&view=opportunities`, Target],
    ["Automations", `/admin/email-marketing?${query}&view=automations`, Bot],
    ["Templates", `/admin/email-marketing?${query}&view=templates`, WandSparkles],
    ["Email Reports", `/admin/email-marketing?${query}&view=reports`, FileBarChart],
  ] as const;
  const navigationLink = ([label, href, Icon]: (typeof items)[number] | (typeof marketingItems)[number]) => <a key={label} href={href} aria-current={activeItem === label ? "page" : undefined} className={`flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition ${activeItem === label ? "bg-[#dfece5] text-[#0f5a43]" : "text-[#385248] hover:bg-[#edf3ef] hover:text-[#164f3d]"}`}><Icon size={20}/><span>{label}</span></a>;
  const visibleItems = items.filter(([label]) => loading
    ? ["Overview", "Event details", "Auction page", "Items", "Payments", activeItem].includes(label)
    : workspaceNavigationVisible(label, activeItem, config));
  const groups = [
    ["Auction setup", ["Event details", "Auction page", "Items", "Marketplace", "Tickets", "Sponsors", "Direct offers"]],
    ["Supporters & messages", ["Donor CRM", "Messages", "Email Marketing"]],
    ["Event day", ["Event day", "Guest check-in", "Gather Live"]],
    ["Payments & closeout", ["Winner fulfillment", "Payments", "Financial reports", "Close out event"]],
    ["Advanced", ["Email & receipts", "Past auctions"]],
  ] as const;
  const section = (title: string, links: readonly ((typeof items)[number] | (typeof marketingItems)[number])[], surface: string) => links.length ? (
    <details key={`${title}:${activeItem}`} name={`organizer-sections-${surface}`} open={links.some(([label]) => label === activeItem)} className="group rounded-lg">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 text-sm font-semibold text-[#385248] hover:bg-[#edf3ef] focus-visible:outline-2 focus-visible:outline-[#175b47] [&::-webkit-details-marker]:hidden"><span>{title}</span><ChevronDown size={16} className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"/></summary>
      <div className="ml-3 space-y-0.5 border-l border-[#dce5de] py-1 pl-1">{links.map(navigationLink)}</div>
    </details>
  ) : null;
  const navigation = (surface: "desktop" | "mobile") => <>
    <a href="/" className="flex items-center gap-2 px-3 text-2xl font-semibold tracking-tight text-[#175b47]"><span className="grid size-8 place-items-center rounded-full bg-[#175b47] text-sm text-white">G</span>gather<span className="-ml-2 text-[#78a68b]">.</span></a>
    <div className="mt-4 rounded-xl border bg-white p-3"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Organization</p><p title={organizationName} className="mt-1 truncate text-sm font-semibold text-[#173f34]">{organizationName}</p><a href={`/admin/auctions?${query}`} aria-label="Choose an event" className="mt-2 flex min-h-10 items-center justify-between gap-2 rounded-lg bg-[#f1f6f3] px-3 text-sm"><span title={auctionName} className="truncate">{auctionName}</span><ChevronDown size={16}/></a></div>
    <nav className="mt-4 space-y-0.5" aria-label="Your auction">
      {items.filter(([label]) => label === "Overview").map(navigationLink)}
      {workspace === "emailMarketing" && section("CRM & email tools", marketingItems, surface)}
      {groups.map(([title, labels]) => section(title, (title === "Advanced" ? items : visibleItems).filter(([label]) => (labels as readonly string[]).includes(label)), surface))}
      <a href={`/admin/event-features?auction=${encodeURIComponent(auctionId)}`} aria-current={activeItem === "Explore event features" ? "page" : undefined} className={`mt-2 flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold text-[#175b47] ${activeItem === "Explore event features" ? "bg-[#dfece5]" : "bg-white hover:bg-[#edf3ef]"}`}><Plus size={17}/>Explore event features</a>
      {(error&&!config||config?.usageUnavailable)&&<p className="px-3 pt-2 text-sm leading-6 text-muted-foreground">All tools are shown while event setup is unavailable.</p>}
    </nav>
    <div className="mt-4 space-y-0.5 border-t pt-3">
      <a href="/onboarding" className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-semibold text-[#175b47] hover:bg-[#edf3ef]"><Plus size={18}/>New auction</a>
      <details key={`account:${activeItem}`} name={`organizer-sections-${surface}`} open={["Settings", "Security"].includes(activeItem)} className="group rounded-lg"><summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 text-sm font-semibold text-[#385248] hover:bg-[#edf3ef] [&::-webkit-details-marker]:hidden">Account &amp; settings<ChevronDown size={16} className="transition-transform group-open:rotate-180 motion-reduce:transition-none"/></summary><div className="ml-3 space-y-0.5 border-l border-[#dce5de] py-1 pl-1">
        <a href={`/admin/security?${query}`} aria-current={activeItem === "Security" ? "page" : undefined} className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm text-[#385248] hover:bg-[#edf3ef]"><ShieldCheck size={18}/>Security</a>
        <a href={`/admin/settings?${query}`} aria-current={activeItem === "Settings" ? "page" : undefined} className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm text-[#385248] hover:bg-[#edf3ef]"><Settings size={18}/>Settings</a>
        <a href="/auth/signout?return_to=%2F" className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm text-[#7b413c] hover:bg-red-50"><LogOut size={18}/>Sign out</a>
      </div></details>
      {nonprofitSlug && <a href={`/n/${nonprofitSlug}`} target="_blank" rel="noreferrer" className="mt-2 flex min-h-10 items-center justify-center rounded-lg border px-3 text-sm font-semibold text-[#175b47] hover:bg-white">View auction as bidder</a>}
    </div>
  </>;
  return <div onClick={follow} className="min-h-screen bg-[#f8faf9] lg:grid lg:grid-cols-[284px_minmax(0,1fr)]">
    <aside className="hidden h-screen overflow-y-auto scrollbar-none border-r bg-[#fbfdfc] px-3 py-5 lg:sticky lg:top-0 lg:block">{navigation("desktop")}</aside>
    <div className="min-w-0">
      <header className="sticky top-0 z-30 border-b bg-white px-4 sm:px-6 lg:px-8 xl:px-10">
        <div className="flex min-h-[76px] flex-wrap items-center justify-between gap-x-5 gap-y-3 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <details data-mobile-navigation className="lg:hidden"><summary aria-label="Open navigation" className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-lg border px-3 text-base font-semibold text-[#175b47]"><Menu size={20}/><span className="hidden sm:inline">Menu</span></summary><div className="fixed inset-0 z-50 overflow-y-auto scrollbar-none bg-[#fbfdfc] px-4 py-5 shadow-xl"><div className="mb-4 flex justify-end"><button type="button" aria-label="Close navigation" onClick={event=>event.currentTarget.closest("details")?.removeAttribute("open")} className="flex size-12 items-center justify-center rounded-lg border"><X size={21}/></button></div>{navigation("mobile")}</div></details>
            <nav aria-label="Breadcrumb" className="min-w-0"><ol className="flex min-w-0 items-center gap-2 text-sm text-[#61756d]"><li className="hidden sm:block"><a href={`/admin/auctions?${query}`} className="hover:text-[#175b47]">Fundraisers</a></li><li aria-hidden="true" className="hidden sm:block"><ChevronRight size={15}/></li><li className="min-w-0"><a href={`/admin?auction=${encodeURIComponent(auctionId)}`} className="block max-w-[24rem] truncate font-medium text-[#173f34]">{auctionName}</a></li></ol><p className="mt-1 truncate text-xs text-muted-foreground" aria-current="page">{activeItem}</p></nav>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {assistant&&<ModuleAssistant selection={{module:assistant,...(auctionId?{auctionId}:{}),...(organizationId?{organizationId}:{})}}/>}
            <a href={`/messages?${query}`} aria-label="Event messages" title="Event messages" className="grid size-11 place-items-center rounded-lg text-[#385248] hover:bg-[#edf3ef]"><Bell size={20}/></a>
            {auctionId&&<a href={nonprofitSlug?`/n/${nonprofitSlug}`:`/?auction=${encodeURIComponent(auctionId)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#175b47] px-4 text-sm font-semibold text-white"><Eye size={17}/><span>View auction</span></a>}
          </div>
        </div>
      </header>
      <main id="workspace-content" className="px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 xl:px-10"><div className="organizer-content w-full min-w-0"><OrganizerPageLabelContext.Provider value={navigating||activeItem}>{navigating?<WorkspaceLoading/>:children}</OrganizerPageLabelContext.Provider></div></main>
    </div>
  </div>;
}
