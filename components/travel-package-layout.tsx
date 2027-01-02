"use client";

import { useId, type ReactNode } from "react";
import { ArrowDown, BedDouble, CalendarDays, Check, Images, MapPin, Plane, Users } from "lucide-react";

/** Display facts only. Private package economics never belong in this component. */
export type TravelPackageDetails = {
  title: string;
  destination?: string;
  region?: string;
  description?: string;
  image?: string;
  galleryUrls?: string[];
  stayLength?: string;
  occupancy?: string;
  roomType?: string;
  included?: string;
  notIncluded?: string;
  namedHotels?: string;
  blackoutDates?: string;
  restrictions?: string;
  bookingTerms?: string;
  expirationTerms?: string;
  expirationDate?: string;
  bookingLeadTimeDays?: number | null;
  cancellationTerms?: string;
  refundTerms?: string;
  redemptionInstructions?: string;
};

function FactSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-4"><h2 className="font-serif text-2xl font-semibold tracking-tight text-[#064c3d] sm:text-3xl">{title}</h2>{children}</section>;
}

export function TravelPackageLayout({ details: p, actionPanel, notice }: {
  details: TravelPackageDetails; actionPanel: ReactNode; notice?: ReactNode;
}) {
  const galleryId = useId();
  const photos = [...new Set([p.image, ...(p.galleryUrls || [])].filter((url): url is string => !!url))];
  const terms = [
    ["Booking", p.bookingTerms || (p.bookingLeadTimeDays ? `Book at least ${p.bookingLeadTimeDays} days ahead.` : "")],
    ["Travel validity", p.expirationTerms || p.expirationDate],
    ["Restrictions", p.restrictions],
    ["Cancellation", p.cancellationTerms],
    ["Refunds", p.refundTerms],
    ["Redemption", p.redemptionInstructions],
  ].filter(([, value]) => value);
  return <div className="bg-[#faf7ef] text-[#254b42]">
    <div className="mx-auto max-w-[1280px] px-5 py-8 sm:px-8 sm:py-10">
      {notice && <div className="mb-6 rounded-xl border border-[#c6dcd3] bg-[#e8f1ec] px-4 py-3 text-sm">{notice}</div>}
      <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.18em] text-[#187761]"><MapPin size={14}/>{[p.destination, p.region].filter(Boolean).join(", ") || "Give Holidays"}</p>
      <h1 className="pr-6 font-serif text-4xl font-semibold tracking-tight text-[#064c3d] sm:text-5xl lg:text-6xl">{p.title}</h1>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
        {p.occupancy && <span className="flex items-center gap-2"><Users size={16}/>{p.occupancy}</span>}
        {p.stayLength && <span className="flex items-center gap-2"><CalendarDays size={16}/>{p.stayLength}</span>}
        {p.roomType && <span className="flex items-center gap-2"><BedDouble size={16}/>{p.roomType}</span>}
      </div>
      <div className="relative mt-6 overflow-hidden rounded-2xl bg-[#e4eee7]">
        {photos.length ? <img src={photos[0]} alt={p.title} className="aspect-[16/8] max-h-[520px] w-full object-cover"/> : <div className="flex aspect-[16/7] min-h-44 flex-col items-center justify-center gap-3 bg-[radial-gradient(ellipse_at_top_right,#cbdfcf,transparent_65%)] px-6 text-center"><Plane size={44} strokeWidth={1}/><p className="font-serif text-2xl">A change of scenery</p><p className="text-sm">Destination photography coming soon</p></div>}
        {photos.length > 1 && <a href={`#${galleryId}`} className="absolute bottom-4 right-4 flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold shadow-sm"><Images size={16}/>View photos ({photos.length})<ArrowDown size={14}/></a>}
      </div>
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,.85fr)]">
        <div className="space-y-10">
          {p.description && <FactSection title="Your getaway"><p className="whitespace-pre-line text-base leading-7">{p.description}</p></FactSection>}
          {(p.included || p.notIncluded || p.blackoutDates) && <section className="space-y-6 rounded-2xl border border-[#dce5de] bg-white p-5 sm:p-7">
            {p.included && <FactSection title="What’s included"><div className="flex items-start gap-3"><Check className="mt-1 shrink-0 text-[#187761]" size={19}/><p className="whitespace-pre-line leading-7">{p.included}</p></div></FactSection>}
            {p.notIncluded && <div><h3 className="font-semibold">Not included</h3><p className="mt-2 whitespace-pre-line text-sm leading-6">{p.notIncluded}</p></div>}
            {p.blackoutDates && <div className="rounded-xl bg-[#e5f0e9] p-5"><h3 className="text-xs font-bold uppercase tracking-wider">Blackout dates — know before you bid</h3><p className="mt-3 whitespace-pre-line text-sm leading-6">{p.blackoutDates}</p></div>}
          </section>}
          {p.namedHotels && <FactSection title="Where you’ll stay"><p className="whitespace-pre-line leading-7">{p.namedHotels}</p></FactSection>}
          {photos.length > 1 && <section id={galleryId} className="scroll-mt-6 space-y-4"><h2 className="font-serif text-3xl font-semibold text-[#064c3d]">Take a closer look</h2><div className="grid grid-cols-2 gap-3">{photos.slice(1).map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`Open ${p.title} photo ${index + 2}`}><img src={url} alt={`${p.title}, additional view ${index + 2}`} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover"/></a>)}</div></section>}
          {p.roomType && <FactSection title="Your room"><p className="leading-7">{p.roomType}</p></FactSection>}
          {!!terms.length && <FactSection title="Plan with confidence"><dl className="divide-y divide-[#dce5de] rounded-2xl border border-[#dce5de] bg-white px-5">{terms.map(([label, value]) => <div key={label} className="py-4"><dt className="font-semibold">{label}</dt><dd className="mt-2 whitespace-pre-line text-sm leading-6">{value}</dd></div>)}</dl></FactSection>}
        </div>
        <aside aria-label="Package options" className="row-start-1 rounded-2xl border border-[#dce5de] bg-white p-5 shadow-sm lg:sticky lg:top-6 lg:col-start-2 lg:row-start-auto sm:p-6">{actionPanel}</aside>
      </div>
    </div>
  </div>;
}
