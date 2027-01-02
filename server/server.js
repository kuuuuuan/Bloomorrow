/**
 * Project: Bloomorrow
 * File: server/server.js
 * Purpose: HTTP and real-time application server.
 *
 * Responsibilities:
 * - Serves the static browser client and JSON API routes.
 * - Authenticates ESP32 dock updates with a per-device token.
 * - Publishes user state through Socket.IO after state changes.
 * - Enables clock, dock, and reset routes for the browser console commands.
 *
 * SQLite access lives in database/garden-database.js; Grandma's AI in grandma-ai.js.
 */
import 'dotenv/config';
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { openDb, createClock, createGardenDatabase } from './database/garden-database.js';
import { GRANDMA_MODEL, grandmaAiReady, isGrandmaScene, writeGrandmaLine, writeAdvice } from './grandma-ai.js';
import { nextOccurrence } from './public/shared/time-zone.js';
import { adviceFacts } from './public/shared/sleep-advice.js';
import { WAITING } from './public/shared/morning-answers.js';

// ---------- Runtime configuration and service setup ----------
const PORT = Number(process.env.PORT || 3000);
// Console commands (garden.dock(), garden.wake()...) are on unless CONSOLE_COMMANDS=false. The old name DEMO_MODE still works.
const CONSOLE_COMMANDS = (process.env.CONSOLE_COMMANDS ?? process.env.DEMO_MODE) !== 'false';
const NFC_DOCK = process.env.NFC_DOCK_FALLBACK === 'true';  // opening ?from=nfc also counts as "docked"

const db = openDb(process.env.DB_FILE || 'sleep.db');
const clock = createClock();
const garden = createGardenDatabase(db, clock);

const app = express();
const http = createServer(app);
const io = new Server(http);
app.use(express.json({ limit: '20kb' }));
app.use(express.static('public', { extensions: ['html'] }));

// ---------- Socket.IO state delivery ----------
const userIdOf = (v) => Number(v) || 1;   // prototype: one user, ?u=1, no login yet
const push = (userId) => io.to(`user:${userId}`).emit('state', garden.getState(userId));
const pushAll = () => { for (const room of io.sockets.adapter.rooms.keys()) if (room.startsWith('user:')) push(Number(room.slice(5))); };

io.on('connection', (socket) => {
  const userId = userIdOf(socket.handshake.query.u);
  socket.join(`user:${userId}`);
  socket.emit('state', garden.getState(userId));
});

// ---------- ESP32 dock API ----------
// curl -X POST http://localhost:3000/api/dock -H "X-Device-Token: esp32-change-me" -H "Content-Type: application/json" -d '{"docked":true}'
app.post('/api/dock', (req, res) => {
  const device = garden.findDevice(req.get('X-Device-Token'));
  if (!device) return res.status(401).json({ error: 'unknown device' });
  if (typeof req.body?.docked !== 'boolean') return res.status(400).json({ error: 'body must be {"docked": true|false}' });
  garden.touchDevice(device);
  const changed = garden.applyDock(device.user_id, device.id, req.body.docked);
  push(device.user_id);                                       // also refreshes the "dock online" dot on heartbeats
  res.json({ ok: true, changed });
});

// ---------- Browser state, settings, and NFC APIs ----------
app.get('/api/plants', (req, res) => res.json(garden.allPlants(userIdOf(req.query.u))));
app.get('/api/nights', (req, res) => res.json(garden.listNights(userIdOf(req.query.u))));
app.get('/api/nights/:date', (req, res) => {
  const night = garden.getNight(userIdOf(req.query.u), req.params.date);
  night ? res.json(night) : res.status(404).json({ error: `no sleep data for ${req.params.date}` });
});

app.patch('/api/users/:id', (req, res) => {
  try {
    const user = garden.updateSettings(userIdOf(req.params.id), req.body || {});
    if (!user) return res.status(404).json({ error: 'no such user' });
    push(user.id);
    res.json(user);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/shop', (req, res) => {
  const userId = userIdOf(req.body?.u);
  try {
    garden.chooseItem(userId, req.body?.item);
    push(userId);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/grandma-day', (req, res) => {
  const userId = userIdOf(req.body?.u);
  try {
    garden.useGrandmaDay(userId);
    push(userId);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/nap', (req, res) => {
  const userId = userIdOf(req.body?.u);
  try {
    if (req.body?.end) garden.endNap(userId); else garden.startNap(userId, req.body?.minutes);
    push(userId);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// Dock and Apple Health connection. Only the result is saved; a Wi-Fi password is never sent here.
app.post('/api/setup', (req, res) => {
  const userId = userIdOf(req.body?.u);
  try {
    garden.saveSetup(userId, req.body);
    push(userId);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/morning-answers', (req, res) => {
  const userId = userIdOf(req.body?.u);
  try {
    garden.answerMorning(userId, req.body?.night, req.body?.answers);
    push(userId);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/nfc', (req, res) => {
  const userId = userIdOf(req.body?.u);
  if (!NFC_DOCK) return res.json({ ok: true, docked: false });
  const changed = garden.dockWithoutDevice(userId, true);
  push(userId);
  res.json({ ok: true, docked: true, changed });
});

app.post('/api/grandma', async (req, res) => {
  if (!isGrandmaScene(req.body?.scene)) return res.status(400).json({ error: 'unknown scene' });
  if (!grandmaAiReady) return res.json({ line: null });   // no API key: the page uses grandma-lines.json
  try {
    res.json({ line: await writeGrandmaLine(req.body) });
  } catch (e) {
    console.warn('[grandma] LLM failed:', e.message);
    res.status(502).json({ error: 'llm_failed' });
  }
});

// Grandma's Advice for one night. Body: {"night": "2026-12-20"}, or {"data": night} in mock mode, which saves the line itself.
const writing = new Map();       // the phone and the computer may ask for the same night at once: ask the AI only once
app.post('/api/advice', async (req, res) => {
  const userId = userIdOf(req.body?.u), { night, data } = req.body || {};
  let facts;
  try {
    const found = data ?? garden.getNight(userId, String(night));
    if (!found || found.session.source === WAITING) return res.status(404).json({ error: 'no advice for this night' });
    facts = adviceFacts(found);
  } catch { return res.status(400).json({ error: 'not a night' }); }
  const key = JSON.stringify(facts);
  const saved = data ? null : garden.savedAdvice(userId, night, key);
  if (saved || !grandmaAiReady) return res.json({ line: saved });      // no API key: the page uses its built-in tip
  try {
    if (!writing.has(key)) writing.set(key, writeAdvice(facts).finally(() => writing.delete(key)));
    const line = await writing.get(key);
    if (!data) garden.saveAdvice(userId, night, key, line);
    res.json({ line });
  } catch (e) {
    console.warn('[grandma] advice failed:', e.message);
    res.status(502).json({ error: 'llm_failed' });
  }
});

// ---------- Console commands that change tonight ----------
if (CONSOLE_COMMANDS) {
  app.post('/api/console/clock', (req, res) => {
    const { set, addMinutes, reset } = req.body || {};
    const tz = garden.q.user.get(userIdOf(req.body?.u))?.timezone || 'Asia/Taipei';
    if (reset) clock.offsetMs = 0;
    else if (typeof addMinutes === 'number' && addMinutes >= 0) clock.offsetMs += addMinutes * 60e3;
    else if (typeof set === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(set)) {
      clock.offsetMs = nextOccurrence(clock.now(), set, tz).getTime() - Date.now();
    } else return res.status(400).json({ error: 'use "HH:MM", minutes, or "real"' });
    garden.tick();
    pushAll();
    res.json({ ok: true });
  });
  app.post('/api/console/dock', (req, res) => {
    const userId = userIdOf(req.body?.u);
    garden.dockWithoutDevice(userId, !!req.body?.docked);
    push(userId);
    res.json({ ok: true });
  });
  app.post('/api/console/reset-tonight', (req, res) => {
    const userId = userIdOf(req.body?.u);
    garden.resetTonight(userId);
    push(userId);
    res.json({ ok: true });
  });
} else {
  app.use('/api/console', (req, res) => res.status(403).json({ error: 'console commands are off (CONSOLE_COMMANDS=false in .env)' }));
}

// ---------- Periodic lifecycle processing and HTTP startup ----------
// Crying timeouts and wake-time completion must progress even without browser clients.
setInterval(() => { garden.tick().forEach(push); }, 2000);

http.listen(PORT, () => {
  console.log(`Bloomorrow on http://localhost:${PORT}  (typed data: http://localhost:${PORT}/?data=mock)`);
  console.log(`Grandma: ${grandmaAiReady ? `OpenAI ${GRANDMA_MODEL}` : 'no OPENAI_API_KEY, using local lines'}; console commands ${CONSOLE_COMMANDS ? 'on' : 'off'}`);
});
