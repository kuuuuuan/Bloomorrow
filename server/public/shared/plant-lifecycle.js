/**
 * Project: Bloomorrow
 * File: server/public/shared/plant-lifecycle.js
 * Purpose: One night in a plant's life: growing -> crying -> withered, or growing -> complete.
 *
 * Pure functions used by both the SQLite server and the browser's mock data,
 * so the two data sources always follow the same rules.
 */
import { nightOf, addDays, bedtimeAt, wakeAt } from './time-zone.js';

export const CRY_SECONDS = 180;           // 3-minute rescue countdown

export const EARLY_BED_MINUTES = 120;      // the seed can be planted from 2 hours before bedtime
export const LAST_MINUTE = 30;             // the last countdown starts 30 minutes after bedtime
export const TOO_LATE_MINUTES = 31;        // from here on Grandma refuses

/** The night the app is in now. Last night goes on until its plant is finished (phone picked up). */
export function currentNight(now, user, plantOf) {
  const night = nightOf(now, user.timezone, user.wake_time);
  const before = addDays(night, -1);
  return ['growing', 'crying'].includes(plantOf(before)?.status) ? before : night;
}

/** Minutes since bedtime. Below 0 = bedtime is still to come. */
export const minutesPastBedtime = (now, user) =>
  (now - bedtimeAt(nightOf(now, user.timezone, user.wake_time), user)) / 60e3;

/** 'day' (too early) -> 'early' (2 hours before bedtime) -> 'open' -> 'closed' (too late). */
export function plantingTime(now, user, grandmaDay = false) {
  const late = minutesPastBedtime(now, user);
  if (late < -EARLY_BED_MINUTES) return 'day';
  if (late < 0) return 'early';
  return grandmaDay || late < TOO_LATE_MINUTES ? 'open' : 'closed';
}

/** Plant status after the phone is put in (docked = true) or picked up. */
export function statusAfterDock(status, docked) {
  if (docked && status === 'crying') return 'growing';
  if (!docked && status === 'growing') return 'crying';
  return status;
}

/** Columns to change because time has passed, or null when nothing happens yet. */
export function changesAfterTime(plant, user, now) {
  const wake = wakeAt(plant.night_date, user);
  const criedOut = Date.parse(user.undocked_at) + CRY_SECONDS * 1000;
  if (plant.status === 'crying' && now >= criedOut && criedOut < wake) {
    const pct = Math.round(growthProgress(plant, wake, now, user.undocked_at) * 1000) / 10;
    return { status: 'withered', growth_pct: pct, completed_at: null };
  }
  // Up = past the wake-up time and the phone is picked up. A phone left in the dock is settled at the next bedtime.
  const pickedUp = plant.status === 'crying' && now >= wake;
  const leftInDock = plant.status === 'growing' && now >= bedtimeAt(addDays(plant.night_date, 1), user);
  if (pickedUp || leftInDock) {
    return { status: 'complete', growth_pct: 100, completed_at: now.toISOString() };
  }
  return null;
}

/**
 * Growth progress t (0..1) of a plant at a moment: (at - planted) / (wake - planted).
 * Crying/withered plants freeze at the pick-up moment; completed ones are 1.
 */
export function growthProgress(plant, wakeAtDate, at, undockedAt) {
  if (!plant) return 0;
  if (plant.status === 'complete') return 1;
  if (plant.status === 'withered' && plant.growth_pct != null) return plant.growth_pct / 100;
  let end = at;
  if ((plant.status === 'crying' || plant.status === 'withered') && undockedAt) end = new Date(undockedAt);
  const start = Date.parse(plant.planted_at), stop = wakeAtDate.getTime();
  if (stop <= start) return 1;
  return Math.max(0, Math.min(1, (end.getTime() - start) / (stop - start)));
}
