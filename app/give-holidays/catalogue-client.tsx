"use client";

import { useState } from "react";
import { ArrowLeft, MapPin, Plane, Search } from "lucide-react";
import { TravelPackageLayout } from "@/components/travel-package-layout";
import type { CataloguePackage } from "@/lib/travel-package-display";
import { OrganizerModule, OrganizerModuleBody, StandaloneModuleHeader } from "@/components/organizer-module";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { money } from "@/lib/auction";

export default function TravelCatalogue({ packages, canReviewDrafts, auctionId = "" }: { packages: CataloguePackage[]; canReviewDrafts: boolean; auctionId?: string }) {
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("All regions");
  const [selected, setSelected] = useState<CataloguePackage | null>(null);
  const filtered = packages.filter(p => (region === "All regions" || p.region === region) && `${p.title} ${p.destination} ${p.category}`.toLowerCase().includes(search.toLowerCase()));
  return <OrganizerModule className="min-h-screen bg-[#faf7ef]">
    <StandaloneModuleHeader className="border-b bg-[#064c3d] px-5 py-5 text-white"><div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4"><a href="/give-holidays" className="font-serif text-2xl font-bold">GiveHolidays</a><a href={`/admin?auction=${encodeURIComponent(auctionId)}`} className="text-sm">Return to Gather →</a></div></StandaloneModuleHeader>
    <OrganizerModuleBody className="mx-auto max-w-[1280px] px-5 py-10 sm:px-8">
      <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#187761]">Give Holidays collection</p>
      <h1 className="mt-3 font-serif text-4xl font-semibold text-[#064c3d] sm:text-5xl">Extraordinary trips. Meaningful impact.</h1>
      <p className="mt-4 max-w-2xl leading-7 text-muted-foreground">Explore travel packages and review exactly what’s included before choosing an experience for your auction.</p>
      {canReviewDrafts && <p className="mt-6 rounded-xl border border-[#cfddca] bg-[#edf3e7] p-4 text-sm"><strong>Demo catalogue review.</strong> Draft packages are visible here to platform administrators only. Their terms, pricing and photos need approval before activation. Reservations and purchases are disabled for drafts. <a className="underline" href="/admin/give-holidays">Manage packages</a></p>}
      <div className="my-7 flex flex-wrap gap-3"><div className="relative min-w-60 flex-1"><Search size={16} className="absolute left-3 top-3"/><Input aria-label="Search travel packages" placeholder="Where would you like to go?" value={search} onChange={e => setSearch(e.target.value)} className="bg-white pl-10"/></div><select aria-label="Filter by region" value={region} onChange={e => setRegion(e.target.value)} className="rounded-lg border bg-white px-4 py-2 text-sm">{["All regions", ...new Set(packages.map(p => p.region || ""))].map(value => <option key={value}>{value}</option>)}</select></div>
      <p className="mb-4 text-sm text-muted-foreground">{filtered.length} package{filtered.length === 1 ? "" : "s"}</p>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{filtered.map(p => <article key={p.id} className="overflow-hidden rounded-2xl border border-[#dce5de] bg-white">
        {p.image ? <img src={p.image} alt={p.title} loading="lazy" className="aspect-[1.6] w-full object-cover"/> : <div className="flex aspect-[1.6] flex-col items-center justify-center gap-3 bg-[#e5eee6] text-[#36735f]"><Plane size={35} strokeWidth={1}/><span className="text-xs">Photography coming soon</span></div>}
        <div className="p-5"><p className="flex items-center gap-1 text-xs text-[#187761]"><MapPin size={12}/>{p.destination}{p.demo && <span className="ml-auto rounded-full bg-amber-50 px-2 py-1 text-amber-900">Demo draft</span>}</p><h2 className="mt-3 font-serif text-2xl font-semibold text-[#064c3d]">{p.title}</h2><p className="mt-2 text-sm text-muted-foreground">{[p.occupancy, p.stayLength].filter(Boolean).join(" · ")}</p><p className="mt-3 line-clamp-3 text-sm leading-6">{p.cardDescription}</p><div className="mt-5 flex items-end justify-between gap-3 border-t pt-4"><div><p className="text-xs uppercase tracking-wide text-muted-foreground">Stated value</p><p className="font-serif text-2xl text-[#064c3d]">{p.fairMarketValueCents > 0 ? money(p.fairMarketValueCents) : "Pending"}</p></div><Button onClick={() => setSelected(p)}>Explore package</Button></div></div>
      </article>)}</div>
      {!filtered.length && <p className="rounded-xl border bg-white p-8 text-center text-muted-foreground">{packages.length ? "No packages match these filters." : "Approved packages will appear here when the catalogue is ready."}</p>}
    </OrganizerModuleBody>
    <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent className="max-h-[92dvh] overflow-y-auto p-0 sm:p-0 sm:max-w-[1240px]"><DialogHeader className="sr-only"><DialogTitle>{selected?.title}</DialogTitle><DialogDescription>Give Holidays package details and terms</DialogDescription></DialogHeader>{selected && <TravelPackageLayout details={selected} notice={selected.demo ? "Demo draft · details are supplied for review and are not an offer for sale." : undefined} actionPanel={<div className="space-y-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#187761]">{selected.demo ? "Catalogue preview" : "For your auction"}</p><div><p className="text-sm text-muted-foreground">Stated package value</p><p className="mt-1 font-serif text-4xl text-[#064c3d]">{selected.fairMarketValueCents > 0 ? money(selected.fairMarketValueCents) : "To be confirmed"}</p></div>{selected.demo ? <><p className="text-sm leading-6">Nonprofit pricing and availability require approval before this package can be added to an auction.</p><Button className="w-full" disabled>Draft — not available to add</Button><p className="text-xs text-muted-foreground">Missing photos or values will stay pending; no prices are invented.</p></> : <><p className="text-sm leading-6">Choose your event in the organizer workspace to review approved starting bids and add this package.</p><Button asChild className="w-full"><a href={`/admin/experiences?auction=${encodeURIComponent(auctionId)}`}>Open auction items</a></Button></>}<button onClick={() => setSelected(null)} className="flex items-center gap-2 text-sm underline"><ArrowLeft size={14}/>Back to collection</button></div>}/>}</DialogContent></Dialog>
  </OrganizerModule>;
}
