/**
 * Project: Bloomorrow
 * File: server/database/reset-sample-data.js
 * Purpose: Reset and populate the local SQLite database with sample nights.
 *
 * Running `npm run reset-sample-data` deletes the configured database and its SQLite
 * sidecar files, then creates a sample user, device credentials, seven past
 * nights, and tonight's fake sleep session. Do not run it against data you need.
 */
import 'dotenv/config';
import { existsSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { openDb, createClock, createGardenDatabase } from './garden-database.js';
import { nightOf, addDays, nightTime, wakeAt } from '../public/shared/time-zone.js';
import { SLEEP_PROFILES } from '../public/shared/sleep-to-plant.js';

// ---------- Reset the database and create the sample user ----------
const file = process.env.DB_FILE || 'sleep.db';
for (const f of [file, `${file}-wal`, `${file}-shm`]) if (existsSync(f)) rmSync(f);

const db = openDb(file);
const garden = createGardenDatabase(db, createClock());
const TZ = process.env.TZ_NAME || 'Asia/Taipei';
const deviceToken = process.env.DEVICE_TOKEN || randomBytes(12).toString('hex');

db.prepare(`INSERT INTO users (id, name, bedtime, wake_time, timezone) VALUES (1, 'Kuan', '23:00', '07:00', ?)`).run(TZ);
db.prepare(`INSERT INTO devices (user_id, device_token, label) VALUES (1, ?, 'ESP32 dock')`).run(deviceToken);
db.prepare(`INSERT INTO devices (user_id, device_token, label, is_demo) VALUES (1, 'demo-token', 'Console commands', 1)`).run();
const user = db.prepare('SELECT * FROM users WHERE id = 1').get();

// ---------- Historical sample nights ----------
// Each tuple is [nights ago, bedtime, sleep metrics, final plant status].
const past = [
  [7, '22:40', SLEEP_PROFILES.excellent,                                              'complete'],
  [6, '23:15', SLEEP_PROFILES.standard,                                               'complete'],
  [5, '00:20', { total_sleep_min: 340, deep_pct: 13, rem_pct: 26, awakenings: 3 }, 'complete'],
  [4, '23:05', { total_sleep_min: 420, deep_pct: 21, rem_pct: 18, awakenings: 1 }, 'withered'],
  [3, '01:30', SLEEP_PROFILES.poor,                                                   'complete'],
  [2, '22:10', { total_sleep_min: 455, deep_pct: 19, rem_pct: 23, awakenings: 0 }, 'complete'],
  [1, '23:40', { total_sleep_min: 405, deep_pct: 24, rem_pct: 29, awakenings: 2 }, 'complete'],
];

// ---------- Insert historical records and today's starting session ----------
const tonight = nightOf(new Date(), TZ, user.wake_time);
const insSession = db.prepare(`INSERT INTO sleep_sessions
  (user_id, night_date, sleep_start, sleep_end, total_sleep_min, deep_pct, rem_pct, awakenings)
  VALUES (1, ?, ?, ?, ?, ?, ?, ?)`);
const insEvent = db.prepare(`INSERT INTO dock_events (user_id, device_id, event, night_date, created_at) VALUES (1, 1, ?, ?, ?)`);
let growth = 0;

for (const [ago, bed, p, ending] of past) {
  const night = addDays(tonight, -ago);
  const start = nightTime(night, bed, TZ);
  const end = new Date(start.getTime() + p.total_sleep_min * 60e3 + 25 * 60e3);
  insSession.run(night, start.toISOString(), end.toISOString(), p.total_sleep_min, p.deep_pct, p.rem_pct, p.awakenings);
  insEvent.run('dock', night, start.toISOString());
  const traits = garden.computeTraits(user, night);
  if (ending === 'complete') {
    const done = wakeAt(night, user);
    insEvent.run('undock', night, done.toISOString());
    db.prepare(`INSERT INTO plants (user_id, night_date, status, planted_at, completed_at, growth_pct, traits)
                VALUES (1, ?, 'complete', ?, ?, 100, ?)`).run(night, start.toISOString(), done.toISOString(), JSON.stringify(traits));
    growth += traits.growthBonus;
  } else {
    const pick = new Date(start.getTime() + 3.2 * 3600e3);
    insEvent.run('undock', night, pick.toISOString());
    db.prepare(`INSERT INTO plants (user_id, night_date, status, planted_at, growth_pct, traits)
                VALUES (1, ?, 'withered', ?, 38, ?)`).run(night, start.toISOString(), JSON.stringify(traits));
  }
}
db.prepare('UPDATE users SET growth_total = ? WHERE id = 1').run(growth);

// Tonight: fake numbers are ready; sleep_start is replaced by the real dock time.
const t = SLEEP_PROFILES.standard;
insSession.run(tonight, nightTime(tonight, user.bedtime, TZ).toISOString(), wakeAt(tonight, user).toISOString(),
  t.total_sleep_min, t.deep_pct, t.rem_pct, t.awakenings);

// Print the generated hardware credential once so it can be copied to secrets.h.
console.log(`Seeded ${file}: user 1 "Kuan", 7 past nights, tonight = ${tonight}`);
console.log(`ESP32 device token: ${deviceToken}   <- put this in firmware/dream_dock/secrets.h`);
