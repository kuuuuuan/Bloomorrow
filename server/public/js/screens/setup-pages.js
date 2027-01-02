/**
 * Project: Bloomorrow
 * File: server/public/js/screens/setup-pages.js
 * Purpose: Connecting the phone dock, and the Apple Health permission.
 *
 * Both are shown, not real: a web page cannot do Bluetooth setup on an iPhone or read
 * Apple Health. Only the result is saved. The Wi-Fi password never leaves this form.
 */
import { source, getState } from '../data/data-source.js';
import { DOCK_ID } from '../../shared/connections.js';
import { goTo, firstStart, remembered } from './page-navigation.js';
import { showMessage } from './short-message.js';

const $ = (id) => document.getElementById(id);
const connect = $('page-connect'), health = $('page-health');
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const SEARCH_MS = 1800, PROGRESS_MS = 1000;

const TITLES = {
  guide: 'Connect Your Dock', form: 'Dock Settings', working: 'Connecting...', done: 'Dock Connected', failed: 'Could Not Connect',
  ask: 'Sleep Data', on: 'Apple Health', off: 'Without a Watch',
};
let visit = 0;                   // a timer of an earlier step must not change the page

function setStep(page, step) {
  visit++;
  page.dataset.step = step;
  page.scrollTop = 0;
  page.querySelector('h1').textContent = TITLES[step];
  if (step === 'form') searchForDock();
  if (page === health) $('health-from').src = `images/icons/${step === 'off' ? 'answers' : 'health'}.svg`;
}

async function save(patch) {
  try { await source.saveSetup(patch); return true; } catch (e) { showMessage(e.message); return false; }
}

// ---------- First start: log in -> dock -> Apple Health -> home ----------
let lastHealth;
export function watchForFirstStart({ health: now }) {
  if (now === 'ask' && lastHealth !== 'ask') {
    remembered.remove('signed-in');
    if (lastHealth !== undefined) goTo('login');
  }
  lastHealth = now;
}

// ---------- Open the two pages ----------
export function showConnectPage() { setStep(connect, getState()?.setup.dockConnected ? 'done' : 'guide'); fillFacts(); }
export function showHealthPage() {
  $('health-sheet').hidden = true;
  setStep(health, { on: 'on', off: 'off' }[getState()?.setup.health] ?? 'ask');
}
const leave = (page) => { visit++; goTo(page === connect && firstStart() ? 'health' : 'home'); };

for (const page of [connect, health]) {
  page.querySelectorAll('[data-leave]').forEach((b) => b.addEventListener('click', () => leave(page)));
  page.querySelectorAll('[data-step-to]').forEach((b) => b.addEventListener('click', () => setStep(page, b.dataset.stepTo)));
}
connect.querySelector('.back').addEventListener('click', () => (['form', 'working', 'failed'].includes(connect.dataset.step) ? setStep(connect, 'guide') : goTo('home')));
health.querySelector('.back').addEventListener('click', () => goTo(firstStart() ? 'connect' : 'home'));

// ---------- Dock ----------
function fillFacts() {
  const { dock_id, wifi_name } = getState()?.setup ?? {};
  $('done-id').textContent = dock_id;
  $('done-wifi').textContent = wifi_name;
}

async function searchForDock() {
  const { dock_id, wifi_name } = getState().setup;
  $('nearby').classList.remove('found');
  $('nearby-name').textContent = 'Looking...';
  $('nearby-text').textContent = 'Searching for docks over Bluetooth';
  $('wifi-name').value ||= wifi_name;
  const mine = visit;
  await wait(SEARCH_MS);
  if (mine !== visit) return;
  $('nearby').classList.add('found');
  $('nearby-name').textContent = 'Dock found';
  $('nearby-text').textContent = `Bloomorrow Dock ${dock_id}`;
  $('dock-id').value ||= dock_id;
}

$('dock-id').addEventListener('input', () => $('dock-id').setCustomValidity(''));
$('connect-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = $('dock-id').value.trim().toUpperCase();
  if (!DOCK_ID.test(id)) {
    $('dock-id').setCustomValidity('The dock ID looks like BLM-4F2A');
    return $('dock-id').reportValidity();
  }
  $('wifi-password').value = '';
  connectDock(id, $('wifi-name').value);
});

async function connectDock(dock_id, wifi_name) {
  setStep(connect, 'working');
  const fails = getState().setup.dock === 'fail';
  const steps = [...$('connect-progress').children];
  steps.forEach((li) => li.classList.remove('ready'));
  const mine = visit;
  for (const li of steps.slice(0, fails ? 2 : steps.length)) {
    await wait(PROGRESS_MS);
    if (mine !== visit) return;
    li.classList.add('ready');
  }
  await wait(PROGRESS_MS);
  if (mine !== visit) return;
  const saved = await save(fails ? { dock: 'off' } : { dock: 'on', dock_id, wifi_name });
  if (mine !== visit) return;
  $('done-id').textContent = dock_id;
  $('done-wifi').textContent = wifi_name;
  setStep(connect, saved && !fails ? 'done' : 'failed');
}

// ---------- Apple Health ----------
async function chooseHealth(value) {
  const first = firstStart();
  $('health-sheet').hidden = true;
  if (!await save({ health: value })) return;
  if (first && value === 'on') { showMessage('Apple Health connected'); return goTo('home'); }
  setStep(health, value);
}
$('health-ask').addEventListener('click', () => {
  $('health-sleep').checked = false;
  $('health-allow').disabled = true;
  $('health-sheet').hidden = false;
});
$('health-sleep').addEventListener('change', () => { $('health-allow').disabled = !$('health-sleep').checked; });
$('health-allow').addEventListener('click', () => chooseHealth('on'));
for (const id of ['health-deny', 'health-none', 'health-stop']) $(id).addEventListener('click', () => chooseHealth('off'));
