/**
 * Project: Bloomorrow
 * File: server/public/js/screens/wake-up-page.js
 * Purpose: Wake-up page: replays last night's growth, then shows the finished flower.
 */
import { source } from '../data/data-source.js';
import { drawPlant } from '../drawing/draw-plant.js';
import { fitPixelCanvas } from '../drawing/pixel-tools.js';
import { SPECIES, speciesOf } from '../../shared/sleep-to-plant.js';
import { WAITING, ANSWERED, QUESTIONS } from '../../shared/morning-answers.js';
import { showMessage } from './short-message.js';
import { localHHMM } from '../../shared/time-zone.js';
import { clock12 } from './home-page.js';
import { closePlant } from './page-navigation.js';
import { morningCheck } from './grandma-dialog.js';
import { replayGrowth } from './short-animations.js';

const $ = (id) => document.getElementById(id);
const canvas = fitPixelCanvas($('wake-plant'), { width: 104, height: 118 });
const steps = document.querySelectorAll('#wake-steps > *');

let shown = null;
let shownState = '';
let frame = 0;

// ---------- Identify first blooms in the collection ----------
/** NEW! when this is the first finished flower of its species. */
async function markNew(plant, species, night) {
  const seen = (await source.getPlants()).some((p) => p.status === 'complete' && p.id !== plant.id && p.sleep_source !== WAITING && p.night_date < night && speciesOf(p.traits) === species);
  if (shown?.id === plant.id) $('wake-new').hidden = seen;
}

// ---------- Draw the growth replay and completion summary ----------
export function drawWakeUpPage(screen, state, now) {
  const { plant, t } = screen;
  const species = speciesOf(plant.traits);
  const done = screen.name === 'complete';
  const asking = screen.name === 'ask';
  if (asking && (shown?.id !== plant.id || shownState !== 'ask')) resetQuestions();
  if (!asking && (shown?.id !== plant.id || shownState === 'ask')) {
    $('wake-new').hidden = true;
    markNew(plant, species, screen.date ?? state.night).catch(() => {});
  }
  shown = plant;
  shownState = screen.name;
  $('wake-flower').src = `images/flowers/small/${species}.png`;
  $('page-wake-up').dataset.state = screen.name;
  $('wake-title').textContent = done || asking ? 'Good Morning!' : plant.sleep_source === ANSWERED ? 'Your sprout is growing...' : 'While you slept...';
  $('wake-sub').textContent = asking ? 'Your sprout is waiting.\nTell Grandma how you slept.' : done ? `Your ${SPECIES[species].name.toLowerCase()} bloomed overnight${plant.traits.dew ? ',\nwith a dewdrop from your nap' : ''}` : `${Math.round(t * 100)}% grown`;
  document.querySelector('#wake-clock span').textContent = clock12(screen.clock ?? localHHMM(now, state.user.timezone)).replace(/^0/, '');
  steps.forEach((el, i) => el.classList.toggle('reached', t >= [0, 0.1, 0.2, 0.5, 0.8][i]));
  const { ctx, width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  drawPlant(ctx, width / 2, height - 6, plant.traits, t, { frame: frame++, soil: true });
}

// ---------- Morning questions for a night without a watch ----------
const form = $('morning-form');
const answers = () => Object.fromEntries(new FormData(form));
function resetQuestions() { form.reset(); $('grow-flower').disabled = true; }

for (const [key, { ask, options }] of Object.entries(QUESTIONS)) {
  const menu = Object.keys(options).length > 3;              // a long list becomes a menu
  const choices = Object.entries(options);
  const field = document.createElement(menu ? 'label' : 'fieldset');
  field.innerHTML = menu                                      // only our own texts go in
    ? `<span>${ask}</span><select name="${key}"><option value="" disabled selected>Choose one</option>${choices.map(([v, [label]]) => `<option value="${v}">${label}</option>`).join('')}</select>`
    : `<legend>${ask}</legend><div>${choices.map(([v, [label]]) => `<label><input type="radio" name="${key}" value="${v}"><span>${label}</span></label>`).join('')}</div>`;
  $('morning-questions').append(field);
}
form.addEventListener('change', () => { $('grow-flower').disabled = !Object.keys(QUESTIONS).every((k) => answers()[k]); });
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('grow-flower').disabled = true;
  try { await source.answerMorning(shown.night_date, answers()); } catch (err) { showMessage(err.message); $('grow-flower').disabled = false; }
});

// ---------- Connect the flower and garden actions ----------
$('add-to-garden').addEventListener('click', () => { const { traits, sleep_source } = shown; closePlant(shown); morningCheck(traits, sleep_source === ANSWERED); });
$('wake-picture').addEventListener('click', () => { if (shown && shownState !== 'ask') replayGrowth(shown.id); });
