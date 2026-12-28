/**
 * Project: Bloomorrow
 * File: server/public/js/drawing/draw-garden.js
 * Purpose: Draws the garden from a Tiled map: images/garden/day.tmj and night.tmj.
 *
 * Image layers are drawn in the order Tiled shows them (bottom first).
 *   - A picture from a shop folder (house/, fence/, cat/) is swapped for the chosen item.
 *   - Layer properties: frames + fps = the PNG is a strip of frames; drift = moves sideways, px per second.
 * Object layers:
 *   - "flowers":    one rectangle per bed, filled with 4 x 2 flowers.
 *   - "characters": one rectangle per character (named grandma or cat) that it may walk in.
 */
import { SLOTS, slotOf, defaultItem } from '../../shared/shop-items.js';
import { createCharacter } from './garden-characters.js';

const FOLDER = new URL('../../images/garden/', import.meta.url);
const FLOWER = { width: 16, height: 24, columns: 4, rows: 2 };
const NIGHT_GRAYS = [0x90, 0xb0, 0xd4, 0xf0];

// ---------- Pictures ----------
const images = new Map();
function picture(path) {
  if (!images.has(path)) {
    const img = new Image();
    img.onerror = () => console.warn(`Garden picture missing: images/garden/${path}`);
    img.src = new URL(path, FOLDER);
    images.set(path, img);
  }
  const img = images.get(path);
  return img.complete && img.naturalWidth ? img : null;
}

const grayCopies = new Map();
/** The same picture in the four grays of the sleeping garden. */
function grayPicture(path) {
  const img = picture(path);
  if (!img || grayCopies.has(path)) return grayCopies.get(path) ?? null;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, c.width, c.height), d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const light = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    d[i] = d[i + 1] = d[i + 2] = NIGHT_GRAYS.reduce((a, b) => (Math.abs(b - light) < Math.abs(a - light) ? b : a));
  }
  ctx.putImageData(pixels, 0, 0);
  grayCopies.set(path, c);
  return c;
}

/** Shop card picture. */
export function drawShopPicture(canvas, itemId) {
  const { file, crop: [x, y, w, h] } = SLOTS[slotOf(itemId)];
  canvas.width = w; canvas.height = h;
  const img = picture(`${itemId}${file}.png`);
  if (img) canvas.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
  return !!img;
}

// ---------- The scene ----------
/** mapFile: "day.tmj" or "night.tmj". Returns draw(look), to be called for every frame. */
export function createGardenScene(canvas, mapFile, { gray = false } = {}) {
  const get = gray ? grayPicture : picture;
  const ctx = canvas.getContext('2d');
  const characters = new Map();
  let map = null;

  fetch(new URL(mapFile, FOLDER)).then((r) => r.json()).then((m) => {
    canvas.width = m.width * m.tilewidth;
    canvas.height = m.height * m.tileheight;
    map = m;
  }).catch((e) => console.warn(`Garden map ${mapFile}: ${e.message}`));

  function drawImageLayer(layer, wearing, seconds) {
    const slot = slotOf(layer.image);
    const img = get(wearing[slot] ? layer.image.replace(defaultItem(slot), wearing[slot]) : layer.image);
    if (!img) return;
    const { frames = 1, fps = 4, drift = 0 } = Object.fromEntries((layer.properties ?? []).map((p) => [p.name, p.value]));
    const w = img.width / frames, sx = Math.floor(seconds * fps) % frames * w;
    const y = layer.offsety ?? 0;
    let x = layer.offsetx ?? 0;
    if (drift) {                                     // leaves on one side, comes back on the other
      const span = canvas.width + w;
      x = ((x + w + seconds * drift) % span + span) % span - w;
    }
    ctx.drawImage(img, sx, 0, w, img.height, Math.round(x), Math.round(y), w, img.height);
  }

  function drawFlowers(beds, flowers) {
    const perBed = FLOWER.columns * FLOWER.rows;
    flowers.forEach((species, i) => {
      const bed = beds[Math.floor(i / perBed)], n = i % perBed;
      const img = bed && get(`flowers/${species}.png`);
      if (img) ctx.drawImage(img, bed.x + (n % FLOWER.columns) * FLOWER.width, bed.y + Math.floor(n / FLOWER.columns) * FLOWER.height);
    });
  }

  function drawCharacters(areas, wearing, seconds) {
    areas.map((area) => {
      if (!characters.has(area.name)) characters.set(area.name, createCharacter(area.name, area));
      return characters.get(area.name);
    }).map((c) => c.move(seconds)).sort((a, b) => a.y - b.y).forEach((c) => {
      const img = get(c.picture(wearing));
      if (img) c.draw(ctx, img, seconds);
    });
  }

  return function draw({ wearing, flowers }) {
    if (!map) return;
    const seconds = performance.now() / 1000;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const layer of map.layers) {
      if (!layer.visible) continue;
      if (layer.type === 'imagelayer') drawImageLayer(layer, wearing, seconds);
      else if (layer.name === 'flowers') drawFlowers(layer.objects, flowers);
      else if (layer.name === 'characters') drawCharacters(layer.objects, wearing, seconds);
    }
  };
}
