/**
 * 115-1 CPD Project | Bloomorrow
 * Focused regression tests for shared sleep rules, time-zone helpers, and one full night.
 *
 * Run with `npm test` from the server directory. The lifecycle test uses a
 * temporary SQLite database and removes its database files after completion.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mapSleepToTraits, flowerColorKey, sdMinutes, speciesOf } from '../public/shared/sleep-to-plant.js';
import { sleepScore, stageMinutes, stageTimeline } from '../public/shared/sleep-details.js';
import { nightOf, wakeAt, zonedTime, nextOccurrence, localHHMM } from '../public/shared/time-zone.js';
import { CRY_SECONDS, plantingTime, changesAfterTime } from '../public/shared/plant-lifecycle.js';
import { canNap, checkNap, napDew } from '../public/shared/nap-rules.js';
import { sleepFromAnswers, WAITING, NO_DATA, ANSWERED } from '../public/shared/morning-answers.js';
import { changeSetup, setupState } from '../public/shared/connections.js';
import { grandmaDayPrice } from '../public/shared/shop-items.js';
import { openDb, createClock, createGardenDatabase } from '../database/garden-database.js';

// Shared baseline session values keep individual rule boundary cases concise.
const S = (o) => ({ total_sleep_min: 420, deep_pct: 18, rem_pct: 22, awakenings: 2, ...o });

// ---------- Sleep metric thresholds and trait mapping ----------
test('rule 01 total sleep -> growth bonus', () => {
  assert.equal(mapSleepToTraits(S({ total_sleep_min: 359 }), 1380, []).growthBonus, 10);
  assert.equal(mapSleepToTraits(S({ total_sleep_min: 360 }), 1380, []).growthBonus, 20);
  assert.equal(mapSleepToTraits(S({ total_sleep_min: 420 }), 1380, []).growthBonus, 30);
});

test('rule 02 deep sleep -> stem', () => {
  assert.equal(mapSleepToTraits(S({ deep_pct: 14.9 }), 1380, []).stemCm, 7);
  assert.equal(mapSleepToTraits(S({ deep_pct: 15 }), 1380, []).stemCm, 10);
  assert.equal(mapSleepToTraits(S({ deep_pct: 20 }), 1380, []).stemCm, 13);
});

test('rule 03 awakenings -> leaves', () => {
  assert.deepEqual([3, 2, 1, 0].map((a) => mapSleepToTraits(S({ awakenings: a }), 1380, []).leafCount), [6, 4, 2, 2]);
  assert.equal(mapSleepToTraits(S({ awakenings: 5 }), 1380, []).leafScale, 0.6);
});

test('rule 04 REM -> flower type', () => {
  assert.equal(mapSleepToTraits(S({ rem_pct: 19.9 }), 1380, []).flowerType, 'bell');
  assert.equal(mapSleepToTraits(S({ rem_pct: 20 }), 1380, []).flowerType, 'single');
  assert.equal(mapSleepToTraits(S({ rem_pct: 25 }), 1380, []).flowerType, 'radial');
});

test('rule 05 bedtime regularity -> symmetry (handles midnight)', () => {
  assert.equal(sdMinutes([1410, 10, 1430, 0]) < 30, true);          // 23:30, 00:10, 23:50, 00:00
  assert.equal(mapSleepToTraits(S(), 1380, [1380, 1385, 1375]).symmetry, 'sym');
  assert.equal(mapSleepToTraits(S(), 1380, [1350, 1380, 1425]).symmetry, 'near');                    // 22:30, 23:00, 23:45
  assert.equal(mapSleepToTraits(S(), 1380, [1260, 1380, 90]).symmetry, 'asym');                    // 21:00, 23:00, 01:30
});

test('rule 08 bedtime -> flower color, start inclusive', () => {
  assert.equal(flowerColorKey(21 * 60), 'cherry');
  assert.equal(flowerColorKey(23 * 60), 'lavender');
  assert.equal(flowerColorKey(0), 'lavender');
  assert.equal(flowerColorKey(60), 'moonlight');
  assert.equal(flowerColorKey(180), 'sunrise');
  assert.equal(flowerColorKey(20 * 60 + 59), 'sunrise');
});

test('bedtime and REM -> flower species', () => {
  const at = (hhmm, rem) => speciesOf(mapSleepToTraits(S({ rem_pct: rem }), hhmm * 60, []));
  assert.deepEqual([at(22, 24.9), at(22, 25)], ['tulip', 'poppy']);
  assert.deepEqual([at(23, 10), at(0, 30)], ['lavender', 'lavender']);
  assert.equal(at(2, 30), 'forget');
  assert.deepEqual([at(4, 24.9), at(20, 25)], ['sunflower', 'daisy']);
});

test('overview numbers: stages add up, stored values win', () => {
  const s = { ...S(), sleep_start: '2026-12-21T15:00:00Z', sleep_end: '2026-12-21T22:30:00Z' };
  const m = stageMinutes(s);
  assert.equal(m.awake, 30);
  assert.equal(m.rem + m.light + m.deep, s.total_sleep_min);
  const sum = stageTimeline(s).reduce((a, b) => a + b.min, 0);
  assert.ok(Math.abs(sum - s.total_sleep_min - m.awake) < 0.001);
  assert.ok(sleepScore(s) > 0 && sleepScore(s) <= 100);
  assert.equal(sleepScore({ ...s, sleep_score: 92 }), 92);
  assert.equal(stageMinutes({ ...s, awake_min: 12 }).awake, 12);
});

// ---------- Time-zone conversion and night boundary behavior ----------
test('time helpers in Asia/Taipei', () => {
  const tz = 'Asia/Taipei';
  assert.equal(nightOf(new Date('2026-12-21T17:00:00Z'), tz), '2026-12-21');   // 01:00 local -> previous evening
  assert.equal(nightOf(new Date('2026-12-21T05:00:00Z'), tz), '2026-12-21');   // 13:00 local
  assert.equal(zonedTime('2026-12-21', '23:00', tz).toISOString(), '2026-12-21T15:00:00.000Z');
  assert.equal(wakeAt('2026-12-21', { wake_time: '07:00', timezone: tz }).toISOString(), '2026-12-21T23:00:00.000Z');
  const n = nextOccurrence(new Date('2026-12-21T06:00:00Z'), '07:00', tz);       // 14:00 local -> tomorrow 07:00
  assert.equal(localHHMM(n, tz), '07:00');
  assert.equal(n.toISOString(), '2026-12-21T23:00:00.000Z');
});

test('a new day starts at the wake-up time; planting and Grandma Day close 31 minutes after bedtime', () => {
  const user = { bedtime: '23:00', wake_time: '07:00', timezone: 'Asia/Taipei' };
  const local = (day, hhmm) => zonedTime(`2026-12-${day}`, hhmm, user.timezone);
  assert.equal(nightOf(local(22, '06:59'), user.timezone, user.wake_time), '2026-12-21');
  assert.equal(nightOf(local(22, '07:00'), user.timezone, user.wake_time), '2026-12-22');
  assert.deepEqual(['07:00', '20:59', '21:00', '23:00', '23:30', '23:31'].map((t) => plantingTime(local(22, t), user)),
    ['day', 'day', 'early', 'open', 'open', 'closed']);
  assert.equal(plantingTime(local(23, '06:00'), user, true), 'open');       // Grandma Day
  assert.equal(plantingTime(local(23, '01:30'), { ...user, bedtime: '01:00', wake_time: '09:00' }), 'open');

  const buy = (day, t) => grandmaDayPrice({ look: { grandmaDays: [], coins: 50 }, night: '2026-12-22', plant: null, now: local(day, t), user });
  assert.deepEqual([buy(22, '07:00'), buy(22, '23:30')], [50, 50]);
  assert.throws(() => buy(22, '23:31'), /too late/);
  assert.throws(() => buy(23, '06:59'), /too late/);

  const plant = { night_date: '2026-12-21', status: 'crying', planted_at: local(21, '23:00').toISOString() };
  const after = (picked, at) => changesAfterTime(plant, { ...user, undocked_at: local(22, picked).toISOString() }, local(22, at))?.status;
  assert.deepEqual([after('06:50', '07:00'), after('06:58', '07:00'), after('08:30', '08:30')], ['withered', 'complete', 'complete']);
});

test('naps: daytime only, and a short nap that ends on time gives a dewdrop', () => {
  const user = { bedtime: '23:00', wake_time: '07:00', timezone: 'Asia/Taipei' };
  const at = (hhmm) => zonedTime('2026-12-22', hhmm, user.timezone);
  assert.deepEqual(['06:59', '07:00', '14:59', '15:00', '22:00'].map((t) => canNap(at(t), user, null)), [false, true, true, false, false]);
  assert.throws(() => checkNap(22, { now: at('13:00'), user, nap: null }), /5 to 60/);
  assert.throws(() => checkNap(20, { now: at('13:00'), user, nap: {} }), /already/);
  const dew = (minutes, end) => napDew({ started_at: at('13:00').toISOString(), minutes, ended_at: end && at(end).toISOString() });
  assert.deepEqual([dew(20, '13:20'), dew(20, '13:25'), dew(30, '13:10')], [true, true, true]);
  assert.deepEqual([dew(20, '13:26'), dew(20, '13:04'), dew(35, '13:35'), dew(20, null)], [false, false, false, false]);
});

// ---------- End-to-end dock, rescue, completion, and withering lifecycle ----------
test('full night: plant, cry, re-dock, complete; and a wilted night', () => {
  const file = join(tmpdir(), `sleep-test-${process.pid}.db`);
  const db = openDb(file);
  const clock = createClock();
  const L = createGardenDatabase(db, clock);
  db.prepare(`INSERT INTO users (id, name) VALUES (1, 'T')`).run();
  db.prepare(`INSERT INTO devices (user_id, device_token, is_demo) VALUES (1, 'demo', 1)`).run();
  const at = (iso) => { clock.offsetMs = Date.parse(iso) - Date.now(); };

  at('2026-12-21T15:20:00Z');                                  // 23:30 local
  assert.equal(L.dockWithoutDevice(1, true), true);
  let s = L.getState(1);
  assert.equal(s.plant.status, 'growing');
  assert.equal(s.plant.traits.flowerColor, 'lavender');
  assert.equal(L.dockWithoutDevice(1, true), false);                     // duplicate = heartbeat

  at('2026-12-21T18:00:00Z');                                  // 02:00 pick up
  L.dockWithoutDevice(1, false);
  assert.equal(L.getState(1).plant.status, 'crying');
  at('2026-12-21T18:01:00Z');
  L.dockWithoutDevice(1, true);                                         // back within 3 min
  assert.equal(L.getState(1).plant.status, 'growing');

  at('2026-12-21T23:00:30Z');                                  // 07:00:30
  L.tick();
  assert.equal(L.getState(1).plant.status, 'growing');                   // past the wake-up time, phone still in the dock
  L.dockWithoutDevice(1, false);                                        // picked up = awake, a new day starts
  s = L.getState(1);
  assert.equal(s.night, '2026-12-22');
  assert.equal(s.plant, null);
  assert.equal(s.garden[0].status, 'complete');
  assert.equal(s.user.growth_total, s.garden[0].traits.growthBonus);
  L.dockWithoutDevice(1, true);                                         // charging during the day plants nothing
  assert.equal(L.getState(1).plant, null);

  at('2026-12-22T15:00:00Z');                                  // next night 23:00, phone never left the dock
  assert.equal(L.dockWithoutDevice(1, true), true);                     // heartbeat still plants tonight's seed
  assert.equal(L.getState(1).plant.status, 'growing');
  at('2026-12-22T17:00:00Z');
  L.dockWithoutDevice(1, false);
  at(new Date(Date.parse('2026-12-22T17:00:00Z') + (CRY_SECONDS + 1) * 1000).toISOString());
  L.tick();
  s = L.getState(1);
  assert.equal(s.plant.status, 'withered');
  assert.ok(s.plant.growth_pct > 0 && s.plant.growth_pct < 100);
  assert.equal(s.garden[0].status, 'complete');

  // Reading a night uses the current SQL numbers and changes nothing.
  db.prepare(`UPDATE sleep_sessions SET rem_pct = 30 WHERE night_date = '2026-12-21'`).run();
  assert.equal(L.getNight(1, '2026-12-21').traits.flowerType, 'radial');
  assert.equal(L.getNight(1, '2026-12-22').status, 'withered');
  assert.equal(L.getNight(1, '2020-01-01'), null);
  assert.equal(L.listNights(1).length, 2);

  // One finished night = 10 coins: enough for nothing, then a second user action after more nights.
  assert.equal(L.getState(1).look.coins, 10);
  assert.throws(() => L.chooseItem(1, 'fence/white'), /Not enough/);
  assert.throws(() => L.chooseItem(1, 'fence/nothing'), /unknown/);
  for (let d = 10; d <= 16; d++) db.prepare(`INSERT INTO plants (user_id, night_date, planted_at, status, traits) VALUES (1, ?, '', 'complete', '{}')`).run(`2026-11-${d}`);
  assert.equal(L.getState(1).look.coins, 185);                  // 10 + (10+15+20+25+30+35+40)
  L.chooseItem(1, 'fence/white');
  assert.equal(L.getState(1).look.coins, 125);
  L.chooseItem(1, 'fence/wood');
  assert.equal(L.getState(1).look.wearing.fence, 'fence/wood');
  L.chooseItem(1, 'fence/white');                               // already owned: not paid twice
  assert.equal(L.getState(1).look.coins, 125);
  assert.equal(L.getState(1).look.wearing.fence, 'fence/white');

  // A nap ends when the phone is picked up, and tonight's flower keeps its dewdrop.
  at('2026-12-23T05:00:00Z');                                  // 13:00 local
  L.startNap(1, 20);
  assert.throws(() => L.startNap(1, 20), /already/);
  L.dockWithoutDevice(1, true);
  at('2026-12-23T05:21:00Z');
  L.dockWithoutDevice(1, false);
  assert.ok(L.getState(1).nap.ended_at);
  at('2026-12-23T14:00:00Z');
  L.dockWithoutDevice(1, true);
  assert.equal(L.getState(1).plant.traits.dew, true);
  L.resetTonight(1);
  assert.equal(L.getState(1).nap, null);

  db.close();
  for (const f of [file, `${file}-wal`, `${file}-shm`]) rmSync(f, { force: true });
});

// ---------- Connections and nights without a watch ----------
test('connections: both on by default, and only known values are saved', () => {
  assert.deepEqual([setupState(null, false).dockConnected, setupState(null, false).health], [true, 'on']);
  assert.deepEqual([true, false].map((online) => setupState({ dock: 'real' }, online).dockConnected), [true, false]);
  assert.equal(setupState(changeSetup(null, { dock: 'fail' }), true).dockConnected, false);
  assert.throws(() => changeSetup(null, { dock: '' }), /dock must be/);
  assert.throws(() => changeSetup(null, { dock_id: 'abc' }), /BLM/);
});

test('no watch: the sprout waits for the answers, then they decide the flower', () => {
  const file = join(tmpdir(), `answers-test-${process.pid}.db`);
  const db = openDb(file);
  const clock = createClock();
  const L = createGardenDatabase(db, clock);
  db.prepare(`INSERT INTO users (id, name) VALUES (1, 'T')`).run();
  const at = (iso) => { clock.offsetMs = Date.parse(iso) - Date.now(); };
  const answers = { dreams: 'many', waking: 'often', body: 'tired' };

  L.saveSetup(1, { health: 'off' });
  at('2026-12-21T14:30:00Z');                                  // 22:30 local
  L.dockWithoutDevice(1, true);
  at('2026-12-21T23:00:00Z');                                  // 07:00 local
  L.dockWithoutDevice(1, false);
  let s = L.getState(1);
  assert.deepEqual([s.garden[0].status, s.garden[0].sleep_source], ['complete', WAITING]);
  assert.deepEqual([s.user.growth_total, s.look.flowers.length], [0, 0]);          // nothing bloomed yet
  assert.throws(() => L.answerMorning(1, '2026-12-21', { ...answers, body: 'toString' }), /body must be/);
  assert.throws(() => L.answerMorning(1, '2026-12-20', answers), /No sprout/);

  L.answerMorning(1, '2026-12-21', answers);
  s = L.getState(1);
  const { traits, sleep_source } = s.garden[0];
  assert.deepEqual([sleep_source, speciesOf(traits), traits.leafCount, traits.stemCm], [ANSWERED, 'poppy', 6, 7]);
  assert.equal(L.getNight(1, '2026-12-21').session.total_sleep_min, 510 - 15 - 40);
  assert.deepEqual(L.getNight(1, '2026-12-21').answers, answers);
  assert.deepEqual([s.user.growth_total, s.look.flowers.length], [30, 1]);
  assert.throws(() => L.answerMorning(1, '2026-12-21', answers), /No sprout/);      // only once

  at('2026-12-22T15:00:00Z');
  L.dockWithoutDevice(1, true);
  at('2026-12-22T17:00:00Z');
  L.dockWithoutDevice(1, false);
  at('2026-12-22T17:04:00Z');
  L.tick();
  assert.deepEqual([L.getState(1).plant.status, L.getState(1).plant.sleep_source], ['withered', NO_DATA]);
  L.saveSetup(1, { health: 'on' });                            // a new night with the watch is not asked about
  at('2026-12-23T15:00:00Z');
  L.dockWithoutDevice(1, true);
  at('2026-12-23T23:00:00Z');
  L.dockWithoutDevice(1, false);
  assert.equal(L.getState(1).garden[0].sleep_source, 'fake-auto');

  const leftIn = { night_date: '2026-12-21', planted_at: '2026-12-21T15:00:00Z', completed_at: '2026-12-22T15:00:00Z' };
  const slept = sleepFromAnswers({ dreams: 'none', waking: 'never', body: 'okay' }, leftIn, { wake_time: '07:00', timezone: 'Asia/Taipei' });
  assert.equal(slept.total_sleep_min, 12 * 60 - 15);           // left in the dock all day: counts until 4 hours after wake-up
  db.close();
  for (const f of [file, `${file}-wal`, `${file}-shm`]) rmSync(f, { force: true });
});
