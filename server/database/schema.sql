-- Project: Bloomorrow
-- File: server/database/schema.sql
-- Purpose: Defines the SQLite tables for users, dock events, sleep sessions, and plants.
-- Timestamps are UTC ISO-8601 strings; boolean-like values are stored as 0/1.
-- The server applies this file at startup with CREATE TABLE IF NOT EXISTS.

-- User profile and current device state.
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  bedtime       TEXT    NOT NULL DEFAULT '23:00',      -- expected bedtime, local HH:MM
  wake_time     TEXT    NOT NULL DEFAULT '07:00',      -- expected wake time, local HH:MM
  timezone      TEXT    NOT NULL DEFAULT 'Asia/Taipei',
  phone_docked  INTEGER NOT NULL DEFAULT 0,            -- is the phone in the dock right now
  docked_at     TEXT,                                  -- last dock
  undocked_at   TEXT,                                  -- last pick-up
  growth_total  INTEGER NOT NULL DEFAULT 0,            -- sum of growthBonus of completed nights (%)
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ESP32 devices and the virtual device used by console commands.
CREATE TABLE IF NOT EXISTS devices (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  device_token  TEXT    NOT NULL UNIQUE,               -- shared secret sent as X-Device-Token
  label         TEXT,
  is_demo       INTEGER NOT NULL DEFAULT 0,            -- 1 = the virtual device used by console commands
  last_seen_at  TEXT
);

-- Append-only record of dock/undock events, grouped by the sleep night.
CREATE TABLE IF NOT EXISTS dock_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  device_id   INTEGER REFERENCES devices(id),
  event       TEXT    NOT NULL CHECK (event IN ('dock','undock')),
  night_date  TEXT    NOT NULL,                        -- YYYY-MM-DD of the night it belongs to
  created_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS dock_events_user_night ON dock_events (user_id, night_date);

-- One sleep-metric record per user/night; prototype metrics may be simulated.
CREATE TABLE IF NOT EXISTS sleep_sessions (            -- fake data for the prototype
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  night_date       TEXT    NOT NULL,                   -- the evening the night started, YYYY-MM-DD
  sleep_start      TEXT    NOT NULL,                   -- replaced by the real dock time when the phone is docked
  sleep_end        TEXT    NOT NULL,
  total_sleep_min  INTEGER NOT NULL,                   -- rule 01
  deep_pct         REAL    NOT NULL,                   -- rule 02
  rem_pct          REAL    NOT NULL,                   -- rule 04
  awakenings       INTEGER NOT NULL,                   -- rule 03
  source           TEXT    NOT NULL DEFAULT 'fake',
  UNIQUE (user_id, night_date)
);

-- One plant per user/night, including frozen growth and serialized derived traits.
CREATE TABLE IF NOT EXISTS plants (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  night_date    TEXT    NOT NULL,
  status        TEXT    NOT NULL DEFAULT 'growing'
                CHECK (status IN ('growing','crying','withered','complete')),
  planted_at    TEXT    NOT NULL,
  completed_at  TEXT,
  growth_pct    REAL,                                  -- frozen growth 0-100 once withered/complete
  seed          INTEGER NOT NULL DEFAULT (abs(random()) % 100000),
  traits        TEXT,                                  -- JSON from mapSleepToTraits()
  UNIQUE (user_id, night_date)
);

-- Shop items a user bought. worn = 1: shown in the garden now (one per slot, e.g. one house).
CREATE TABLE IF NOT EXISTS garden_items (
  user_id     INTEGER NOT NULL REFERENCES users(id),
  item_id     TEXT    NOT NULL,                        -- e.g. 'house/blue', see shared/shop-items.js
  price_paid  INTEGER NOT NULL DEFAULT 0,
  worn        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, item_id)
);

-- One daytime nap per user/day. day = the night_date whose flower it can give a dewdrop.
CREATE TABLE IF NOT EXISTS naps (
  user_id     INTEGER NOT NULL REFERENCES users(id),
  day         TEXT    NOT NULL,
  started_at  TEXT    NOT NULL,
  minutes     INTEGER NOT NULL,
  ended_at    TEXT,
  PRIMARY KEY (user_id, day)
);

-- Dock and Apple Health connection of each user. No row = both connected. Values: shared/connections.js.
-- The Wi-Fi password is never stored.
CREATE TABLE IF NOT EXISTS connections (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id),
  dock       TEXT NOT NULL,
  health     TEXT NOT NULL,
  dock_id    TEXT NOT NULL,
  wifi_name  TEXT NOT NULL
);

-- Morning answers of a night without a watch. Values: shared/morning-answers.js.
CREATE TABLE IF NOT EXISTS morning_answers (
  user_id     INTEGER NOT NULL REFERENCES users(id),
  night_date  TEXT    NOT NULL,
  dreams      TEXT    NOT NULL,
  waking      TEXT    NOT NULL,
  body        TEXT    NOT NULL,
  PRIMARY KEY (user_id, night_date)
);

-- Grandma's Advice written by the AI, once per night. facts = the JSON it was written from; other facts = write it again.
CREATE TABLE IF NOT EXISTS advice (
  user_id     INTEGER NOT NULL REFERENCES users(id),
  night_date  TEXT    NOT NULL,
  facts       TEXT    NOT NULL,
  line        TEXT    NOT NULL,
  PRIMARY KEY (user_id, night_date)
);
