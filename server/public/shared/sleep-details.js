/**
 * Project: Bloomorrow
 * File: server/public/shared/sleep-details.js
 * Purpose: Numbers the Overview needs that sleep_sessions does not store yet.
 *
 * A stored value always wins (sleep_score, awake_min, stages). Otherwise it is
 * worked out from the stored percentages. The score weights and the order of
 * the stages are prototype estimates, not measured sleep data.
 */
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** 0-100: hours 40, deep sleep 25, REM 20, few wake-ups 15. */
export function sleepScore(s) {
  if (s.sleep_score != null) return s.sleep_score;
  return Math.round(
    40 * clamp01(s.total_sleep_min / 480) + 25 * clamp01(s.deep_pct / 20)
    + 20 * clamp01(s.rem_pct / 25) + 15 * clamp01(1 - s.awakenings / 5));
}
export const scoreLabel = (score) => (score >= 80 ? 'Good' : score >= 60 ? 'Fair' : 'Poor');

/** Minutes in each stage. Awake = time in bed that was not sleep, at least 5 minutes per wake-up. */
export function stageMinutes(s) {
  const inBed = (Date.parse(s.sleep_end) - Date.parse(s.sleep_start)) / 60e3;
  const deep = Math.round((s.total_sleep_min * s.deep_pct) / 100);
  const rem = Math.round((s.total_sleep_min * s.rem_pct) / 100);
  return { awake: s.awake_min ?? Math.max(s.awakenings * 5, Math.round(inBed - s.total_sleep_min)), rem, light: s.total_sleep_min - deep - rem, deep };
}

/** [{ stage, min }] in time order: 90-minute cycles with deep sleep early and REM late. */
export function stageTimeline(s) {
  if (Array.isArray(s.stages) && s.stages.length) return s.stages.map(({ stage, min }) => ({ stage, min }));
  const m = stageMinutes(s);
  const cycles = Math.max(1, Math.round(s.total_sleep_min / 90));
  const sum = (cycles * (cycles + 1)) / 2;
  const wakes = Math.min(s.awakenings, cycles - 1);
  const settle = m.awake / (wakes + 1);                     // falling asleep, then one block per wake-up
  const out = [{ stage: 'awake', min: settle }];
  for (let i = 0; i < cycles; i++) {
    const light = m.light / cycles;
    out.push({ stage: 'light', min: light * 0.6 }, { stage: 'deep', min: (m.deep * (cycles - i)) / sum });
    out.push({ stage: 'light', min: light * 0.4 }, { stage: 'rem', min: (m.rem * (i + 1)) / sum });
    if (i < wakes) out.push({ stage: 'awake', min: settle });
  }
  return out.filter((b) => b.min > 0);
}
