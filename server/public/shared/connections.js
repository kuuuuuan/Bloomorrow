/**
 * Project: Bloomorrow
 * File: server/public/shared/connections.js
 * Purpose: Whether the dock and Apple Health are connected. Both are connected unless changed.
 *
 *   dock:    on | off | fail (the next try to connect fails) | real (follow the ESP32/ESP8266 heartbeat)
 *   health:  on | off (no watch: questions in the morning) | ask (not decided yet: first start)
 *
 * The web prototype only shows these screens. Bluetooth, Wi-Fi setup, and Apple Health need the phone app.
 */
import { NO_DATA, WAITING } from './morning-answers.js';

export const CONNECTED = { dock: 'on', health: 'on', dock_id: 'BLM-4F2A', wifi_name: 'Home Wi-Fi' };
export const DOCK_ID = /^BLM-[0-9A-Z]{4}$/;
const ALLOWED = { dock: ['on', 'off', 'fail', 'real'], health: ['on', 'off', 'ask'] };

/** The saved row with a change applied. Throws on a value that is not allowed. */
export function changeSetup(saved, patch = {}) {
  const next = { ...CONNECTED, ...saved };
  for (const key of Object.keys(ALLOWED)) {
    if (patch[key] === undefined) continue;
    if (!ALLOWED[key].includes(patch[key])) throw new Error(`${key} must be one of: ${ALLOWED[key].join(', ')}`);
    next[key] = patch[key];
  }
  if (patch.dock_id !== undefined) {
    if (!DOCK_ID.test(patch.dock_id)) throw new Error('Dock ID looks like BLM-4F2A');
    next.dock_id = patch.dock_id;
  }
  if (typeof patch.wifi_name === 'string' && patch.wifi_name.trim()) next.wifi_name = patch.wifi_name.trim().slice(0, 32);
  return next;
}

/** What the screens read. */
export function setupState(saved, deviceOnline) {
  const s = { ...CONNECTED, ...saved };
  return { ...s, dockConnected: s.dock === 'real' ? !!deviceOnline : s.dock === 'on' };
}

/** A night that ended without a watch: its new sleep_sessions.source, or null to keep the watch numbers. */
export const sourceAfterNight = (saved, status) =>
  (saved?.health ?? CONNECTED.health) === 'on' ? null : status === 'complete' ? WAITING : NO_DATA;
