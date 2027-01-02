/**
 * Project: Bloomorrow
 * File: server/database/garden-database.js
 * Purpose: SQLite persistence and sleep-garden domain logic.
 *
 * This module owns schema initialization, dock transitions, sleep-session and
 * plant records, growth completion, user settings, and console-command helpers. server.js
 * delegates its state changes here and is responsible only for transport.
 */
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addDays, bedtimeAt, wakeAt, localMinOfDay, hhmmToMin } from '../public/shared/time-zone.js';
import { mapSleepToTraits, randomSleepProfile } from '../public/shared/sleep-to-plant.js';
import { gardenLook, priceToPay, slotOf, grandmaDayId, grandmaDayPrice } from '../public/shared/shop-items.js';
import { CRY_SECONDS, currentNight, plantingTime, statusAfterDock, changesAfterTime } from '../public/shared/plant-lifecycle.js';
import { checkNap, napDew, napRunning } from '../public/shared/nap-rules.js';
import { changeSetup, setupState, sourceAfterNight } from '../public/shared/connections.js';
import { WAITING, fromHealth, sleepFromAnswers } from '../public/shared/morning-answers.js';

// ---------- Database setup and shared domain constants ----------
export const DEVICE_ONLINE_MS = 150e3;    // heartbeat every 60 s -> online if seen in the last 2.5 min

export function openDb(file) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(readFileSync(fileURLToPath(new URL('./schema.sql', import.meta.url)), 'utf8'));
  return db;
}

/** A clock that console commands can shift, so a whole night can be shown in two minutes. */
export function createClock() {
  return {
    offsetMs: 0,
    now() { return new Date(Date.now() + this.offsetMs); },
  };
}

export function createGardenDatabase(db, clock) {
  // sleep_source tells the screens when a plant still waits for the morning answers.
  const PLANTS = `SELECT p.*, s.source AS sleep_source FROM plants p
                  LEFT JOIN sleep_sessions s ON s.user_id = p.user_id AND s.night_date = p.night_date`;
  // Reuse prepared statements for the most frequent entity lookups and writes.
  const q = {
    user:        db.prepare('SELECT * FROM users WHERE id = ?'),
    device:      db.prepare('SELECT * FROM devices WHERE device_token = ?'),
    consoleDevice:  db.prepare('SELECT * FROM devices WHERE user_id = ? AND is_demo = 1'),
    realDevice:  db.prepare('SELECT * FROM devices WHERE user_id = ? AND is_demo = 0 ORDER BY last_seen_at DESC LIMIT 1'),
    seen:        db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?'),
    plant:       db.prepare(`${PLANTS} WHERE p.user_id = ? AND p.night_date = ?`),
    nap:         db.prepare('SELECT * FROM naps WHERE user_id = ? AND day = ?'),
    session:     db.prepare('SELECT * FROM sleep_sessions WHERE user_id = ? AND night_date = ?'),
    setup:       db.prepare('SELECT * FROM connections WHERE user_id = ?'),
    answers:     db.prepare('SELECT dreams, waking, body FROM morning_answers WHERE user_id = ? AND night_date = ?'),
    advice:      db.prepare('SELECT facts, line FROM advice WHERE user_id = ? AND night_date = ?'),
    saveAdvice:  db.prepare('INSERT OR REPLACE INTO advice (user_id, night_date, facts, line) VALUES (?, ?, ?, ?)'),
    source:      db.prepare('UPDATE sleep_sessions SET source = ? WHERE user_id = ? AND night_date = ?'),
    bonus:       db.prepare('UPDATE users SET growth_total = MAX(0, growth_total + ?) WHERE id = ?'),
    firstDock:   db.prepare(`SELECT created_at FROM dock_events WHERE user_id = ? AND night_date = ? AND event = 'dock'
                             ORDER BY created_at LIMIT 1`),
    event:       db.prepare('INSERT INTO dock_events (user_id, device_id, event, night_date, created_at) VALUES (?, ?, ?, ?, ?)'),
  };

  const iso = (d) => d.toISOString();
  const parse = (p) => p && { ...p, traits: p.traits ? JSON.parse(p.traits) : null };

  const nightNow = (user) => currentNight(clock.now(), user, (night) => q.plant.get(user.id, night));

  // ---------- Sleep-session and trait derivation ----------
  function ensureSession(user, night) {
    let s = q.session.get(user.id, night);
    if (!s) {
      const p = randomSleepProfile();
      db.prepare(`INSERT INTO sleep_sessions (user_id, night_date, sleep_start, sleep_end, total_sleep_min, deep_pct, rem_pct, awakenings, source)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'fake-auto')`)
        .run(user.id, night, iso(bedtimeAt(night, user)), iso(wakeAt(night, user)),
             p.total_sleep_min, p.deep_pct, p.rem_pct, p.awakenings);
      s = q.session.get(user.id, night);
    }
    return s;
  }

  /** Bedtimes (local minute of day) of the 7 nights ending with `night`: real dock time first, fake session as fallback. */
  function last7Bedtimes(user, night) {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const n = addDays(night, -i);
      const dock = q.firstDock.get(user.id, n)?.created_at ?? q.session.get(user.id, n)?.sleep_start;
      if (dock) out.push(localMinOfDay(new Date(dock), user.timezone));
    }
    return out;
  }

  function computeTraits(user, night) {
    const s = q.session.get(user.id, night);
    const start = new Date(s.sleep_start);
    
    return { ...mapSleepToTraits(s, localMinOfDay(start, user.timezone), last7Bedtimes(user, night)), dew: napDew(q.nap.get(user.id, night)) };
  }

  // ---------- Dock lifecycle ----------
  /** Phone put in (docked = true) or taken out of the dock. Returns true if anything changed. */
  function applyDock(userId, deviceId, docked) {
    tick();                                                        // finish what is already over
    const now = clock.now();
    const user = q.user.get(userId);
    if (!user) throw new Error('no such user');
    const night = nightNow(user);
    const time = plantingTime(now, user, getLook(userId).grandmaDays.includes(night));
    if (!!user.phone_docked === docked) {                          // heartbeat / duplicate
      // Phone left in the dock since last night: plant tonight's seed once bedtime arrives.
      if (!(docked && time === 'open' && !q.plant.get(user.id, night))) return false;
    }

    db.transaction(() => {
      db.prepare(`UPDATE users SET phone_docked = ?, ${docked ? 'docked_at' : 'undocked_at'} = ? WHERE id = ?`)
        .run(docked ? 1 : 0, iso(now), user.id);
      q.event.run(user.id, deviceId, docked ? 'dock' : 'undock', night, iso(now));

      if (!docked) endNap(user.id);                                // picked up: the nap is over
      const plant = q.plant.get(user.id, night);
      if (docked) {
        if (!plant && ['early', 'open'].includes(time)) {
          ensureSession(user, night);
          // Rule 08 uses the real moment the phone was docked.
          db.prepare('UPDATE sleep_sessions SET sleep_start = ? WHERE user_id = ? AND night_date = ?')
            .run(iso(now), user.id, night);
          const traits = computeTraits(user, night);
          db.prepare('INSERT INTO plants (user_id, night_date, planted_at, traits) VALUES (?, ?, ?, ?)')
            .run(user.id, night, iso(now), JSON.stringify(traits));
        }
      }
      if (plant) db.prepare('UPDATE plants SET status = ? WHERE id = ?').run(statusAfterDock(plant.status, docked), plant.id);
    })();
    tick();                                                        // picked up after the wake-up time: finished
    return true;
  }

  // ---------- Time-driven plant lifecycle and client state ----------
  /** Runs every 2 s: crying > 3 min -> withered; picked up past wake time -> complete. Returns user ids that changed. */
  function tick() {
    const now = clock.now();
    const changed = new Set();
    const rows = db.prepare(`SELECT p.*, u.undocked_at, u.wake_time, u.bedtime, u.timezone
                             FROM plants p JOIN users u ON u.id = p.user_id
                             WHERE p.status IN ('growing','crying')`).all();
    for (const p of rows) {
      const next = changesAfterTime(p, p, now);
      if (!next) continue;
      db.transaction(() => {
        db.prepare('UPDATE plants SET status = ?, growth_pct = ?, completed_at = ? WHERE id = ?')
          .run(next.status, next.growth_pct, next.completed_at, p.id);
        const noWatch = sourceAfterNight(q.setup.get(p.user_id), next.status);
        if (noWatch) q.source.run(noWatch, p.user_id, p.night_date);
        // Without a watch the bonus is added together with the morning answers.
        if (next.status === 'complete' && !noWatch) q.bonus.run(JSON.parse(p.traits || '{}').growthBonus ?? 0, p.user_id);
      })();
      changed.add(p.user_id);
    }
    return [...changed];
  }

  function getState(userId) {
    const now = clock.now();
    const user = q.user.get(userId);
    if (!user) return null;
    const night = nightNow(user);
    const dev = q.realDevice.get(userId);
    const online = !!dev?.last_seen_at && Date.now() - Date.parse(dev.last_seen_at) < DEVICE_ONLINE_MS;
    const garden = db.prepare(`${PLANTS} WHERE p.user_id = ? AND p.night_date < ?
                               ORDER BY p.night_date DESC LIMIT 2`).all(userId, night).map(parse);
    return {
      user,
      night,
      plant: parse(q.plant.get(userId, night)) ?? null,
      session: q.session.get(userId, night) ?? null,
      nap: q.nap.get(userId, night) ?? null,
      garden,
      device: dev ? {
        label: dev.label,
        lastSeenAt: dev.last_seen_at,
        online,
      } : null,
      setup: setupState(q.setup.get(userId), online),
      serverNow: iso(now),
      clockOffsetMs: clock.offsetMs,
      cryingSeconds: CRY_SECONDS,
      look: getLook(userId),
    };
  }

  // ---------- Coins and shop ----------
  function getLook(userId) {
    return gardenLook(allPlants(userId), db.prepare('SELECT * FROM garden_items WHERE user_id = ?').all(userId));
  }

  /** Buy an item (when it is not owned yet) and show it in the garden. */
  function chooseItem(userId, itemId) {
    db.transaction(() => {
      const price = priceToPay(getLook(userId), itemId);
      db.prepare('UPDATE garden_items SET worn = 0 WHERE user_id = ? AND item_id LIKE ?').run(userId, `${slotOf(itemId)}/%`);
      db.prepare(`INSERT INTO garden_items (user_id, item_id, price_paid, worn) VALUES (?, ?, ?, 1)
                  ON CONFLICT (user_id, item_id) DO UPDATE SET worn = 1`).run(userId, itemId, price);
    })();
  }

  function useGrandmaDay(userId) {
     const now = clock.now(), user = q.user.get(userId), night = nightNow(user);
     const price = grandmaDayPrice({ look: getLook(userId), night, plant: q.plant.get(userId, night), now, user });
     db.prepare('INSERT INTO garden_items (user_id, item_id, price_paid) VALUES (?, ?, ?)').run(userId, grandmaDayId(night), price);
  }

  // ---------- Daytime nap ----------
  function startNap(userId, minutes) {
    const now = clock.now(), user = q.user.get(userId), day = nightNow(user);
    checkNap(minutes, { now, user, nap: q.nap.get(userId, day) });
    db.prepare('INSERT INTO naps (user_id, day, started_at, minutes) VALUES (?, ?, ?, ?)').run(userId, day, iso(now), minutes);
  }

  function endNap(userId) {
    const now = clock.now(), nap = q.nap.get(userId, nightNow(q.user.get(userId)));
    if (napRunning(nap, now)) db.prepare('UPDATE naps SET ended_at = ? WHERE user_id = ? AND day = ?').run(iso(now), userId, nap.day);
  }

  // ---------- Connections and mornings without a watch ----------
  function saveSetup(userId, patch) {
    const s = changeSetup(q.setup.get(userId), patch);
    db.prepare('INSERT OR REPLACE INTO connections (user_id, dock, health, dock_id, wifi_name) VALUES (?, ?, ?, ?, ?)')
      .run(userId, s.dock, s.health, s.dock_id, s.wifi_name);
  }

  /** The answers decide how the waiting sprout grows. */
  function answerMorning(userId, night, answers) {
    const user = q.user.get(userId), plant = q.plant.get(userId, night);
    if (plant?.status !== 'complete' || plant.sleep_source !== WAITING) throw new Error('No sprout is waiting for answers');
    const s = sleepFromAnswers(answers, plant, user);
    db.transaction(() => {
      db.prepare('INSERT OR REPLACE INTO morning_answers (user_id, night_date, dreams, waking, body) VALUES (?, ?, ?, ?, ?)')
        .run(userId, night, answers.dreams, answers.waking, answers.body);
      db.prepare(`UPDATE sleep_sessions SET sleep_end = ?, total_sleep_min = ?, deep_pct = ?, rem_pct = ?, awakenings = ?, source = ?
                  WHERE user_id = ? AND night_date = ?`)
        .run(s.sleep_end, s.total_sleep_min, s.deep_pct, s.rem_pct, s.awakenings, s.source, userId, night);
      const traits = computeTraits(user, night);
      db.prepare('UPDATE plants SET traits = ? WHERE id = ?').run(JSON.stringify(traits), plant.id);
      q.bonus.run(traits.growthBonus, userId);
    })();
  }

  function allPlants(userId) {
    return db.prepare(`${PLANTS} WHERE p.user_id = ? ORDER BY p.night_date DESC`).all(userId).map(parse);
  }

  // ---------- Past nights for the console commands ----------
  /** Every night that has sleep data, newest first. */
  function listNights(userId) {
    return db.prepare(`SELECT s.night_date, s.total_sleep_min, s.deep_pct, s.rem_pct, s.awakenings, s.source, p.status AS plant
                       FROM sleep_sessions s LEFT JOIN plants p ON p.user_id = s.user_id AND p.night_date = s.night_date
                       WHERE s.user_id = ? ORDER BY s.night_date DESC`).all(userId);
  }

  /** One night, read only. Traits are recalculated, so edits made directly in SQL show up at once. */
  function getNight(userId, night) {
    const user = q.user.get(userId);
    const session = user && q.session.get(userId, night);
    if (!session) return null;
    const plant = q.plant.get(userId, night);
    return {
      night_date: night, session, answers: q.answers.get(userId, night) ?? null, traits: computeTraits(user, night),
      status: plant?.status === 'withered' ? 'withered' : 'complete', growth_pct: plant?.growth_pct ?? 100,
    };
  }

  // ---------- Grandma's Advice ----------
  /** The saved AI line of a night, or null when there is none or the night changed since. */
  function savedAdvice(userId, night, facts) {
    const row = q.advice.get(userId, night);
    return row?.facts === facts ? row.line : null;
  }

  // ---------- User-facing reads and settings ----------
  function updateSettings(userId, { bedtime, wake_time, name }) {
    const ok = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
    const user = q.user.get(userId);
    if (!user) return null;
    if (bedtime !== undefined && !ok(bedtime)) throw new Error('bedtime must be HH:MM');
    if (wake_time !== undefined && !ok(wake_time)) throw new Error('wake_time must be HH:MM');
    const b = bedtime ?? user.bedtime, w = wake_time ?? user.wake_time;
    if (hhmmToMin(b) === hhmmToMin(w)) throw new Error('bedtime and wake time must differ');
    db.prepare('UPDATE users SET bedtime = ?, wake_time = ?, name = ? WHERE id = ?')
      .run(b, w, typeof name === 'string' && name.trim() ? name.trim().slice(0, 24) : user.name, userId);
    return q.user.get(userId);
  }

  // ---------- Dock and reset without hardware (console commands, NFC) ----------
  function dockWithoutDevice(userId, docked) {
    const dev = q.consoleDevice.get(userId);
    if (dev) q.seen.run(iso(clock.now()), dev.id);
    return applyDock(userId, dev?.id ?? null, docked);
  }

  /** Remove tonight's plant and dock events so the night can start over. */
  function resetTonight(userId) {
    const user = q.user.get(userId);
    const night = nightNow(user);
    db.transaction(() => {
      const plant = q.plant.get(user.id, night);
      if (plant?.status === 'complete' && plant.sleep_source !== WAITING) q.bonus.run(-(JSON.parse(plant.traits || '{}').growthBonus ?? 0), user.id);
      if (!fromHealth(q.session.get(user.id, night))) db.prepare('DELETE FROM sleep_sessions WHERE user_id = ? AND night_date = ?').run(user.id, night);
      db.prepare('DELETE FROM morning_answers WHERE user_id = ? AND night_date = ?').run(user.id, night);
      db.prepare('DELETE FROM plants WHERE user_id = ? AND night_date = ?').run(user.id, night);
      db.prepare('DELETE FROM dock_events WHERE user_id = ? AND night_date = ?').run(user.id, night);
      db.prepare('DELETE FROM garden_items WHERE user_id = ? AND item_id = ?').run(user.id, grandmaDayId(night));
      db.prepare('DELETE FROM naps WHERE user_id = ? AND day = ?').run(user.id, night);
      db.prepare('UPDATE users SET phone_docked = 0 WHERE id = ?').run(user.id);
    })();
  }

  return {
    q, applyDock, tick, getState, allPlants, updateSettings, computeTraits,
    dockWithoutDevice, resetTonight, listNights, getNight, chooseItem, useGrandmaDay, startNap, endNap, saveSetup, answerMorning, savedAdvice,
    saveAdvice: (userId, night, facts, line) => q.saveAdvice.run(userId, night, facts, line),
    touchDevice: (dev) => q.seen.run(iso(new Date()), dev.id),
    findDevice: (token) => (token ? q.device.get(token) : undefined),
  };
}
