/**
 * Project: Bloomorrow
 * File: server/public/js/drawing/flower-images.js
 * Purpose: Flower heads and ground pieces for the growing plant: images/growth/*.png.
 * Replace a PNG to change the art; one image pixel is one canvas pixel.
 */
import { SPECIES } from '../../shared/sleep-to-plant.js';

const STAGES = ['bud', 'half', 'full'];
const WILTED = [[60, 38, 22], [109, 77, 43], [154, 116, 70], [198, 164, 112]];   // dark to light

const images = {};
function load(name) {
  const img = new Image();
  img.src = new URL(`../../images/growth/${name}.png`, import.meta.url);
  images[name] = img;
}
['seed', 'soil'].forEach(load);
for (const species of Object.keys(SPECIES)) for (const stage of STAGES) load(`${species}-${stage}`);

const wilted = new Map();
/** The same picture in dry brown shades. */
function wiltedCopy(img) {
  if (wilted.has(img)) return wilted.get(img);
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < data.data.length; i += 4) {
    const light = (data.data[i] * 0.3 + data.data[i + 1] * 0.59 + data.data[i + 2] * 0.11) / 256;
    data.data.set(WILTED[Math.floor(light * 4)], i);
  }
  ctx.putImageData(data, 0, 0);
  wilted.set(img, c);
  return c;
}

/** stage: 0 bud, 1 half open, 2 open. Null while the picture is loading. */
export function flowerHead(species, stage, isWilted) {
  return ready(images[`${species}-${STAGES[stage]}`], isWilted);
}
export const groundPiece = (name) => ready(images[name], false);
function ready(img, isWilted) {
  if (!img.complete || !img.naturalWidth) return null;
  return isWilted ? wiltedCopy(img) : img;
}
