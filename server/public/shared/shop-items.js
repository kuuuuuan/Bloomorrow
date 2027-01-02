/**
 * Project: Bloomorrow
 * File: server/public/shared/shop-items.js
 * Purpose: Shop catalogue, coins, and what the garden looks like. Used by the server and by mock mode.
 *
 * An item id is also its picture: "house/blue" is images/garden/house/blue.png.
 * To add an item, save the PNG and add one line to SHOP_ITEMS.
 */
import { addDays } from './time-zone.js';
import { plantingTime } from './plant-lifecycle.js';
import { speciesOf } from './sleep-to-plant.js';
import { WAITING } from './morning-answers.js';

// crop: the part of the picture shown on the shop card [x, y, width, height]
export const SLOTS = {
  house: { label: 'House', file: '',      crop: [0, 0, 128, 88] },
  fence: { label: 'Fence', file: '-back', crop: [0, 0, 64, 24] },
  cat:   { label: 'Cat',   file: '',      crop: [0, 0, 24, 24] },
};

// The first item of a slot is free and is what a new garden starts with.
export const SHOP_ITEMS = [
  { id: 'house/red',    name: 'Red roof',    price: 0 },
  { id: 'house/blue',   name: 'Blue roof',   price: 150 },
  { id: 'fence/wood',   name: 'Wood',        price: 0 },
  { id: 'fence/white',  name: 'White paint', price: 60 },
  { id: 'cat/orange',   name: 'Orange cat',  price: 0 },
  { id: 'cat/gray',     name: 'Gray cat',    price: 90 },
];

export const FLOWER_PLACES = 32;            // 4 beds of 8
const COINS_PER_NIGHT = 10, STREAK_BONUS = 5, MOST_PER_NIGHT = 40;

export const slotOf = (id) => id.split('/')[0];
export const defaultItem = (slot) => SHOP_ITEMS.find((i) => slotOf(i.id) === slot)?.id;

/** 10 coins for a finished night, 5 more for every night in a row, at most 40 a night. */
export function coinsEarned(plants) {
  const nights = plants.filter((p) => p.status === 'complete').map((p) => p.night_date).sort();
  let total = 0, streak = 0;
  nights.forEach((night, i) => {
    streak = i && addDays(nights[i - 1], 1) === night ? streak + 1 : 1;
    total += Math.min(COINS_PER_NIGHT + (streak - 1) * STREAK_BONUS, MOST_PER_NIGHT);
  });
  return total;
}

export const GRANDMA_DAY_PRICE = 50;
export const grandmaDayId = (night) => `day/${night}`;

export function grandmaDayPrice({ look, night, plant, now, user }) {
  if (look.grandmaDays.includes(night)) throw new Error('Tonight is already Grandma Day');
  if (plant) throw new Error('Tonight already has a plant');
  if (plantingTime(now, user) === 'closed') throw new Error('It is too late for Grandma Day tonight');
  if (look.coins < GRANDMA_DAY_PRICE) throw new Error('Not enough coins yet');
  return GRANDMA_DAY_PRICE;
}

/** plants: every plant. rows: garden_items rows { item_id, price_paid, worn }. */
export function gardenLook(plants, rows) {
  const wearing = Object.fromEntries(Object.keys(SLOTS).map((slot) => [slot, defaultItem(slot)]));
  for (const r of rows) if (r.worn) wearing[slotOf(r.item_id)] = r.item_id;
  const spent = rows.reduce((sum, r) => sum + r.price_paid, 0);
  return {
    coins: Math.max(0, coinsEarned(plants) - spent),
    owned: SHOP_ITEMS.filter((i) => i.price === 0 || rows.some((r) => r.item_id === i.id)).map((i) => i.id),
    wearing,
    grandmaDays: rows.filter((r) => r.item_id.startsWith('day/')).map((r) => r.item_id.slice(4)),
    flowers: plants.filter((p) => p.status === 'complete' && p.traits && p.sleep_source !== WAITING)
      .sort((a, b) => a.night_date.localeCompare(b.night_date)).slice(-FLOWER_PLACES).map((p) => speciesOf(p.traits)),
  };
}

/** Checks a tap on Buy or Use. Returns the price to pay now; throws when it is not allowed. */
export function priceToPay(look, itemId) {
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!item) throw new Error('unknown item');
  if (look.owned.includes(itemId)) return 0;
  if (look.coins < item.price) throw new Error('Not enough coins yet');
  return item.price;
}
