/**
 * Project: Bloomorrow
 * File: server/public/js/screens/garden-page.js
 * Purpose: Garden page: planting calendar, and the sleep overview of the selected night.
 * A plant is shown on the evening its night started (night_date).
 */
import { source, getState } from '../data/data-source.js';
import { SPECIES, speciesOf, grades } from '../../shared/sleep-to-plant.js';
import { sleepScore, scoreLabel, stageMinutes, stageTimeline } from '../../shared/sleep-details.js';
import { addDays, localHHMM } from '../../shared/time-zone.js';
import { clock12 } from './home-page.js';
import { showMessage } from './short-message.js';

const $ = (id) => document.getElementById(id);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const STAGES = [['awake', 'Awake'], ['rem', 'REM Sleep'], ['light', 'Light Sleep'], ['deep', 'Deep Sleep']];
const ADVICE = {                 // the weakest sleep rule decides the tip
  good: "Look at those petals! A good night's rest works wonders. Little plants like a familiar rhythm. Shall we try resting at the same time tonight?",
  wilted: "That little plant had a hard night. Leave the phone in its bed until morning, and tonight's seed will be fine.",
  growth: 'Your plant could use a longer night. Shall we go to bed half an hour earlier tonight?',
  stem: 'The stem is a little short, dear. A quiet, dark and cool room helps with deep sleep.',
  leaves: 'You woke up a few times. Try less water and no caffeine in the evening, sweetie.',
  flower: 'Dreams come late in the night. Sleep a little longer in the morning if you can.',
  symmetry: 'Little plants like a familiar rhythm. Shall we try resting at the same time tonight?',
};

let plants = {};                 // night_date -> plant that has ended
let selected = null;

function html(strings, ...values) { return strings.reduce((out, s, i) => out + s + (values[i] ?? ''), ''); }   // only our own numbers and texts go in
const duration = (min) => { const m = Math.round(min); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`; };

export async function showGardenPage() {
  try {
    const all = await source.getPlants();
    plants = Object.fromEntries(all.filter((p) => ['complete', 'withered'].includes(p.status) && p.traits).map((p) => [p.night_date, p]));
  } catch (e) { return showMessage(e.message); }
  const night = getState().night;
  selected = plants[night] ? night : Object.keys(plants).sort().at(-1) ?? night;
  render();
}

function select(date) {
  if (date > getState().night) return;
  selected = date;
  render();
}

function render() { renderCalendar(); renderOverview(selected); }

// ---------- Planting calendar ----------
function renderCalendar() {
  const [y, m] = selected.split('-').map(Number);
  const month = selected.slice(0, 7);
  $('calendar-month').textContent = `${MONTHS[m - 1]} ${y}`;
  const blooms = Object.values(plants).filter((p) => p.status === 'complete' && p.night_date.startsWith(month)).length;
  $('calendar-blooms').textContent = `${blooms} Bloom`;

  const first = `${month}-01`;
  const start = addDays(first, -new Date(`${first}T00:00:00Z`).getUTCDay());       // weeks start on Sunday
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Math.ceil((new Date(`${first}T00:00:00Z`).getUTCDay() + daysInMonth) / 7) * 7;
  $('calendar-days').replaceChildren(...Array.from({ length: cells }, (_, i) => {
    const date = addDays(start, i), plant = plants[date];
    const day = document.createElement('button');
    day.className = 'day';
    day.classList.toggle('other-month', !date.startsWith(month));
    day.classList.toggle('bloomed', plant?.status === 'complete');
    day.classList.toggle('wilted', plant?.status === 'withered');
    day.classList.toggle('selected', date === selected);
    day.disabled = date > getState().night;
    day.setAttribute('aria-label', `${date}${plant ? `, ${SPECIES[speciesOf(plant.traits)].name}${plant.status === 'withered' ? ', wilted' : ''}` : ''}`);
    if (plant) { const img = new Image(); img.src = `images/flowers/small/${speciesOf(plant.traits)}.png`; img.alt = ''; day.append(img); }
    day.append(document.createElement('i'), String(Number(date.slice(8))));
    day.addEventListener('click', () => select(date));
    return day;
  }));
}

// ---------- Overview of one night ----------
const nightOrNull = (date) => source.getNight(date).catch(() => null);

async function renderOverview(date) {
  $('overview-day').textContent = `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(8)}`;
  $('day-after').disabled = date >= getState().night;
  const plant = plants[date];
  const [night, before] = plant ? await Promise.all([nightOrNull(date), nightOrNull(addDays(date, -1))]) : [null, null];
  if (date !== selected) return;                                 // another day was tapped meanwhile
  if (!night) { $('overview-body').innerHTML = '<p class="empty">No plant was grown on this night.</p>'; return; }

  const s = night.session, tz = getState().user.timezone;
  const species = speciesOf(night.traits), wilted = plant.status === 'withered';
  const score = sleepScore(s), last = before && sleepScore(before.session);
  const minutes = stageMinutes(s), timeline = stageTimeline(s);
  const total = timeline.reduce((sum, b) => sum + b.min, 0);
  const from = Date.parse(s.sleep_start), to = Date.parse(s.sleep_end);
  const at = (k) => localHHMM(new Date(from + (to - from) * k), tz);
  const g = grades(night.traits);
  const weakest = Object.keys(g).sort((a, b) => g[a] - g[b])[0];
  const advice = wilted ? ADVICE.wilted : score >= 80 || g[weakest] === 2 ? ADVICE.good : ADVICE[weakest];

  let x = 0;
  const blocks = timeline.map(({ stage, min }) => {
    const block = html`<i class="${stage}" style="left:${(x / total) * 100}%;width:${(min / total) * 100}%" title="${stage} ${duration(min)}"></i>`;
    x += min;
    return block;
  }).join('');

  $('overview-body').innerHTML = html`
    <div class="overview-top">
      <div class="score">
        <span class="small-title">Sleep score</span>
        <strong>${score}</strong>
        ${last == null ? '' : html`<span class="last-night">Last Night <b>${last}</b> <i class="${score > last ? 'up' : score < last ? 'down' : ''}"></i></span>`}
        <span class="badge ${scoreLabel(score).toLowerCase()}">${scoreLabel(score)}</span>
      </div>
      <div><div class="graph-paper ${wilted ? 'wilted' : ''}"><img src="images/flowers/large/${species}.png" alt=""></div>
        <p class="plant-name"><b>${SPECIES[species].name}</b> ${wilted ? '[wilted]' : `[${SPECIES[species].latin}]`}${night.traits.dew && !wilted ? '<br>+ Dewdrop from a good nap' : ''}</p></div>
    </div>
    <dl class="times">
      <div><dt>Sleep Duration</dt><dd>${Math.floor(s.total_sleep_min / 60)} h ${s.total_sleep_min % 60} m</dd></div>
      <div><dt>Wake-up Time</dt><dd>${clock12(localHHMM(new Date(to), tz))}</dd></div>
      <div><dt>Sleep Onset</dt><dd>${clock12(localHHMM(new Date(from), tz))}</dd></div>
    </dl>
    <div class="timeline">${blocks}</div>
    <div class="timeline-times"><span>${at(0)}</span><span>${at(1 / 3)}</span><span>${at(2 / 3)}</span><span>${at(1)}</span></div>
    <div class="stages">${STAGES.map(([key, label]) => html`<span class="${key}">${label}</span><div><i class="${key}" style="width:${(minutes[key] / (s.total_sleep_min + minutes.awake)) * 100}%"></i></div><b>${duration(minutes[key])}</b>`).join('')}</div>
    <div class="advice"><div><b>Grandma's Advice</b><p>${advice}</p></div><img src="images/grandma/small.png" alt="Grandma"></div>`;
}

$('day-before').addEventListener('click', () => select(addDays(selected, -1)));
$('day-after').addEventListener('click', () => select(addDays(selected, 1)));
