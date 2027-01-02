/**
 * Project: Bloomorrow
 * File: server/grandma-ai.js
 * Purpose: Grandma's generated lines (OpenAI). The API key stays on the server.
 *
 * Without OPENAI_API_KEY the browser uses js/grandma/grandma-lines.json instead.
 */
import OpenAI from 'openai';

// ---------- Provider configuration and supported dialogue scenes ----------
const openai = process.env.OPENAI_API_KEY ? new OpenAI({ timeout: 10000, maxRetries: 0 }) : null;
export const GRANDMA_MODEL = process.env.OPENAI_MODEL || 'gpt-6-luna';
export const grandmaAiReady = !!openai;

const SCENE_TONE = {
  idle: 'Greet the user warmly during the day; mention tonight\'s bedtime.',
  gentle: 'It is just past bedtime. Gently remind them to put the phone in the dock.',
  nudge: 'They asked for more time. Sound a little annoyed and bossy, but loving.',
  worried: 'They keep delaying. Sound clearly cross and tell them to stop scrolling.',
  angry: 'This is the last warning. Sound very angry: 30 minutes after bedtime you will not plant the seed.',
  'too-late': 'They are over 30 minutes late. You are angry and refuse to plant a seed tonight. Tell them to come on time tomorrow.',
  planting: 'They just docked the phone and a seed was planted. Say good night.',
  growing: 'The plant is growing while they sleep. Whisper a short sleepy line.',
  crying: 'They picked the phone up in the night. The sprout is crying; urge them to put it back within 3 minutes.',
  withered: 'The sprout withered because the phone stayed out. Comfort them, try again tomorrow.',
  morning: 'Good morning. The plant finished growing. Praise them and mention ONE stat from traits.metrics.',
};

export const isGrandmaScene = (scene) => Object.hasOwn(SCENE_TONE, scene);

// ---------- Generate one short line for a supported scene ----------
/** One short line for a scene. Throws when the provider fails. */
export async function writeGrandmaLine({ scene, minutesLate, traits, recent, name, bedtime }) {
  const r = await openai.responses.create({
    model: GRANDMA_MODEL,
    reasoning: { effort: 'none' },
    instructions:
      'You are Grandma, a warm, slightly bossy grandmother who lives in a cozy pixel-art Bloomorrow app. ' +
      'Reply with ONE short English line, at most 18 words, no emoji, no quotation marks. ' +
      'Call the user "sweetie" or by name sometimes. Never repeat or paraphrase any line in "recent". ' +
      `Scene: ${SCENE_TONE[scene]}`,
    input: JSON.stringify({
      scene, minutesLate, name, bedtime,
      traits: traits ? { ...traits.metrics, flowerType: traits.flowerType, stemCm: traits.stemCm } : undefined,
      recent: Array.isArray(recent) ? recent.slice(-5) : [],
    }),
    max_output_tokens: 120,
  });
  const line = (r.output_text || '').trim().replace(/^["']|["']$/g, '');
  if (!line) throw new Error('empty');
  return line;
}

// ---------- Grandma's Advice in the Garden overview ----------
const ADVICE_MAX = 220;          // longer text does not fit the orange box
/** Two short sentences about one night. facts: adviceFacts() from shared/sleep-advice.js. */
export async function writeAdvice(facts) {
  const r = await openai.responses.create({
    model: GRANDMA_MODEL,
    reasoning: { effort: 'none' },
    instructions:
      'You are Grandma, a warm, slightly bossy grandmother who lives in a cozy pixel-art Bloomorrow app where good sleep grows a flower. ' +
      'Write advice about one past night in ONE or TWO short English sentences, at most 30 words in total. No emoji, no quotation marks. ' +
      'First mention ONE fact from the input in plain words, then give the advice in "tip" in your own words. ' +
      'Keep the meaning of "tip". Do not add other advice, other numbers, medicine, or health claims. ' +
      'If "topic" is "good", praise them. If it is "wilted", comfort them: the phone stayed out of the dock and the plant wilted.',
    input: JSON.stringify(facts),
    max_output_tokens: 160,
  });
  const line = (r.output_text || '').trim().replace(/^["']|["']$/g, '');
  if (!line || line.length > ADVICE_MAX) throw new Error(line ? 'advice is too long' : 'empty');
  return line;
}
