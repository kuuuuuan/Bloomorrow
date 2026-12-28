/**
 * Project: Bloomorrow
 * File: server/public/shared/sleep-to-plant.js
 * Purpose: Shared, pure sleep-to-plant rules used by the server, browser, and tests.
 *
 * Converts sleep duration, deep/REM percentages, awakenings, bedtime, and
 * bedtime regularity into plant traits and grades.
 */
import { minsFromNoon, minToHHMM } from './time-zone.js';

// ---------- Categorical labels and bedtime color rule ----------
export const FLOWER_COLORS = {
  cherry:    { hex: '#F4A7B9', name: 'Cherry Pink',     range: '21:00-23:00' },
  lavender:  { hex: '#B48FD9', name: 'Lavender Purple', range: '23:00-01:00' },
  moonlight: { hex: '#8DB8E0', name: 'Moonlight Blue',  range: '01:00-03:00' },
  sunrise:   { hex: '#F7D27A', name: 'Sunrise Yellow',  range: 'other times' },
};
export const FLOWER_TYPES = {
  bell:   'Wrapped Bell',
  single: 'Single Petal',
  radial: 'Radial Bloom',
};
/** The six Bloomorrow flowers. Text shown on the Collection page. */
export const SPECIES = {
  daisy:     { name: 'Daisy',         latin: 'Bellis perennis',      season: 'Spring - Autumn', meaning: 'Innocence & New Beginnings', color: 'White & Yellow',  rarity: 'Rare',
               about: 'Daisies are cheerful little flowers known for their white petals and golden centers. They symbolize innocence, hope, and new beginnings.' },
  tulip:     { name: 'Tulip',         latin: 'Tulipa gesneriana',    season: 'Spring',          meaning: 'Love & Care',                color: 'Pink',            rarity: 'Common',
               about: 'Tulips grow from bulbs and open their cup-shaped flowers in spring. They close again at night, just like you.' },
  sunflower: { name: 'Sunflower',     latin: 'Helianthus annuus',    season: 'Summer - Autumn', meaning: 'Loyalty & Joy',              color: 'Golden Yellow',   rarity: 'Common',
               about: 'Young sunflowers turn to follow the sun across the sky. Each big head is made of many tiny flowers.' },
  poppy:     { name: 'Poppy',         latin: 'Papaver rhoeas',       season: 'Spring - Summer', meaning: 'Rest & Remembrance',         color: 'Coral Red',       rarity: 'Rare',
               about: 'Poppies have thin, silky petals that last only a few days. In old stories they stand for sleep and dreams.' },
  lavender:  { name: 'Lavender',      latin: 'Lavandula angustifolia', season: 'Summer',        meaning: 'Calm & Serenity',            color: 'Purple',          rarity: 'Common',
               about: 'Lavender is a fragrant herb with small purple flowers on tall spikes. Many people enjoy its scent at bedtime.' },
  forget:    { name: 'Forget-me-not', latin: 'Myosotis sylvatica',   season: 'Spring - Summer', meaning: 'True Love & Memories',       color: 'Sky Blue',        rarity: 'Uncommon',
               about: 'Forget-me-nots carry clusters of tiny blue flowers with yellow eyes. They are a sign of lasting memories.' },
};

/** Which flower grows: bedtime decides the color group, REM of 25% or more ("radial") the second flower of a group. */
export function speciesOf(traits) {
  const highRem = traits.flowerType === 'radial';
  return {
    cherry: highRem ? 'poppy' : 'tulip',
    lavender: 'lavender',
    moonlight: 'forget',
    sunrise: highRem ? 'daisy' : 'sunflower',
  }[traits.flowerColor];
}

export const SYMMETRY_NAMES = { sym: 'Symmetric', near: 'Near-symmetric', asym: 'Asymmetric' };

/** Rule 08. minOfDay = local minutes since midnight. Ranges include the start, exclude the end. */
export function flowerColorKey(minOfDay) {
  const m = minsFromNoon(minOfDay);              // 21:00=540, 23:00=660, 01:00=780, 03:00=900
  if (m >= 540 && m < 660) return 'cherry';
  if (m >= 660 && m < 780) return 'lavender';
  if (m >= 780 && m < 900) return 'moonlight';
  return 'sunrise';
}

/** Population standard deviation of bedtimes, in minutes (input: local minutes of day). */
export function sdMinutes(minsOfDay) {
  if (!minsOfDay || minsOfDay.length < 2) return 0;
  const xs = minsOfDay.map(minsFromNoon);
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - avg) ** 2, 0) / xs.length);
}

/**
 * @param s            sleep session: { total_sleep_min, deep_pct, rem_pct, awakenings }
 * @param sleepStartMin local minute of day the phone went into the dock (rule 08)
 * @param last7StartMins local minutes of day of the last 7 bedtimes incl. tonight (rule 05)
 */
export function mapSleepToTraits(s, sleepStartMin, last7StartMins) {
  const h = s.total_sleep_min / 60;
  const sd = sdMinutes(last7StartMins);
  const colorKey = flowerColorKey(sleepStartMin);
  const leaves = s.awakenings >= 3 ? { leafCount: 6, leafScale: 0.6, leafSize: 'small' }
               : s.awakenings === 2 ? { leafCount: 4, leafScale: 1.0, leafSize: 'medium' }
               :                      { leafCount: 2, leafScale: 1.5, leafSize: 'large' };
  return {
    growthBonus: h < 6 ? 10 : h < 7 ? 20 : 30,                                  // 01
    stemCm:      s.deep_pct < 15 ? 7 : s.deep_pct < 20 ? 10 : 13,               // 02
    ...leaves,                                                                  // 03
    flowerType:  s.rem_pct < 20 ? 'bell' : s.rem_pct < 25 ? 'single' : 'radial', // 04
    symmetry:    sd > 60 ? 'asym' : sd > 30 ? 'near' : 'sym',                   // 05
    flowerColor: colorKey,                                                      // 08
    flowerHex:   FLOWER_COLORS[colorKey].hex,
    metrics: {
      totalHours: Math.round(h * 10) / 10,
      deepPct: s.deep_pct,
      awakenings: s.awakenings,
      remPct: s.rem_pct,
      bedtimeSdMin: Math.round(sd),
      sleepStart: minToHHMM(sleepStartMin),
      nightsUsed: last7StartMins.length,
    },
  };
}

// ---------- Morning grades ----------
/** Grade of each rule for the morning summary: 0 needs improvement, 1 standard, 2 excellent. */
export function grades(t) {
  return {
    growth:   { 10: 0, 20: 1, 30: 2 }[t.growthBonus],
    stem:     { 7: 0, 10: 1, 13: 2 }[t.stemCm],
    leaves:   { 6: 0, 4: 1, 2: 2 }[t.leafCount],
    flower:   { bell: 0, single: 1, radial: 2 }[t.flowerType],
    symmetry: { asym: 0, near: 1, sym: 2 }[t.symmetry],
  };
}

// ---------- Sample sleep-data profiles ----------
/** Fake sleep data presets for mock mode and the sample database. */
export const SLEEP_PROFILES = {
  excellent: { total_sleep_min: 470, deep_pct: 22, rem_pct: 27, awakenings: 1 },
  standard:  { total_sleep_min: 395, deep_pct: 17, rem_pct: 22, awakenings: 2 },
  poor:      { total_sleep_min: 330, deep_pct: 12, rem_pct: 17, awakenings: 4 },
};

export function randomSleepProfile(rand = Math.random) {
  const pick = (a, b) => a + rand() * (b - a);
  return {
    total_sleep_min: Math.round(pick(300, 500)),
    deep_pct: Math.round(pick(10, 25) * 10) / 10,
    rem_pct: Math.round(pick(15, 30) * 10) / 10,
    awakenings: Math.floor(pick(0, 5)),
  };
}
