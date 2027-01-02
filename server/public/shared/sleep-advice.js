/**
 * Project: Bloomorrow
 * File: server/public/shared/sleep-advice.js
 * Purpose: Grandma's Advice in the Garden overview: which tip fits a night, and the facts sent to the AI.
 *
 * The rule picks the tip; the AI only says it in Grandma's words with that night's numbers.
 * Without an API key, or when the AI fails, the built-in tip below is shown instead.
 */
import { grades, speciesOf } from './sleep-to-plant.js';
import { sleepScore } from './sleep-details.js';
import { fromHealth, answerLabel, QUESTIONS } from './morning-answers.js';

export const ADVICE = {          // the weakest sleep rule decides the tip
  good: "Look at those petals! A good night's rest works wonders. Little plants like a familiar rhythm. Shall we try resting at the same time tonight?",
  wilted: "That little plant had a hard night. Leave the phone in its bed until morning, and tonight's seed will be fine.",
  growth: 'Your plant could use a longer night. Shall we go to bed half an hour earlier tonight?',
  stem: 'The stem is a little short, dear. A quiet, dark and cool room helps with deep sleep.',
  leaves: 'You woke up a few times. Try less water and no caffeine in the evening, sweetie.',
  flower: 'Dreams come late in the night. Sleep a little longer in the morning if you can.',
  symmetry: 'Little plants like a familiar rhythm. Shall we try resting at the same time tonight?',
};

/** night: what source.getNight() returns. */
export function adviceTopic({ session, traits, status }) {
  if (status === 'withered') return 'wilted';
  const g = grades(traits);
  const weakest = Object.keys(g).sort((a, b) => g[a] - g[b])[0];
  return (fromHealth(session) && sleepScore(session) >= 80) || g[weakest] === 2 ? 'good' : weakest;
}

const number = (v) => Math.round(Number(v) * 10) / 10 || 0;

/** The facts the AI may use. Only numbers and our own words: nothing typed by the user gets in. */
export function adviceFacts(night) {
  const { session: s, traits, answers } = night, topic = adviceTopic(night);
  const facts = { topic, tip: ADVICE[topic] };
  if (topic === 'wilted') return facts;
  facts.flower = speciesOf(traits);
  facts.bedtimeVariesByMinutes = number(traits.metrics.bedtimeSdMin);
  if (fromHealth(s)) {
    return { ...facts, sleepScore: number(sleepScore(s)), sleepHours: number(s.total_sleep_min / 60),
      deepSleepPercent: number(s.deep_pct), remSleepPercent: number(s.rem_pct), timesAwake: number(s.awakenings) };
  }
  // No watch: the numbers in the session are game rules, so only the answers count.
  facts.phoneInDockHours = number((Date.parse(s.sleep_end) - Date.parse(s.sleep_start)) / 3600e3);
  if (answers) facts.answers = Object.fromEntries(Object.entries(QUESTIONS).map(([key, { ask }]) => [ask, answerLabel(key, answers[key])]));
  return facts;
}
