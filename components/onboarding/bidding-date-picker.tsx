'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { DateRange } from 'react-day-picker';
import { CalendarDays, Check, Clock3 } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { biddingRangeError, combineLocalDateTime, localDateFromDateTime, localTimeFromDateTime } from '@/lib/onboarding-dates';

type Props = {
  opening: string;
  closing: string;
  timezoneLabel: string;
  onSave: (opening: string, closing: string) => void;
};

export function BiddingDatePicker({ opening, closing, timezoneLabel, onSave }: Props) {
  const [range, setRange] = useState<DateRange | undefined>(() => ({ from: localDateFromDateTime(opening), to: localDateFromDateTime(closing) }));
  const [openingTime, setOpeningTime] = useState(() => localTimeFromDateTime(opening, '09:00'));
  const [closingTime, setClosingTime] = useState(() => localTimeFromDateTime(closing, '20:00'));
  const [months, setMonths] = useState(2);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const sync = () => setMonths(media.matches ? 1 : 2);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    setRange({ from: localDateFromDateTime(opening), to: localDateFromDateTime(closing) });
    setOpeningTime(localTimeFromDateTime(opening, '09:00'));
    setClosingTime(localTimeFromDateTime(closing, '20:00'));
  }, [opening, closing]);

  const pendingOpening = range?.from ? combineLocalDateTime(range.from, openingTime) : '';
  const pendingClosing = range?.to ? combineLocalDateTime(range.to, closingTime) : '';
  const error = useMemo(() => biddingRangeError(pendingOpening, pendingClosing), [pendingOpening, pendingClosing]);
  const dirty = pendingOpening !== opening || pendingClosing !== closing;
  const save = () => {
    if (error) return;
    onSave(pendingOpening, pendingClosing);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1600);
  };

  return <section aria-labelledby="bidding-dates-title" className="overflow-hidden rounded-2xl border border-[#dce8e1] bg-white shadow-[0_12px_35px_rgba(23,91,71,0.08)]">
    <div className="border-b border-[#e4ece7] bg-[#fbfdfc] p-4 sm:p-5">
      <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e8f3ed] text-[#175b47]"><CalendarDays size={19}/></span><div><h2 id="bidding-dates-title" className="font-semibold text-[#173d31]">Select your bidding dates</h2><p className="mt-1 text-sm leading-5 text-muted-foreground">Choose the full bidding window, then confirm the opening and closing times.</p></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <DateSummary label="Bidding opens" date={range?.from}/>
        <DateSummary label="Bidding closes" date={range?.to}/>
      </div>
    </div>

    <div className="p-3 sm:p-5">
      <div className="overflow-x-auto pb-1">
        <Calendar
          mode="range"
          selected={range}
          onSelect={(next) => { setSaved(false); setRange(next); }}
          numberOfMonths={months}
          defaultMonth={range?.from || new Date()}
          showOutsideDays={false}
          className="mx-auto w-fit bg-white p-0 [--cell-size:2.4rem] sm:[--cell-size:2.6rem]"
          classNames={{
            months: 'relative flex flex-col gap-7 md:flex-row md:gap-10',
            month: 'flex w-full min-w-[18rem] flex-col gap-4',
            month_caption: 'flex h-10 w-full items-center justify-center px-10 text-[#173d31]',
            caption_label: 'text-sm font-semibold',
            button_previous: 'absolute left-0 top-0 z-10 size-10 rounded-full p-0 text-[#175b47] hover:bg-[#edf5f0]',
            button_next: 'absolute right-0 top-0 z-10 size-10 rounded-full p-0 text-[#175b47] hover:bg-[#edf5f0]',
            weekday: 'flex-1 text-center text-[.7rem] font-semibold uppercase text-[#82938a]',
            range_start: 'rounded-l-full bg-[#e5f3eb]',
            range_middle: 'rounded-none bg-[#e5f3eb]',
            range_end: 'rounded-r-full bg-[#e5f3eb]',
            today: 'rounded-full font-semibold text-[#175b47]',
          }}
          style={{ '--primary': '#18875d', '--primary-foreground': '#ffffff', '--accent': '#e5f3eb', '--accent-foreground': '#175b47' } as CSSProperties}
        />
      </div>

      <div className="mt-5 grid gap-3 border-t border-[#e4ece7] pt-5 sm:grid-cols-2">
        <TimeField label="Opening time" value={openingTime} onChange={(value) => { setSaved(false); setOpeningTime(value); }}/>
        <TimeField label="Closing time" value={closingTime} onChange={(value) => { setSaved(false); setClosingTime(value); }}/>
      </div>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className={`text-xs ${error && (range?.from || range?.to) ? 'font-medium text-red-700' : 'text-muted-foreground'}`}>{error && (range?.from || range?.to) ? error : `Times shown in ${timezoneLabel}.`}</p>
        <Button type="button" className="min-h-11 rounded-full bg-[#18875d] px-7 hover:bg-[#126f4c]" disabled={!!error || !dirty} onClick={save}>{saved ? <Check size={16}/> : <CalendarDays size={16}/>} {saved ? 'Dates saved' : 'Save dates'}</Button>
      </div>
    </div>
  </section>;
}

function DateSummary({ label, date }: { label: string; date?: Date }) {
  return <div className="rounded-xl border border-[#dfe8e3] bg-white px-4 py-3"><p className="text-[10px] font-semibold uppercase tracking-[.13em] text-[#6f8278]">{label}</p><p className={`mt-1 text-sm font-semibold ${date ? 'text-[#173d31]' : 'text-muted-foreground'}`}>{date ? new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(date) : 'Choose a date'}</p></div>;
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="block text-xs font-semibold uppercase tracking-[.11em] text-[#60766b]">{label}<span className="mt-2 flex h-12 items-center gap-2 rounded-xl border border-[#dfe8e3] bg-white px-3 focus-within:border-[#18875d] focus-within:ring-2 focus-within:ring-[#18875d]/15"><Clock3 size={16} className="text-[#18875d]"/><Input aria-label={label} type="time" value={value} onChange={(event) => onChange(event.target.value)} className="h-10 border-0 px-0 text-sm shadow-none focus-visible:ring-0"/></span></label>;
}
