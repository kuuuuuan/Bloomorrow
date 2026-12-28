/**
 * Project: Bloomorrow
 * File: server/public/js/grandma/grandma-dialogue.js
 * Purpose: Grandma dialogue controller.
 *
 * Requests a short line from the server-side OpenAI integration and falls back
 * to the bundled grandma-lines.json when the request is unavailable. It also keeps a
 * small recent-line history and types the line into every [data-grandma-line].
 */
import { source, getState, DEMO } from '../data/data-source.js';
import { remindStage } from '../screens/choose-screen.js';
import { SPECIES, speciesOf } from '../../shared/sleep-to-plant.js';

let fallback = {};
fetch(new URL('./grandma-lines.json', import.meta.url)).then((r) => r.json()).then((j) => { fallback = j; }).catch(() => {});

// Recent lines prevent immediate repetition and let the server avoid repeats too.
const history = [];
let typing = null;
let token = 0;

// Replace supported placeholders for local fallback dialogue.
function fill(line, ctx) {
  const t = ctx.traits;
  return line
    .replace('{bedtime}', ctx.bedtime ?? '23:00')
    .replace('{sleepHours}', t?.metrics?.totalHours ?? '7')
    .replace('{deepPct}', t?.metrics?.deepPct ?? '20')
    .replace('{flowerType}', t ? SPECIES[speciesOf(t)].name.toLowerCase() : 'little');
}

function pickFallback(scene, ctx) {
  const pool = (fallback[scene] || ['Good night, sweetie.']).map((l) => fill(l, ctx));
  const fresh = pool.filter((l) => !history.includes(l));
  const list = fresh.length ? fresh : pool;
  return list[Math.floor(Math.random() * list.length)];
}

// Prefer generated dialogue; local copy keeps the interface usable without credentials.
async function nextLine(scene, ctx) {
  try {
    const line = await source.askGrandma({ scene, recent: history.slice(-5), ...ctx });
    return line;
  } catch {
    return pickFallback(scene, ctx);
  }
}

// Animate text without creating a second typing interval for a new line.
function typewriter(line) {
  clearInterval(typing);
  const places = document.querySelectorAll('[data-grandma-line]');
  let i = 0;
  places.forEach((el) => { el.textContent = ''; });
  typing = setInterval(() => {
    i++;
    places.forEach((el) => { el.textContent = line.slice(0, i); });
    if (i >= line.length) clearInterval(typing);
  }, 30);
}

/** Say a fixed sentence. */
export function sayText(line) { token++; typewriter(line); }

/** Say something for a scene. ctx: { minutesLate, traits } */
export async function say(scene, ctx = {}, opening = '') {
  const my = ++token;
  typewriter(opening || '...');
  const user = getState()?.user;
  const line = await nextLine(scene, { ...ctx, name: user?.name, bedtime: user?.bedtime });
  if (my !== token) return;                     // a newer scene already spoke
  history.push(line);
  if (history.length > 20) history.shift();
  typewriter(opening + line);
}

// ---------- When to speak ----------
const REMIND_EVERY_MS = DEMO ? 30e3 : 5 * 60e3;
let spokenKey = '';
let lastRemindAt = 0;

/** The dialogue box was closed: speak again the next time a screen asks. */
export function hush() { token++; clearInterval(typing); spokenKey = ''; }

/** Called every frame: speaks once per screen, and every 30 seconds while reminding. */
export function speakForScreen(page, sc) {
  const reminding = sc.name === 'remind';
  const waiting = page === 'night' && (reminding || sc.name === 'idle');
  const stage = reminding && remindStage(sc.minutesLate);
  const key = `${page}:${sc.name}:${stage}:${!!sc.over}`;
  const again = reminding && Date.now() - lastRemindAt >= REMIND_EVERY_MS;
  if (key === spokenKey && !again) return;
  spokenKey = key;
  if (reminding) lastRemindAt = Date.now();
  if (waiting && !['worried', 'angry'].includes(stage)) return say('gentle', { minutesLate: sc.minutesLate ?? 0 });
  if (reminding) return say(stage, { minutesLate: sc.minutesLate });
  if (sc.name === 'nap') return sayText(sc.over ? 'Rise and shine, sweetie! Up you get.' : "Close your eyes, dear. I'll wake you up.");
  if (sc.name === 'last-minute') return say('angry', { minutesLate: sc.minutesLate });
  if (!['growing', 'replay'].includes(sc.name)) say(sc.name, { traits: sc.plant?.traits });
}
