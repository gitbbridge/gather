import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { biddingRangeError, combineLocalDateTime, localDateFromDateTime, localDateKey, localTimeFromDateTime } from '../lib/onboarding-dates.ts';

test('onboarding bidding dates preserve local calendar dates and times', () => {
  const date = localDateFromDateTime('2027-01-12T09:30');
  assert.ok(date);
  assert.equal(localDateKey(date), '2027-01-12');
  assert.equal(localTimeFromDateTime('2027-01-12T09:30', '08:00'), '09:30');
  assert.equal(combineLocalDateTime(date, '18:45'), '2027-01-12T18:45');
});

test('onboarding bidding range requires a closing moment after opening', () => {
  assert.match(biddingRangeError('', ''), /both an opening and closing date/i);
  assert.match(biddingRangeError('2027-01-12T09:00', '2027-01-12T08:59'), /after opening/i);
  assert.equal(biddingRangeError('2027-01-12T09:00', '2027-01-12T20:00'), '');
});

test('onboarding uses a responsive two-month branded range picker', () => {
  const onboarding = readFileSync(new URL('../app/onboarding/onboarding-client.tsx', import.meta.url), 'utf8');
  const picker = readFileSync(new URL('../components/onboarding/bidding-date-picker.tsx', import.meta.url), 'utf8');
  assert.match(onboarding, /<BiddingDatePicker/);
  assert.doesNotMatch(onboarding, /type="datetime-local"/);
  assert.match(picker, /numberOfMonths=\{months\}/);
  assert.match(picker, /max-width: 767px/);
  assert.match(picker, /Save dates/);
  assert.match(picker, /mode="range"/);
});
