/**
 * Project: Bloomorrow
 * File: server/public/shared/time-zone.js
 * Purpose: Shared time-zone helpers for the browser and Node.js server.
 *
 * Database timestamps are UTC ISO strings. User-facing times and sleep-night
 * boundaries are calculated in each user's IANA time zone; a new day starts at
 * the user's wake-up time.
 */

// ---------- Calendar conversion primitives ----------
const DAY = 86400e3;
const fmtCache = new Map();

function formatter(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
  }
  return fmtCache.get(tz);
}

/** Local calendar parts of a Date in a time zone. */
export function localParts(date, tz) {
  const p = {};
  for (const { type, value } of formatter(tz).formatToParts(date)) p[type] = value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
}

// ---------- Clock strings and local minute calculations ----------
/** "23:00" -> 1380 */
export const hhmmToMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
/** 1380 -> "23:00" */
export const minToHHMM = (m) => {
  m = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Minutes counted from 12:00 noon, so a night never wraps: 23:30 -> 690, 00:30 -> 750. */
export const minsFromNoon = (minOfDay) => ((minOfDay - 720) % 1440 + 1440) % 1440;

export const localMinOfDay = (date, tz) => { const p = localParts(date, tz); return p.h * 60 + p.mi + p.s / 60; };
export const localMinFromNoon = (date, tz) => minsFromNoon(localMinOfDay(date, tz));
export const localHHMM = (date, tz) => minToHHMM(Math.floor(localMinOfDay(date, tz)));

// ---------- Night-date and wall-clock conversions ----------
/** Before the wake-up time counts as the previous night. Returns "YYYY-MM-DD". */
export function nightOf(date, tz, wakeTime = '12:00') {
  const p = localParts(date, tz);
  const base = Date.UTC(p.y, p.mo - 1, p.d) - (p.h * 60 + p.mi < hhmmToMin(wakeTime) ? DAY : 0);
  return new Date(base).toISOString().slice(0, 10);
}

export function addDays(dateStr, n) {
  return new Date(Date.parse(dateStr + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
}

/** The UTC Date at which the wall clock in `tz` shows `dateStr` `hhmm`. */
export function zonedTime(dateStr, hhmm, tz) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const m = hhmmToMin(hhmm);
  const wall = Date.UTC(y, mo - 1, d, Math.floor(m / 60), m % 60);
  let guess = wall;
  for (let i = 0; i < 2; i++) {               // two passes handle DST edges
    const p = localParts(new Date(guess), tz);
    const shown = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
    guess += wall - shown;
  }
  return new Date(guess);
}

/** A night's clock time: times at/after noon fall on night_date, before noon on the next day. */
export function nightTime(nightDate, hhmm, tz) {
  const day = hhmmToMin(hhmm) >= 720 ? nightDate : addDays(nightDate, 1);
  return zonedTime(day, hhmm, tz);
}

/** A night ends at the wake-up time of the next day. Its bedtime is the last one before that. */
export const wakeAt = (nightDate, user) => zonedTime(addDays(nightDate, 1), user.wake_time, user.timezone);
export const bedtimeAt = (nightDate, user) =>
  zonedTime(hhmmToMin(user.bedtime) < hhmmToMin(user.wake_time) ? addDays(nightDate, 1) : nightDate, user.bedtime, user.timezone);

/** Next moment after `from` when the local clock shows hhmm. */
export function nextOccurrence(from, hhmm, tz) {
  const p = localParts(from, tz);
  const today = `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  let t = zonedTime(today, hhmm, tz);
  if (t <= from) t = zonedTime(addDays(today, 1), hhmm, tz);
  return t;
}
