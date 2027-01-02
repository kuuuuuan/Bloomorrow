/**
 * Project: Bloomorrow
 * File: server/public/js/screens/home-page.js
 * Purpose: Home page: the garden picture, the sleep schedule, and Start Sleep.
 */
import { source, getState } from '../data/data-source.js';
import { addDays, hhmmToMin, minToHHMM } from '../../shared/time-zone.js';
import { startSleep, chat, offerGrandmaDay } from './grandma-dialog.js';
import { plantingTime } from '../../shared/plant-lifecycle.js';
import { canNap } from '../../shared/nap-rules.js';
import { showMessage } from './short-message.js';
import { goTo } from './page-navigation.js';

const $ = (id) => document.getElementById(id);

// ---------- Display and calculate bedtime values ----------
/** "23:00" -> "11:00 PM" */
export function clock12(hhmm) {
  const m = hhmmToMin(hhmm), h = Math.floor(m / 60);
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Nights in a row with a finished plant, counted back from tonight or last night. */
function streakLength(plants, tonight) {
  const bloomed = new Set(plants.filter((p) => p.status === 'complete').map((p) => p.night_date));
  let day = bloomed.has(tonight) ? tonight : addDays(tonight, -1), n = 0;
  for (; bloomed.has(day); day = addDays(day, -1)) n++;
  return n;
}

let streakFor = '';

// ---------- Refresh the home screen from the latest state ----------
export function updateHomePage({ user, night, plant, look, setup }) {
  $('btn-dock').hidden = setup.dockConnected;
  const mode = look.grandmaDays.includes(night) ? 'grandma' : 'regular';
  document.querySelectorAll('.mode').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  $('home-bed').textContent = clock12(user.bedtime);
  $('home-wake').textContent = clock12(user.wake_time);
  const key = `${night}:${plant?.id}:${plant?.status}`;
  if (key === streakFor) return;
  streakFor = key;
  source.getPlants().then((plants) => {
    const n = streakLength(plants, night);
    $('streak').textContent = `${n} night streak`;
    $('streak').hidden = n === 0;
  }).catch(() => { streakFor = ''; });
}

// ---------- Connect home controls to dialogue and settings actions ----------
const SLEEP_BUTTON = { nap: 'Take a Nap', day: 'Not Bedtime Yet', early: 'Go to Bed Early', open: 'Go to Sleep', closed: 'See You Tomorrow' };

/** Every frame: the big button says what it does at this time of day. */
export function updateSleepButton({ user, night, plant, look, nap }, now) {
  const time = plant ? 'closed' : canNap(now, user, nap) ? 'nap' : plantingTime(now, user, look.grandmaDays.includes(night));
  const label = SLEEP_BUTTON[time];
  if ($('start-sleep').textContent !== label) $('start-sleep').textContent = label;
}

$('start-sleep').addEventListener('click', startSleep);
$('home-scene').addEventListener('click', chat);
$('btn-dock').addEventListener('click', () => goTo('connect'));
document.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', async () => {
  const user = getState()?.user;
  if (!user) return;
  const field = b.dataset.step;
  try { await source.saveSettings({ [field]: minToHHMM(hhmmToMin(user[field]) + Number(b.dataset.min)) }); } catch (e) { showMessage(e.message); }
}));

document.querySelector('[data-mode="grandma"]').addEventListener('click', () => {
  const { look, night } = getState();
  if (look.grandmaDays.includes(night)) showMessage('Tonight is Grandma Day'); else offerGrandmaDay();
});
