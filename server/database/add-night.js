/**
 * Project: Bloomorrow
 * File: server/database/add-night.js
 * Purpose: Add one past night (sleep data + plant) to the SQLite database.
 *
 *   node database/add-night.js DATE BEDTIME HOURS DEEP% REM% WAKEUPS [withered]
 *   node database/add-night.js 2026-12-10 23:20 7.5 22 26 1
 *
 * Nothing is overwritten: a night that already exists is refused.
 */
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { openDb, createClock, createGardenDatabase } from './garden-database.js';
import { nightOf, nightTime } from '../public/shared/time-zone.js';

const USER_ID = 1;
const stop = (message) => { console.error(message); process.exit(1); };

// ---------- Parse and validate the command-line arguments ----------
const [date, bedtime, ...rest] = process.argv.slice(2);
const [hours, deep, rem, wakeups] = rest.slice(0, 4).map(Number);
const status = rest[4] ?? 'complete';
const inRange = (n, min, max) => n >= min && n <= max;           // false for NaN too
const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') && new Date(`${date}T00:00Z`).toJSON()?.startsWith(date);
if (!validDate || !/^([01]\d|2[0-3]):[0-5]\d$/.test(bedtime ?? '')
  || !inRange(hours, 0.5, 16) || !inRange(deep, 0, 100) || !inRange(rem, 0, 100) || deep + rem > 100
  || !inRange(wakeups, 0, 50) || !['complete', 'withered'].includes(status)) {
  stop('Usage:   node database/add-night.js DATE BEDTIME HOURS DEEP% REM% WAKEUPS [withered]\nExample: node database/add-night.js 2026-12-10 23:20 7.5 22 26 1');
}

// ---------- Validate existing records and insert the requested night ----------
const file = process.env.DB_FILE || 'sleep.db';
if (!existsSync(file)) stop(`${file} not found. Run this inside the server folder, or run "npm run reset-sample-data" first.`);
const db = openDb(file);
const garden = createGardenDatabase(db, createClock());
const user = garden.q.user.get(USER_ID);
if (!user) stop('No user in the database. Run "npm run reset-sample-data" first.');
if (date >= nightOf(new Date(), user.timezone, user.wake_time)) stop('Only past nights can be added.');
if (garden.q.session.get(USER_ID, date) || garden.q.plant.get(USER_ID, date)) stop(`${date} already has data. Edit it in DB Browser for SQLite.`);

const start = nightTime(date, bedtime, user.timezone);
const minutes = Math.round(hours * 60);
const end = new Date(start.getTime() + (minutes + 25) * 60e3).toISOString();      // 25 min awake in bed, like the sample data
db.transaction(() => {
  db.prepare(`INSERT INTO sleep_sessions (user_id, night_date, sleep_start, sleep_end, total_sleep_min, deep_pct, rem_pct, awakenings, source)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'typed')`).run(USER_ID, date, start.toISOString(), end, minutes, deep, rem, Math.round(wakeups));
  const traits = garden.computeTraits(user, date);
  const done = status === 'complete';
  db.prepare('INSERT INTO plants (user_id, night_date, status, planted_at, completed_at, growth_pct, traits) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(USER_ID, date, status, start.toISOString(), done ? end : null, done ? 100 : 40, JSON.stringify(traits));
  if (done) db.prepare('UPDATE users SET growth_total = growth_total + ? WHERE id = ?').run(traits.growthBonus, USER_ID);
})();
db.close();
console.log(`Added ${date}. Reload the page, or type garden.fetchNight("${date}") in the browser console.`);
