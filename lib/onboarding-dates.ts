export function localDateFromDateTime(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function localTimeFromDateTime(value: string, fallback: string) {
  const match = /T(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[1]}:${match[2]}` : fallback;
}

export function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function combineLocalDateTime(date: Date, time: string) {
  return `${localDateKey(date)}T${/^\d{2}:\d{2}$/.test(time) ? time : '00:00'}`;
}

export function biddingRangeError(opening: string, closing: string) {
  if (!opening || !closing) return 'Choose both an opening and closing date.';
  if (new Date(closing).getTime() <= new Date(opening).getTime()) return 'Closing must be after opening.';
  return '';
}
