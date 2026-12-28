/**
 * Project: Bloomorrow
 * File: server/public/js/data/data-source.js
 * Purpose: The single place the page gets its data from. Two sources, same functions:
 *
 *   /              database-source.js   SQLite through the Node server
 *   /?data=mock    mock-source.js       numbers typed in the browser console
 *
 * Both push a "state" snapshot; screens never need to know which one is active.
 */
import { createDatabaseSource } from './database-source.js';
import { createMockSource } from './mock-source.js';

// ---------- Select the user, data mode, and optional demo features ----------
const params = new URLSearchParams(location.search);
export const USER_ID = Number(params.get('u')) || 1;
export const DATA_MODE = params.get('data') === 'mock' ? 'mock' : 'database';
export const DEMO = DATA_MODE === 'mock' || params.has('demo');   // 30 seconds stand for 5 minutes
export const FROM_NFC = params.get('from') === 'nfc';

let state = null;
let skewMs = 0;                       // data-source clock - browser clock (includes fast-forwarding)
const stateListeners = new Set();
const connectionListeners = new Set();

// ---------- Expose the current snapshot and subscription helpers ----------
export const getState = () => state;
export const now = () => new Date(Date.now() + skewMs);
export const onState = (fn) => { stateListeners.add(fn); if (state) fn(state); };
export const onConnection = (fn) => connectionListeners.add(fn);

const createSource = DATA_MODE === 'mock' ? createMockSource : createDatabaseSource;

// ---------- Publish source snapshots to registered screen listeners ----------
export const source = createSource({
  userId: USER_ID,
  onState(s) {
    state = s;
    skewMs = Date.parse(s.serverNow) - Date.now();
    stateListeners.forEach((fn) => fn(s));
  },
  onConnection: (ok) => connectionListeners.forEach((fn) => fn(ok)),
});
