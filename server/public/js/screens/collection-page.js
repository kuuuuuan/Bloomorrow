/**
 * Project: Bloomorrow
 * File: server/public/js/screens/collection-page.js
 * Purpose: Collection page: a card for every flower, and details of the selected one.
 * Finished plants are the only source of truth for what has been found.
 */
import { source, getState } from '../data/data-source.js';
import { SPECIES, speciesOf } from '../../shared/sleep-to-plant.js';
import { WAITING } from '../../shared/morning-answers.js';
import { localParts } from '../../shared/time-zone.js';

const $ = (id) => document.getElementById(id);
const ORDER = ['daisy', 'tulip', 'sunflower', 'poppy', 'lavender', 'forget'];
const TOTAL = 18;                // planned size of the whole collection
const CARDS_PER_TAB = 9;

// ---------- Track the active collection tab and discovered species ----------
let tab = 'flowers';
let found = {};                  // species -> { count, first }
let selected = null;

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}
function picture(size, species) {
  const img = el('img', 'plant-picture');
  img.src = `images/flowers/${size}/${species}.png`;
  img.alt = '';
  return img;
}

export async function showCollectionPage() {
  let plants = [];
  try { plants = await source.getPlants(); } catch { /* show an empty collection */ }
  found = {};
  for (const p of plants) {
    if (p.status !== 'complete' || !p.traits || p.sleep_source === WAITING) continue;
    const f = found[speciesOf(p.traits)] ??= { count: 0, first: p.completed_at };
    f.count++;
    if (p.completed_at < f.first) f.first = p.completed_at;
  }
  if (!found[selected]) selected = ORDER.find((s) => found[s]) ?? null;
  render();
}

// ---------- Render flower cards and the selected flower details ----------
function render() {
  const n = Object.keys(found).length;
  $('found').textContent = `${n}/${TOTAL}`;
  $('found-bar').firstElementChild.style.width = `${(n / TOTAL) * 100}%`;
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));

  const names = tab === 'flowers' ? ORDER : [];
  $('flower-grid').replaceChildren(...Array.from({ length: CARDS_PER_TAB }, (_, i) => {
    const species = names[i];
    const card = el('button', 'flower-card');
    if (species && found[species]) {
      card.append(picture('medium', species), SPECIES[species].name);
      card.setAttribute('aria-pressed', species === selected);
      card.addEventListener('click', () => { selected = species; render(); });
    } else {
      card.classList.add('locked');
      card.disabled = true;
      card.append(species ? picture('medium', species) : picture('locked', (i % 3) + 1), '???');
    }
    return card;
  }));
  renderDetail();
}

function renderDetail() {
  const box = $('flower-detail');
  if (!selected) { box.replaceChildren(el('p', 'empty', 'Your first flower will be shown here after a good night.')); return; }
  const s = SPECIES[selected], f = found[selected];
  const { y, mo, d } = localParts(new Date(f.first), getState().user.timezone);
  const fact = (label, value) => el('div', 'fact', el('span', '', label), el('b', '', value));
  box.replaceChildren(
    el('header', '', el('h2', '', s.name), el('span', 'latin', `[${s.latin}]`), el('span', 'badge', `No. ${String(ORDER.indexOf(selected) + 1).padStart(3, '0')}`)),
    el('div', 'graph-paper', picture('large', selected)),
    el('div', 'detail-text',
      el('h3', '', 'My Collection'),
      el('div', 'facts', fact('First Bloom', `${y}/${String(mo).padStart(2, '0')}/${String(d).padStart(2, '0')}`), fact('Times Grown', String(f.count)), fact('Rarity', s.rarity)),
      el('h3', '', 'About'), el('p', 'about', s.about),
      el('h3', '', 'Plant Profile'),
      el('div', 'profile', ...[['Season', s.season], ['Meaning', s.meaning], ['Color', s.color]].flatMap(([k, v]) => [el('span', '', k), el('b', '', v)]))),
  );
}

// ---------- Connect collection tabs to the renderer ----------
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
