/**
 * Project: Bloomorrow
 * File: server/public/shared/morning-answers.js
 * Purpose: Sleep without a watch: three questions after waking up decide how the flower looks.
 *
 * The time in bed is measured by the dock (phone in -> phone picked up). The answers
 * stand in for what a watch would measure. The numbers below are game rules for the
 * plant, not an estimate of real deep or REM sleep, so the Overview never shows them.
 */
import { wakeAt } from './time-zone.js';

// sleep_sessions.source: where the numbers of a night come from. Any other value = Apple Health (simulated).
export const WAITING = 'ask';              // woke up without a watch, not answered yet
export const ANSWERED = 'answers';
export const NO_DATA = 'none';             // the plant wilted without a watch: nothing to ask
export const fromHealth = (session) => ![WAITING, ANSWERED, NO_DATA].includes(session?.source);

/** value -> label, and the sleep number the plant rules use. */
export const QUESTIONS = {
  dreams: { ask: 'Did you dream?', column: 'rem_pct', rule: 'flower', options: {
    none: ['None', 17], some: ['A few', 22], many: ['A lot', 27] } },
  waking: { ask: 'Did you wake up at night?', column: 'awakenings', rule: 'leaves', options: {
    never: ['Slept through', 0], some: ['1-2 times', 2], often: ['Often', 4] } },
  body: { ask: 'How does your body feel?', column: 'deep_pct', rule: 'stem', options: {
    refreshed: ['Refreshed', 23], okay: ['Okay', 18], sleepy: ['Still sleepy', 16], tired: ['Tired', 12], heavy: ['Heavy or sore', 12] } },
};
export const answerLabel = (key, value) => QUESTIONS[key].options[value]?.[0] ?? '-';

const FALL_ASLEEP_MIN = 15, WAKE_UP_MIN = 10;
const SLEEP_IN_MS = 4 * 3600e3;            // a phone left in the dock all day does not count as sleep

/** Columns of sleep_sessions worked out from the dock times and the answers. */
export function sleepFromAnswers(answers, plant, user) {
  const numbers = {};
  for (const [key, { column, options }] of Object.entries(QUESTIONS)) {
    const option = Object.hasOwn(options, answers?.[key] ?? '') && options[answers[key]];
    if (!option) throw new Error(`${key} must be one of: ${Object.keys(options).join(', ')}`);
    numbers[column] = option[1];
  }
  const end = Math.min(Date.parse(plant.completed_at), wakeAt(plant.night_date, user).getTime() + SLEEP_IN_MS);
  const inBed = (end - Date.parse(plant.planted_at)) / 60e3;
  return {
    ...numbers, source: ANSWERED, sleep_end: new Date(end).toISOString(),
    total_sleep_min: Math.max(0, Math.round(inBed - FALL_ASLEEP_MIN - numbers.awakenings * WAKE_UP_MIN)),
  };
}
