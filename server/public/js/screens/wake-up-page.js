/**
 * Project: Bloomorrow
 * File: server/public/js/screens/wake-up-page.js
 * Purpose: Wake-up page: replays last night's growth, then shows the finished flower.
 */
import { source } from '../data/data-source.js';
import { drawPlant } from '../drawing/draw-plant.js';
import { fitPixelCanvas } from '../drawing/pixel-tools.js';
import { SPECIES, speciesOf } from '../../shared/sleep-to-plant.js';
import { localHHMM } from '../../shared/time-zone.js';
import { clock12 } from './home-page.js';
import { closePlant } from './page-navigation.js';
import { morningCheck } from './grandma-dialog.js';
import { replayGrowth } from './short-animations.js';

const $ = (id) => document.getElementById(id);
const canvas = fitPixelCanvas($('wake-plant'), { width: 104, height: 118 });
const steps = document.querySelectorAll('#wake-steps > *');

let shown = null;
let frame = 0;

// ---------- Identify first blooms in the collection ----------
/** NEW! when this is the first finished flower of its species. */
async function markNew(plant, species, night) {
  const seen = (await source.getPlants()).some((p) => p.status === 'complete' && p.id !== plant.id && p.night_date < night && speciesOf(p.traits) === species);
  if (shown?.id === plant.id) $('wake-new').hidden = seen;
}

// ---------- Draw the growth replay and completion summary ----------
export function drawWakeUpPage(screen, state, now) {
  const { plant, t } = screen;
  const species = speciesOf(plant.traits);
  const done = screen.name === 'complete';
  if (shown?.id !== plant.id) {
    $('wake-new').hidden = true;
    markNew(plant, species, screen.date ?? state.night).catch(() => {});
  }
  shown = plant;
  $('wake-flower').src = `images/flowers/small/${species}.png`;
  $('page-wake-up').dataset.state = screen.name;
  $('wake-title').textContent = done ? 'Good Morning!' : 'While you slept...';
  $('wake-sub').textContent = done ? `Your ${SPECIES[species].name.toLowerCase()} bloomed overnight${plant.traits.dew ? ',\nwith a dewdrop from your nap' : ''}` : `${Math.round(t * 100)}% grown`;
  document.querySelector('#wake-clock span').textContent = clock12(screen.clock ?? localHHMM(now, state.user.timezone)).replace(/^0/, '');
  steps.forEach((el, i) => el.classList.toggle('reached', t >= [0, 0.1, 0.2, 0.5, 0.8][i]));
  const { ctx, width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  drawPlant(ctx, width / 2, height - 6, plant.traits, t, { frame: frame++, soil: true });
}

// ---------- Connect the flower and garden actions ----------
$('add-to-garden').addEventListener('click', () => { const { traits } = shown; closePlant(shown); morningCheck(traits); });
$('wake-picture').addEventListener('click', () => { if (shown) replayGrowth(shown.id); });
