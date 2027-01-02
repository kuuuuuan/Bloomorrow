/**
 * Project: Bloomorrow
 * File: server/public/js/data/mock-source.js
 * Purpose: Data source 2: numbers typed in the browser console. No server, no SQLite.
 *
 * Data is kept in localStorage with the same field names as schema.sql, so a
 * screen that works here also works with the database. The commands themselves
 * are in console-commands.js.
 */
import {
  addDays, nightTime, bedtimeAt, wakeAt, localMinOfDay, nextOccurrence,
} from '../../shared/time-zone.js';
import { mapSleepToTraits, SLEEP_PROFILES, randomSleepProfile } from '../../shared/sleep-to-plant.js';
import { gardenLook, priceToPay, slotOf, grandmaDayId, grandmaDayPrice } from '../../shared/shop-items.js';
import { CRY_SECONDS, currentNight, plantingTime, statusAfterDock, changesAfterTime } from '../../shared/plant-lifecycle.js';
import { checkNap, napDew, napRunning } from '../../shared/nap-rules.js';
import { changeSetup, setupState, sourceAfterNight } from '../../shared/connections.js';
import { WAITING, fromHealth, sleepFromAnswers } from '../../shared/morning-answers.js';
import { adviceFacts } from '../../shared/sleep-advice.js';

const KEY = 'dream-garden-mock';
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

// console name -> sleep_sessions column. The last three are not in schema.sql yet; the Overview screen needs them.
const FIELDS = {
  hours: ['total_sleep_min', (h) => Math.round(h * 60), 0, 24], deep: ['deep_pct', Number, 0, 100], rem: ['rem_pct', Number, 0, 100],
  wakeups: ['awakenings', Math.round, 0, 50], awakeMin: ['awake_min', Math.round, 0, 720], score: ['sleep_score', Math.round, 0, 100],
};

export function createMockSource({ onState, onConnection }) {
  // The mock database stays private to this instance; onState publishes snapshots.
  let db;

  const user = () => db.user;
  const now = () => new Date(Date.now() + db.offsetMs);
  const tonight = () => currentNight(now(), user(), (night) => db.plants[night]);
  const iso = (d) => d.toISOString();

  // Read persisted state when available; otherwise the sample data is used.
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* private mode */ } }
  function commit() { save(); onState(state()); }

  // Create the starter user, seven sample nights, and tonight's fake session.
  function seed() {
    db = {
      offsetMs: 0, nextId: 1, sessions: {}, plants: {},
      user: { id: 1, name: 'Kuan', bedtime: '23:00', wake_time: '07:00', timezone: 'Asia/Taipei', phone_docked: 0, docked_at: null, undocked_at: null, growth_total: 0 },
    };
    const past = [['22:40', 'excellent'], ['23:15', 'standard'], ['00:20', 'poor'], ['23:05', 'excellent'], ['01:30', 'poor'], ['22:10', 'standard'], ['23:40', 'excellent']];
    past.forEach(([start, p], i) => putNight(addDays(tonight(), i - 7), { ...SLEEP_PROFILES[p] }, start));
    db.sessions[tonight()] = newSession(tonight(), SLEEP_PROFILES.standard, 'fake');
    return db;
  }

  function newSession(night, numbers, source = 'console') {
    return { user_id: 1, night_date: night, sleep_start: iso(bedtimeAt(night, user())), sleep_end: iso(wakeAt(night, user())), ...numbers, source };
  }

  // Derive plant traits from the session plus up to seven recent bedtimes.
  function traitsOf(night) {
    const starts = [];
    for (let i = 6; i >= 0; i--) {
      const s = db.sessions[addDays(night, -i)];
      if (s) starts.push(localMinOfDay(new Date(s.sleep_start), user().timezone));
    }
    const s = db.sessions[night];
    return { ...mapSleepToTraits(s, localMinOfDay(new Date(s.sleep_start), user().timezone), starts), dew: napDew(db.naps?.[night]) };
  }

  /** Bedtimes feed the 7-night regularity rule, so re-map every plant after any sleep change. */
  function remap() {
    let total = 0;
    for (const p of Object.values(db.plants)) {
      if (db.sessions[p.night_date]) p.traits = traitsOf(p.night_date);
      if (p.status === 'complete' && db.sessions[p.night_date]?.source !== WAITING) total += p.traits.growthBonus;
    }
    user().growth_total = total;
  }

  function putNight(night, numbers, start, status = 'complete') {
    const s = newSession(night, numbers);
    if (start) s.sleep_start = iso(nightTime(night, start, user().timezone));
    s.sleep_end = iso(new Date(Date.parse(s.sleep_start) + (s.total_sleep_min + 25) * 60e3));   // 25 min awake in bed, like the sample database
    db.sessions[night] = s;
    db.plants[night] = {
      id: db.plants[night]?.id ?? db.nextId++, user_id: 1, night_date: night, status, planted_at: s.sleep_start,
      completed_at: status === 'complete' ? s.sleep_end : null, growth_pct: status === 'complete' ? 100 : 40, traits: null,
    };
    remap();
  }

  // Validate console-entered sleep values and translate aliases to session columns.
  function toNumbers(input) {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (k === 'start' || k === 'stages' || k === 'status') continue;
      const f = FIELDS[k];
      if (!f) throw new Error(`Unknown field "${k}". Use: ${Object.keys(FIELDS).join(', ')}, start, stages`);
      if (typeof v !== 'number' || !(v >= f[2] && v <= f[3])) throw new Error(`${k} must be a number from ${f[2]} to ${f[3]}`);
      out[f[0]] = f[1](v);
    }
    if (input.stages !== undefined) out.stages = input.stages;       // [{ stage:'deep', start:'23:30', min:25 }, ...]
    if (input.start !== undefined && !HHMM.test(input.start)) throw new Error('start must be "HH:MM", e.g. "23:40"');
    return out;
  }

  // Update tonight's values and refresh all dependent plant traits.
  function setSleep(input) {
    const night = tonight();
    const numbers = toNumbers(input);
    const s = db.sessions[night] ||= newSession(night, randomSleepProfile());
    if ((numbers.deep_pct ?? s.deep_pct) + (numbers.rem_pct ?? s.rem_pct) > 100) throw new Error('deep + rem cannot exceed 100');
    Object.assign(s, numbers, { source: 'console' });
    if (input.start) { s.sleep_start = iso(nightTime(night, input.start, user().timezone)); s.start_fixed = true; }
    remap();
  }

  // Apply the same dock, planting, crying, and recovery transitions as the server.
  function setDock(docked) {
    tick();                                                          // finish what is already over
    const t = now(), night = tonight(), u = user();
    let plant = db.plants[night];
    const time = plantingTime(t, u, gardenLook(plants(), db.items ?? []).grandmaDays.includes(night));
    if (!!u.phone_docked === docked) {                               // same rule as garden-database.js: left in since last night
      if (!(docked && time === 'open' && !plant)) return;
    }
    if (!docked) endNap();                                           // picked up: the nap is over
    u.phone_docked = docked ? 1 : 0;
    u[docked ? 'docked_at' : 'undocked_at'] = iso(t);
    if (docked && !plant && ['early', 'open'].includes(time)) {
      const s = db.sessions[night] ||= newSession(night, randomSleepProfile(), 'fake-auto');
      if (!s.start_fixed) s.sleep_start = iso(t);                    // rule 08: the real dock time, unless typed in
      db.plants[night] = { id: db.nextId++, user_id: 1, night_date: night, status: 'growing', planted_at: iso(t), completed_at: null, growth_pct: null, traits: traitsOf(night) };
    } else if (plant) plant.status = statusAfterDock(plant.status, docked);
    tick();                                                          // picked up after the wake-up time: finished
  }

  // Advance time-based plant transitions, including the cry timeout and wake-up.
  function tick() {
    let changed = false;
    for (const p of Object.values(db.plants)) {
      const next = changesAfterTime(p, user(), now());
      if (!next) continue;
      Object.assign(p, next);
      changed = true;
      const noWatch = sourceAfterNight(db.setup, next.status);
      if (noWatch) db.sessions[p.night_date].source = noWatch;
    }
    if (changed) remap();
    return changed;
  }

  // Shift only the mock clock; all scene calculations continue to use this clock.
  function setClock({ set, addMinutes, reset }) {
    if (reset) db.offsetMs = 0;
    else if (typeof addMinutes === 'number' && addMinutes >= 0) db.offsetMs += addMinutes * 60e3;
    else if (HHMM.test(set)) db.offsetMs = nextOccurrence(now(), set, user().timezone) - Date.now();
    else throw new Error('use "HH:MM", minutes, or "real"');
    tick();
  }

  function setUser(patch) {
    for (const k of ['bedtime', 'wake_time']) if (patch[k] !== undefined && !HHMM.test(patch[k])) throw new Error(`${k} must be "HH:MM"`);
    const next = { ...user(), ...patch };
    if (next.bedtime === next.wake_time) throw new Error('bedtime and wake time must differ');
    for (const k of ['name', 'bedtime', 'wake_time']) user()[k] = next[k];
  }

  function resetTonight() {
    delete db.plants[tonight()];
    delete db.naps?.[tonight()];
    delete db.answers?.[tonight()];
    if (!fromHealth(db.sessions[tonight()])) delete db.sessions[tonight()];
    db.items = (db.items ?? []).filter((r) => r.item_id !== grandmaDayId(tonight()));
    user().phone_docked = 0;
    remap();
  }

  const withSource = (p) => p && { ...p, sleep_source: db.sessions[p.night_date]?.source ?? null };
  const plants = () => Object.values(db.plants).map(withSource).sort((a, b) => b.night_date.localeCompare(a.night_date));

  function state() {
    const night = tonight();
    return structuredClone({
      user: user(), night, plant: withSource(db.plants[night]) ?? null, session: db.sessions[night] ?? null, nap: db.naps?.[night] ?? null,
      garden: plants().filter((p) => p.night_date < night).slice(0, 2),
      device: { label: 'Console mock', lastSeenAt: iso(new Date()), online: true },
      setup: setupState(db.setup, true),
      serverNow: iso(now()), clockOffsetMs: db.offsetMs, cryingSeconds: CRY_SECONDS,
      look: gardenLook(plants(), db.items ?? []),
    });
  }

  function chooseItem(itemId) {
    db.items ??= [];
    const price = priceToPay(gardenLook(plants(), db.items), itemId);
    for (const r of db.items) if (slotOf(r.item_id) === slotOf(itemId)) r.worn = 0;
    const row = db.items.find((r) => r.item_id === itemId);
    if (row) row.worn = 1; else db.items.push({ item_id: itemId, price_paid: price, worn: 1 });
  }

  function useGrandmaDay() {
    db.items ??= [];
    const night = tonight();
    const price = grandmaDayPrice({ look: gardenLook(plants(), db.items), night, plant: db.plants[night], now: now(), user: user() });
    db.items.push({ item_id: grandmaDayId(night), price_paid: price, worn: 0 });
  }

  function saveSetup(patch) { db.setup = changeSetup(db.setup, patch); }

  function answerMorning(night, answers) {
    const plant = db.plants[night], session = db.sessions[night];
    if (plant?.status !== 'complete' || session?.source !== WAITING) throw new Error('No sprout is waiting for answers');
    Object.assign(session, sleepFromAnswers(answers, plant, user()));
    (db.answers ??= {})[night] = { ...answers };
    remap();
  }

  function startNap(minutes) {
    db.naps ??= {};
    const day = tonight();
    checkNap(minutes, { now: now(), user: user(), nap: db.naps[day] });
    db.naps[day] = { user_id: 1, day, started_at: iso(now()), minutes, ended_at: null };
  }

  function endNap() {
    const nap = db.naps?.[tonight()];
    if (napRunning(nap, now())) nap.ended_at = iso(now());
  }

  function setProfile(key) {
    const p = key === 'random' ? randomSleepProfile() : SLEEP_PROFILES[key];
    if (!p) throw new Error('use "excellent", "standard", "poor" or "random"');
    setSleep({ hours: p.total_sleep_min / 60, deep: p.deep_pct, rem: p.rem_pct, wakeups: p.awakenings });
  }

  function savePastNight(date, input = {}) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(date < tonight())) throw new Error(`date must be "YYYY-MM-DD", before tonight (${tonight()})`);
    const status = input.status ?? 'complete';
    if (!['complete', 'withered'].includes(status)) throw new Error('status must be "complete" or "withered"');
    putNight(date, { ...SLEEP_PROFILES.standard, ...toNumbers(input) }, input.start ?? user().bedtime, status);
  }

  function getNight(date) {
    const session = db.sessions[date], plant = db.plants[date];
    if (!session) throw new Error(`no sleep data for ${date}`);
    return structuredClone({
      night_date: date, session, answers: db.answers?.[date] ?? null, traits: traitsOf(date),
      status: plant?.status === 'withered' ? 'withered' : 'complete', growth_pct: plant?.growth_pct ?? 100,
    });
  }

  const listNights = () => Object.values(db.sessions)
    .sort((a, b) => b.night_date.localeCompare(a.night_date))
    .map(({ night_date, total_sleep_min, deep_pct, rem_pct, awakenings, source }) => (
      { night_date, total_sleep_min, deep_pct, rem_pct, awakenings, source, plant: db.plants[night_date]?.status ?? null }));

  // ---------- Startup ----------
  db = load() || seed();
  setInterval(() => { if (tick()) commit(); }, 1000);
  setTimeout(() => { tick(); commit(); onConnection(true); });

  // Every change is saved and shown on screen right away.
  const change = (fn) => async (...args) => { fn(...args); commit(); };
  return {
    // same functions as database-source.js
    getPlants: async () => structuredClone(plants()),
    listNights: async () => listNights(),
    getNight: async (date) => getNight(date),
    saveSettings: change(setUser),
    chooseItem: change(chooseItem),
    useGrandmaDay: change(useGrandmaDay),
    saveSetup: change(saveSetup),
    answerMorning: change(answerMorning),
    startNap: change(startNap),
    endNap: change(endNap),
    askGrandma: async (context) => {
      const r = await fetch('/api/grandma', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(context), signal: AbortSignal.timeout(9000),
      });
      const { line } = await r.json();
      if (!line) throw new Error('no generated line');
      return line;
    },
    getAdvice: async (date) => {
      const night = getNight(date), facts = JSON.stringify(adviceFacts(night));
      if (db.advice?.[date]?.facts === facts) return db.advice[date].line;
      const r = await fetch('/api/advice', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: night }), signal: AbortSignal.timeout(12000),
      });
      const { line } = await r.json();
      if (line) { (db.advice ??= {})[date] = { facts, line }; save(); }
      return line ?? null;
    },
    reportNfcVisit: async () => ({ docked: false }),
    setDock: change(setDock),
    moveClock: change(setClock),
    resetTonight: change(resetTonight),
    // only in mock mode: typing the sleep data
    setSleep: change(setSleep),
    setProfile: change(setProfile),
    savePastNight: change(savePastNight),
    resetAll: change(seed),
  };
}
