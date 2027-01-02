/**
 * Project: Bloomorrow
 * File: server/public/js/screens/page-navigation.js
 * Purpose: Decides which page is visible.
 *
 * start -> login -> the three tabs (home, collection, garden). connect and health open
 * over the tabs from Settings or the home button (setup-pages.js). The home tab is
 * replaced by the night page or the wake-up page while a plant needs them.
 */
import { FROM_NFC, getState } from '../data/data-source.js';
import { stopPlaying } from './short-animations.js';

const $ = (id) => document.getElementById(id);
const START_MS = 1800;
const NIGHT_STATES = ['nap', 'planting', 'growing', 'crying', 'withered'];
const MORNING_STATES = ['ask', 'replay', 'complete'];

// ---------- Small values kept on this phone ----------
export const remembered = {
  get(key) { try { return localStorage.getItem(`bloomorrow-${key}`); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(`bloomorrow-${key}`, value); } catch { /* private mode */ } },
  remove(key) { try { localStorage.removeItem(`bloomorrow-${key}`); } catch { /* private mode */ } },
};

let tab = 'start';
let waitingForPhone = false;     // Grandma said good night, the phone is not in the dock yet
let onOpen = {};
let wasCrying = false;

export const signedIn = () => remembered.get('signed-in') === 'yes';
/** Nobody has decided about Apple Health yet: log in -> connect the dock -> allow Apple Health. */
export const firstStart = () => getState()?.setup.health === 'ask';
export const waitForPhone = (on) => { waitingForPhone = on; };

/** A finished or wilted plant is shown until the person closes it once. */
const plantKey = (plant) => `${plant.id}:${plant.planted_at ?? ''}`;
export const closePlant = (plant) => { remembered.set('closed-plant', plantKey(plant)); stopPlaying(); };
export const isClosed = (plant) => remembered.get('closed-plant') === plantKey(plant);

export function goTo(name) {
  tab = name;
  onOpen[name]?.();
}

export function choosePage(screen) {
  const crying = screen.name === 'crying' || !!screen.over;      // or the nap is over
  if (crying && !wasCrying) tab = 'home';                       // the countdown must not be missed
  wasCrying = crying;
  if (tab !== 'home') return tab;
  if (screen.name === 'planting') waitingForPhone = false;
  if (NIGHT_STATES.includes(screen.name) && !(screen.name === 'withered' && isClosed(screen.plant))) return 'night';
  if (screen.name === 'replay' && screen.plant.status === 'withered') return 'night';   // played-back night that ends wilted
  if (MORNING_STATES.includes(screen.name) && !isClosed(screen.plant)) return 'wake-up';
  if (waitingForPhone && ['idle', 'remind', 'last-minute'].includes(screen.name)) return 'night';
  return 'home';
}

export function showPage(name) {
  const phone = $('phone');
  if (phone.dataset.page === name) return;
  phone.dataset.page = name;
  const current = ['night', 'wake-up'].includes(name) ? 'home' : name;      // both replace the home tab
  document.querySelectorAll('#tab-bar button').forEach((b) => (b.dataset.go === current ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  document.querySelector('meta[name=theme-color]').content = name === 'night' ? '#000000' : '#f4f1ec';
}

export function startNavigation(openHandlers) {
  onOpen = openHandlers;
  const leaveStart = () => { if (tab === 'start') goTo(signedIn() ? 'home' : 'login'); };
  if (FROM_NFC && signedIn()) leaveStart(); else setTimeout(leaveStart, START_MS);
  $('page-start').addEventListener('click', leaveStart);
  // Prototype login: opens the app without checking, saving or sending what was typed.
  $('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    $('login-password').value = '';
    remembered.set('signed-in', 'yes');
    goTo(firstStart() ? 'connect' : 'home');
  });
  $('btn-logo').addEventListener('click', () => goTo('home'));
  document.querySelectorAll('#tab-bar button').forEach((b) => b.addEventListener('click', () => goTo(b.dataset.go)));
}
