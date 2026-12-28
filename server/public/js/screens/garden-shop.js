/**
 * Project: Bloomorrow
 * File: server/public/js/screens/garden-shop.js
 * Purpose: The living garden on the home page, the sleeping garden, and the shop.
 * Tapping an item shows it in the garden first; Buy or Use keeps it.
 */
import { source, getState } from '../data/data-source.js';
import { SHOP_ITEMS, SLOTS, slotOf } from '../../shared/shop-items.js';
import { createGardenScene, drawShopPicture } from '../drawing/draw-garden.js';
import { showMessage } from './short-message.js';

const $ = (id) => document.getElementById(id);
const drawDay = createGardenScene($('home-garden'), 'day.tmj');
const drawNight = createGardenScene($('night-garden'), 'night.tmj');

let slot = 'house';
let trying = null;               // item shown in the garden but not chosen yet
let shownFor = '';

/** Every frame, from main.js. */
export function drawGardenPages(page, { look }) {
  if (page === 'night') drawNight(look);
  if (page !== 'home') return;
  drawDay(trying ? { ...look, wearing: { ...look.wearing, [slotOf(trying)]: trying } } : look);
  const key = JSON.stringify([look, slot, trying]);
  if (key !== shownFor) { shownFor = key; showShop(look); }
}

function showShop(look) {
  $('coins').textContent = look.coins;
  $('shop-tabs').replaceChildren(...Object.entries(SLOTS).map(([name, s]) => {
    const b = document.createElement('button');
    b.textContent = s.label;
    b.setAttribute('aria-pressed', name === slot);
    b.addEventListener('click', () => { slot = name; trying = null; });
    return b;
  }));
  const selected = trying ?? look.wearing[slot];
  $('shop-items').replaceChildren(...SHOP_ITEMS.filter((i) => slotOf(i.id) === slot).map((item) => {
    const b = document.createElement('button'), c = document.createElement('canvas'), price = document.createElement('small');
    if (!drawShopPicture(c, item.id)) setTimeout(() => { shownFor = ''; }, 300);        // still loading: draw again
    price.textContent = item.id === look.wearing[slot] ? 'In use' : look.owned.includes(item.id) ? 'Owned' : item.price;
    if (!look.owned.includes(item.id)) price.className = 'coin';
    b.setAttribute('aria-pressed', item.id === selected);
    b.append(c, item.name, price);
    b.addEventListener('click', () => { trying = item.id === look.wearing[slot] ? null : item.id; });
    return b;
  }));
  const item = SHOP_ITEMS.find((i) => i.id === trying);
  $('shop-buy').disabled = !item;
  $('shop-buy').textContent = !item ? 'In use' : look.owned.includes(item.id) ? 'Use' : `Buy ${item.price}`;
}

function openShop(open) {
  $('shop').hidden = !open;
  $('home-controls').hidden = open;
  trying = null;
}
$('btn-shop').addEventListener('click', () => openShop($('shop').hidden));
$('shop-close').addEventListener('click', () => openShop(false));
$('shop-buy').addEventListener('click', async () => {
  if (!trying) return;
  const isNew = !getState().look.owned.includes(trying);
  try {
    await source.chooseItem(trying);
    trying = null;
    if (isNew) showMessage('It looks lovely!');
  } catch (e) { showMessage(e.message); }
});
