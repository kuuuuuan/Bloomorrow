/**
 * Project: Bloomorrow
 * File: server/public/js/screens/short-animations.js
 * Purpose: Animations that exist only in the browser: planting a seed (3 s), the
 * fast-forward growth (6 s), and playing back a night fetched by console command.
 */
import { chooseScreen, SPROUT } from './choose-screen.js';
import { isClosed } from './page-navigation.js';
import { hhmmToMin, localMinFromNoon, minsFromNoon, minToHHMM } from '../../shared/time-zone.js';

export const PLANTING_MS = 3000;
export const REPLAY_MS = 6000;

let planting = null;             // { start, plantId }
let replay = null;               // { start, plantId }
let fetched = null;              // { start, night } while a fetched night is on screen
let lastPlantId;                 // undefined until the first state arrives
let replayedPlantId = null;
let askedPlantId = null;         // this plant was a sprout on screen: it grows on from there

/** Start the planting animation only for a newly planted seed, not on every update. True when it starts. */
export function watchForNewSeed(state, now) {
  const id = state.plant?.id ?? null;
  const fresh = state.plant && now - new Date(state.plant.planted_at) < 20e3;
  const isNew = id && id !== lastPlantId && state.plant.status === 'growing' && (lastPlantId !== undefined || fresh);
  if (isNew) planting = { start: performance.now(), plantId: id };
  if (!id) planting = null;
  lastPlantId = id;
  return !!isNew;
}

export function playNight(night) { fetched = { start: performance.now(), night }; }
export function stopPlaying() { fetched = null; }
export function replayGrowth(plantId) {
  if (fetched) fetched.start = performance.now() - PLANTING_MS;
  else replay = { start: performance.now(), plantId };
}

/** The screen to draw right now: live state plus any animation on top of it. */
export function currentScreen(state, now) {
  if (fetched && state) return fetchedScreen(state);
  const screen = chooseScreen(state, now, isClosed);
  const t = performance.now();
  if (screen.name === 'ask') askedPlantId = screen.plant.id;
  if (planting && screen.name === 'growing' && t - planting.start < PLANTING_MS) {
    return { ...screen, name: 'planting', k: (t - planting.start) / PLANTING_MS };
  }
  if (screen.name === 'complete') {
    if (replayedPlantId !== screen.plant.id) { replayedPlantId = screen.plant.id; replayGrowth(screen.plant.id); }
    if (replay?.plantId === screen.plant.id) {
      const k = (t - replay.start) / REPLAY_MS;
      if (k < 1) return { ...screen, name: 'replay', t: askedPlantId === screen.plant.id ? SPROUT + (1 - SPROUT) * k : k };
      replay = null;
    }
  }
  return screen;
}

/** Seed -> fast growth -> wake-up (or the moment it wilted) for a fetched night. */
function fetchedScreen({ user }) {
  const { night, start } = fetched;
  const plant = { id: `fetched-${night.night_date}-${start}`, traits: night.traits, status: night.status };
  const elapsed = performance.now() - start;
  const end = night.status === 'withered' ? night.growth_pct / 100 : 1;
  const k = Math.min(1, Math.max(0, (elapsed - PLANTING_MS) / REPLAY_MS));
  const t = k * end;
  // The clock runs from the real sleep start to the wake-up time of that night.
  const from = localMinFromNoon(new Date(night.session.sleep_start), user.timezone);
  const to = minsFromNoon(hhmmToMin(user.wake_time));
  const base = { plant, t, clock: minToHHMM(720 + from + Math.max(0, to - from) * t), date: night.night_date };
  if (elapsed < PLANTING_MS) return { ...base, name: 'planting', k: elapsed / PLANTING_MS };
  if (k < 1) return { ...base, name: 'replay' };
  return { ...base, name: night.status === 'withered' ? 'withered' : 'complete' };
}
