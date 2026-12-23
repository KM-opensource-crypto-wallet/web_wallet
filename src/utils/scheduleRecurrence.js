// Verbatim copy of mobile_app/src/utils/scheduleRecurrence.js - keep the two
// identical. Pure dayjs logic with no platform difference, so its proper home
// is the shared submodule (helper/scheduleRecurrence.js); it lives here only
// because dok-wallet-blockchain-networks imports the bare `utils/scheduleRecurrence`.

import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

dayjs.extend(customParseFormat);

export const SCHEDULED_DATE_FORMAT = 'YYYY-MM-DD HH:mm';

export const REPEAT_TYPE = {
  NONE: 'none',
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  YEARLY: 'yearly',
  CUSTOM: 'custom',
};

export const CUSTOM_UNIT = {
  DAY: 'day',
  WEEK: 'week',
  MONTH: 'month',
};

export const WEEKDAYS = [
  {value: 0, short: 'S', label: 'Sunday'},
  {value: 1, short: 'M', label: 'Monday'},
  {value: 2, short: 'T', label: 'Tuesday'},
  {value: 3, short: 'W', label: 'Wednesday'},
  {value: 4, short: 'T', label: 'Thursday'},
  {value: 5, short: 'F', label: 'Friday'},
  {value: 6, short: 'S', label: 'Saturday'},
];

// Length of a repeating series (product decision): a repeating payment ends
// after this many occurrences. The OS caps on pending notifications (iOS 64,
// Android 50) are enforced separately by utils/scheduledPaymentTriggerPlan.
export const MAX_OCCURRENCES = 30;

const REPEAT_UNIT_BY_TYPE = {
  [REPEAT_TYPE.DAILY]: 'day',
  [REPEAT_TYPE.WEEKLY]: 'week',
  [REPEAT_TYPE.MONTHLY]: 'month',
  [REPEAT_TYPE.YEARLY]: 'year',
};

const isOneTime = payment =>
  !payment?.recurrence || payment.recurrence.type === REPEAT_TYPE.NONE;

const getRepeatUnit = recurrence => {
  if (recurrence?.type === REPEAT_TYPE.CUSTOM) {
    return recurrence?.unit || CUSTOM_UNIT.DAY;
  }
  return REPEAT_UNIT_BY_TYPE[recurrence?.type];
};

// Returns every occurrence timestamp (ms) for a recurrence rule, starting
// at scheduledAt and running up to MAX_OCCURRENCES. There's no user-facing
// end condition — the user stops a series early by deleting it.
export const computeOccurrences = ({scheduledAt, recurrence}) => {
  const start = Number(scheduledAt);
  if (!start || !Number.isFinite(start)) {
    return [];
  }
  if (!recurrence || recurrence.type === REPEAT_TYPE.NONE) {
    return [start];
  }

  const interval = Math.max(1, parseInt(recurrence.interval, 10) || 1);
  const unit = getRepeatUnit(recurrence);

  const weeklyDays =
    recurrence.type === REPEAT_TYPE.WEEKLY &&
    Array.isArray(recurrence.weeklyDays) &&
    recurrence.weeklyDays.length
      ? [...new Set(recurrence.weeklyDays)].sort((a, b) => a - b)
      : null;

  const occurrences = [];

  if (weeklyDays) {
    const anchorWeekStart = dayjs(start).startOf('week');
    const startTime = dayjs(start);
    let cursor = startTime.startOf('day');
    // Secondary bound so the day-by-day walk can't spin forever.
    const walkLimit = cursor.add(2, 'year');
    while (occurrences.length < MAX_OCCURRENCES && cursor.isBefore(walkLimit)) {
      const weeksSinceAnchor = cursor
        .startOf('week')
        .diff(anchorWeekStart, 'week');
      if (
        weeksSinceAnchor >= 0 &&
        weeksSinceAnchor % interval === 0 &&
        weeklyDays.includes(cursor.day())
      ) {
        const candidate = cursor.isSame(startTime, 'day')
          ? start
          : cursor
              .hour(startTime.hour())
              .minute(startTime.minute())
              .second(0)
              .millisecond(0)
              .valueOf();
        if (candidate >= start) {
          occurrences.push(candidate);
        }
      }
      cursor = cursor.add(1, 'day');
    }
    return occurrences;
  }

  // Each occurrence is computed from the original `start`, not by chaining
  // off the previous one - dayjs clamps end-of-month overflow (Jan 31 + 1
  // month -> Feb 28), and chaining off that clamped result would permanently
  // drift the series off the original day-of-month (Feb 28 + 1 month -> Mar
  // 28, forever).
  let index = 0;
  while (occurrences.length < MAX_OCCURRENCES) {
    occurrences.push(
      dayjs(start)
        .add(interval * index, unit)
        .valueOf(),
    );
    index += 1;
  }
  return occurrences;
};

export const buildRecurrence = values => {
  if (values.repeatType === REPEAT_TYPE.NONE) {
    return {type: REPEAT_TYPE.NONE};
  }
  const recurrence = {
    type: values.repeatType,
    interval:
      values.repeatType === REPEAT_TYPE.CUSTOM
        ? Math.max(1, parseInt(values.repeatInterval, 10) || 1)
        : 1,
  };
  if (values.repeatType === REPEAT_TYPE.CUSTOM) {
    recurrence.unit = values.repeatUnit;
  }
  if (values.repeatType === REPEAT_TYPE.WEEKLY) {
    recurrence.weeklyDays = values.weeklyDays.length
      ? values.weeklyDays
      : [dayjs(values.scheduledDate, SCHEDULED_DATE_FORMAT, true).day()];
  }
  return recurrence;
};

export const describeRecurrence = recurrence => {
  if (!recurrence || recurrence.type === REPEAT_TYPE.NONE) {
    return null;
  }
  const interval = Math.max(1, parseInt(recurrence.interval, 10) || 1);
  let base;
  switch (recurrence.type) {
    case REPEAT_TYPE.DAILY:
      base =
        interval === 1 ? 'Repeats daily' : `Repeats every ${interval} days`;
      break;
    case REPEAT_TYPE.WEEKLY: {
      const days =
        Array.isArray(recurrence.weeklyDays) && recurrence.weeklyDays.length
          ? recurrence.weeklyDays
              .slice()
              .sort((a, b) => a - b)
              .map(d => WEEKDAYS[d]?.label?.slice(0, 3))
              .join(', ')
          : null;
      const weeklyBase =
        interval === 1 ? 'Repeats weekly' : `Repeats every ${interval} weeks`;
      base = days ? `${weeklyBase} on ${days}` : weeklyBase;
      break;
    }
    case REPEAT_TYPE.MONTHLY:
      base =
        interval === 1 ? 'Repeats monthly' : `Repeats every ${interval} months`;
      break;
    case REPEAT_TYPE.YEARLY:
      base =
        interval === 1 ? 'Repeats yearly' : `Repeats every ${interval} years`;
      break;
    case REPEAT_TYPE.CUSTOM: {
      const unit = recurrence.unit || CUSTOM_UNIT.DAY;
      base = `Repeats every ${interval} ${unit}${interval === 1 ? '' : 's'}`;
      break;
    }
    default:
      base = 'Repeats';
  }
  return base;
};

// The last occurrence of a repeating payment that was paid with "Send now"
// or from its reminder (0 when none): it and every earlier one are neither
// shown nor reminded again.
export const getPaidThrough = payment => {
  const paidThrough = Number(payment?.paidThrough);
  return Number.isFinite(paidThrough) && paidThrough > 0 ? paidThrough : 0;
};

// An occurrence keeps its local time, so after a move to a time zone with
// other summer-time dates it can be an hour or so away from the time it had
// when it was paid, or when its reminder was armed. Occurrences are at least a
// day apart.
const CLOCK_CHANGE_MARGIN_MS = 2 * 60 * 60 * 1000;

// Whether the occurrence at `timestamp` is paid (getPaidThrough). The start of
// a series never moves, so one that starts after the paid occurrence was
// edited since, and nothing in it is paid yet.
export const isPaidOccurrence = (payment, timestamp) => {
  const paidThrough = getPaidThrough(payment);
  return (
    paidThrough >= Number(payment?.scheduledAt) &&
    timestamp <= paidThrough + CLOCK_CHANGE_MARGIN_MS
  );
};

// The next occurrence of a payment at or after `now`, as
// {timestamp, index, total} — index/total let the UI say "3 of 24". A
// payment stores only its original start; the series is recomputed from
// `recurrence` (same as the reminder scheduler) so a repeating payment
// whose first occurrences have fired still resolves to its next one.
// Occurrences already paid (isPaidOccurrence) are skipped.
// Returns null when nothing is left: a one-time payment whose time has
// passed, or a repeating series that has run through MAX_OCCURRENCES.
export const getNextOccurrence = (payment, now = Date.now()) => {
  if (!payment) {
    return null;
  }
  const occurrences = computeOccurrences({
    scheduledAt: payment.scheduledAt,
    recurrence: payment.recurrence,
  });
  const index = occurrences.findIndex(
    timestamp => timestamp >= now && !isPaidOccurrence(payment, timestamp),
  );
  if (index === -1) {
    return null;
  }
  return {timestamp: occurrences[index], index, total: occurrences.length};
};

// A scheduled payment with no upcoming occurrence has no live reminder and
// nothing left to show. NB this is true from the millisecond a one-time
// reminder fires, so it answers "is another reminder coming?" and NOT "is this
// safe to delete?" - see isScheduledPaymentStale for the latter.
export const isScheduledPaymentExpired = (payment, now = Date.now()) =>
  getNextOccurrence(payment, now) === null;

export const getLastOccurrence = payment => {
  if (!payment) {
    return null;
  }
  const occurrences = computeOccurrences({
    scheduledAt: payment.scheduledAt,
    recurrence: payment.recurrence,
  });
  return occurrences.length ? occurrences[occurrences.length - 1] : null;
};

// The occurrence a payment's card shows and "Send now" pays: the next one;
// when none is left, the last one if it was not paid (a one-time payment
// past its time, or the end of a series). Earlier occurrences of a running
// series count as settled. null when nothing is left to pay.
export const getOccurrenceToPay = (payment, now = Date.now()) => {
  const next = getNextOccurrence(payment, now);
  if (next) {
    return next.timestamp;
  }
  const last = getLastOccurrence(payment);
  return last && !isPaidOccurrence(payment, last) ? last : null;
};

// The occurrence a reminder tap pays: the latest one that has fired and is
// not paid yet (the one the reminder was for), otherwise the one the card
// shows.
export const getRemindedOccurrence = (payment, now = Date.now()) => {
  if (!payment) {
    return null;
  }
  const fired = computeOccurrences({
    scheduledAt: payment.scheduledAt,
    recurrence: payment.recurrence,
  }).filter(
    timestamp => timestamp <= now && !isPaidOccurrence(payment, timestamp),
  );
  return fired.length
    ? fired[fired.length - 1]
    : getOccurrenceToPay(payment, now);
};

// The occurrence a transfer opened for a payment pays. "Send now" passes the
// one its card showed (`shownAt`), which stays the one paid even when its
// time passes before Transfer opens; without it, the one the card shows now.
// A reminder tap pays the occurrence its reminder names (`shownAt`), or null
// when that one is paid or no longer in the schedule. A weekly reminder names
// its `weekday` ('0'-'6'): the latest occurrence on that day, or null when it
// is paid. A reminder that names nothing pays the latest one due
// (getRemindedOccurrence).
export const getOccurrenceToOpen = (
  payment,
  {sendNow, shownAt, weekday} = {},
  now = Date.now(),
) => {
  const shown = Number(shownAt);
  const named = Number.isFinite(shown) && shown > 0;
  if (sendNow) {
    return named ? shown : getOccurrenceToPay(payment, now);
  }
  if (!named && weekday) {
    const latest = computeOccurrences({
      scheduledAt: payment?.scheduledAt,
      recurrence: payment?.recurrence,
    })
      .filter(
        timestamp =>
          timestamp <= now && String(dayjs(timestamp).day()) === weekday,
      )
      .pop();
    return latest && !isPaidOccurrence(payment, latest) ? latest : null;
  }
  if (!named) {
    return getRemindedOccurrence(payment, now);
  }
  const occurrences = computeOccurrences({
    scheduledAt: payment?.scheduledAt,
    recurrence: payment?.recurrence,
  });
  // A one-time payment never moves with the time zone: only its exact time
  // counts.
  const margin = isOneTime(payment) ? 0 : CLOCK_CHANGE_MARGIN_MS;
  const match = occurrences.find(
    timestamp => Math.abs(timestamp - shown) <= margin,
  );
  return match && !isPaidOccurrence(payment, match) ? match : null;
};

// How a payment changes once a send for `occurrenceAt` has a transaction
// hash: {remove: true} for a one-time payment or a series with nothing left,
// {paidThrough} for a series that goes on, null when there is nothing to
// change (no payment, or a series without a paid occurrence).
export const getPaidScheduleChange = (payment, occurrenceAt) => {
  if (!payment) {
    return null;
  }
  if (isOneTime(payment)) {
    return {remove: true};
  }
  const paidAt = Number(occurrenceAt);
  if (!Number.isFinite(paidAt) || paidAt <= 0) {
    return null;
  }
  const paidThrough = Math.max(getPaidThrough(payment), paidAt);
  const left = computeOccurrences({
    scheduledAt: payment.scheduledAt,
    recurrence: payment.recurrence,
  }).some(timestamp => !isPaidOccurrence({...payment, paidThrough}, timestamp));
  return left ? {paidThrough} : {remove: true};
};

// How long a fired payment is kept around before automatic cleanup may take
// it. This is a bound on unbounded growth, not a window the user is racing:
// the payment's real end of life is the user acting on it (its send gets a
// transaction hash, see completeScheduledPayment, or the user deletes it).
// A month is far longer than any notification usefully sits in the tray.
export const SCHEDULED_PAYMENT_STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

// Safe to delete without the user having acted. Deleting on `expired` alone is
// what removed a payment in the moments between its reminder firing and the
// user tapping it, leaving the tap with nothing to prefill.
export const isScheduledPaymentStale = (payment, now = Date.now()) => {
  if (!isScheduledPaymentExpired(payment, now)) {
    return false;
  }
  const lastOccurrence = getLastOccurrence(payment);
  // No computable occurrence at all (missing or malformed scheduledAt): there
  // is nothing to wait for, so it can go.
  if (!lastOccurrence) {
    return true;
  }
  return now - lastOccurrence > SCHEDULED_PAYMENT_STALE_AFTER_MS;
};
