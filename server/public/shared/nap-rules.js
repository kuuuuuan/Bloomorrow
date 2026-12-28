/**
 * 115-1 CPD Project | Bloomorrow
 * Daytime nap rules, used by the server, the browser and mock mode.
 *
 * A nap grows no plant. A short nap that ends on time puts a dewdrop on
 * tonight's flower; a long or late nap only means no dewdrop.
 */
import { minutesPastBedtime, plantingTime } from './plant-lifecycle.js';

export const NAP = { min: 5, max: 60, step: 5, start: 20 };
export const GOOD_NAP_MINUTES = 30;         // longer naps can leave you groggy: no dewdrop
export const NAP_CLOSES_MINUTES = 8 * 60;   // no naps in the last 8 hours before bedtime (23:00 -> 15:00)
const ON_TIME_MINUTES = 5;                  // get up within 5 minutes after the alarm
const FORGOTTEN_MINUTES = 60;               // a nap nobody ended is dropped after an hour

export const napEnd = (nap) => Date.parse(nap.started_at) + nap.minutes * 60e3;

/** One nap a day, from the wake-up time until 8 hours before bedtime. */
export const canNap = (now, user, nap) =>
  !nap && plantingTime(now, user) === 'day' && minutesPastBedtime(now, user) < -NAP_CLOSES_MINUTES;

export const napRunning = (nap, now) => !!nap && !nap.ended_at && now < napEnd(nap) + FORGOTTEN_MINUTES * 60e3;

/** True when this nap earned a dewdrop. */
export function napDew(nap) {
  if (!nap?.ended_at || nap.minutes > GOOD_NAP_MINUTES) return false;
  const ended = Date.parse(nap.ended_at);
  return ended - Date.parse(nap.started_at) >= NAP.min * 60e3 && ended <= napEnd(nap) + ON_TIME_MINUTES * 60e3;
}

/** Throws a message for the screen when a nap cannot start now. */
export function checkNap(minutes, { now, user, nap }) {
  if (!Number.isInteger(minutes) || minutes < NAP.min || minutes > NAP.max || minutes % NAP.step) throw new Error('A nap is 5 to 60 minutes');
  if (!canNap(now, user, nap)) throw new Error(nap ? 'You already had a nap today' : 'It is not nap time');
}
