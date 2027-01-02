/**
 * Project: Bloomorrow
 * File: server/public/js/screens/choose-screen.js
 * Purpose: Pure scene selector: derive the screen state from the latest server snapshot and time.
 *
 * This module does not render or mutate database state. It returns the scene
 * payload consumed by night-page.js and wake-up-page.js, including progress and the crying countdown.
 */
import { addDays, wakeAt } from '../../shared/time-zone.js';
import { growthProgress, minutesPastBedtime, plantingTime, LAST_MINUTE, TOO_LATE_MINUTES } from '../../shared/plant-lifecycle.js';
import { napEnd, napRunning } from '../../shared/nap-rules.js';
import { WAITING } from '../../shared/morning-answers.js';

export const SPROUT = 0.2;                 // without a watch the plant stays a sprout until the morning answers
const SHOW_MORNING_MS = 4 * 3600e3;       // last night's flower waits this long for "add to garden"

export function chooseScreen(state, now, isClosed = () => false) {
  // Wait for the initial socket snapshot before evaluating user or plant state.
  if (!state?.user) return { name: 'loading' };
  const { user, plant } = state;

  if (plant) {
    const wake = wakeAt(plant.night_date, user);
    const grown = growthProgress(plant, wake, now, user.undocked_at);
    const noWatch = state.setup.health !== 'on';
    const t = noWatch ? Math.min(grown, SPROUT) : grown;
    if (plant.status === 'complete' && plant.sleep_source === WAITING) return { name: 'ask', t: SPROUT, plant };
    if (plant.status === 'complete') return { name: 'complete', t: 1, plant };
    if (plant.status === 'withered') return { name: 'withered', t, plant };
    if (plant.status === 'crying') {
      const left = Math.max(0, state.cryingSeconds - (now - new Date(user.undocked_at)) / 1000);
      return { name: 'crying', t, plant, cryLeft: left };
    }
    return { name: 'growing', t, plant, wake, noWatch, ready: now >= wake };   // ready: waiting for the phone to be picked up
  }

  if (napRunning(state.nap, now)) {
    const left = Math.max(0, Math.ceil((napEnd(state.nap) - now) / 1000));
    return { name: 'nap', left, over: left === 0 };
  }
  
  // Up: the new day has started, and last night's flower is shown until it is added to the garden.
  const last = state.garden.find((p) => p.night_date === addDays(state.night, -1) && p.status === 'complete');
  if (last?.sleep_source === WAITING && plantingTime(now, user) === 'day') return { name: 'ask', t: SPROUT, plant: last };
  const age = last ? now - new Date(last.completed_at) : -1;
  if (last?.sleep_source !== WAITING && age >= 0 && age < SHOW_MORNING_MS && !isClosed(last)) return { name: 'complete', t: 1, plant: last };

  const grandmaDay = state.look.grandmaDays.includes(state.night);
  const late = minutesPastBedtime(now, user);
  if (late >= 0 && !grandmaDay) {
    if (late >= TOO_LATE_MINUTES) return { name: 'too-late', key: `${state.night}:${user.phone_docked}` };
    if (late >= LAST_MINUTE) return { name: 'last-minute', minutesLate: LAST_MINUTE, left: Math.ceil((TOO_LATE_MINUTES - late) * 60) };
    return { name: 'remind', minutesLate: Math.floor(late), late };
  }

  return { name: 'idle' };
}

/** Grandma's reminder stage by minutes past bedtime. */
export const remindStage = (minutesLate) => (minutesLate < 5 ? 'gentle' : minutesLate < 15 ? 'nudge' : minutesLate < 25 ? 'worried' : 'angry');
