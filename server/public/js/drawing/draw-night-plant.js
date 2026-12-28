/**
 * Project: Bloomorrow
 * File: server/public/js/drawing/draw-night-plant.js
 * Purpose: The only colored thing in the sleeping garden: tonight's seed or plant.
 */
import { PLANTING_MS } from '../screens/short-animations.js';
import { drawPlant } from './draw-plant.js';
import { groundPiece } from './flower-images.js';
import { PAL, px } from './pixel-tools.js';

const FALL_MS = 1200, PUFF_MS = 600;

export function drawNightPlant({ ctx, width, height }, state, screen, frame) {
  const cx = width / 2, base = height - 8;
  ctx.clearRect(0, 0, width, height);
  if (state === 'waiting') {
    drawSeed(ctx, cx, base - 34 + Math.round(Math.sin(frame / 5) * 2));
    drawSoil(ctx, cx, base);
  } else if (state === 'nap') {
    drawSoil(ctx, cx, base);
  } else if (state === 'planting') {
    drawPlanting(ctx, cx, base, screen, frame);
  } else {
    drawPlant(ctx, cx, base, screen.plant.traits, screen.t, { frame, crying: state === 'crying', withered: state === 'withered', soil: true });
  }
}

function drawSeed(ctx, cx, bottom) {
  const seed = groundPiece('seed');
  if (seed) ctx.drawImage(seed, Math.round(cx - seed.width / 2), bottom - seed.height);
}
function drawSoil(ctx, cx, base) {
  const soil = groundPiece('soil');
  if (soil) ctx.drawImage(soil, Math.round(cx - soil.width / 2), base - 4);
}

/** 3 seconds: the seed falls, the soil puffs up, a sprout appears. */
function drawPlanting(ctx, cx, base, { k, plant }, frame) {
  const ms = k * PLANTING_MS;
  if (ms < FALL_MS) {
    const f = ms / FALL_MS;
    drawSeed(ctx, cx, 20 + (base - 16) * f * f);
    drawSoil(ctx, cx, base);
  } else if (ms < FALL_MS + PUFF_MS) {
    const f = (ms - FALL_MS) / PUFF_MS;
    drawSoil(ctx, cx, base);
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * (0.1 + 0.8 * (i / 7));
      px(ctx, cx - Math.cos(a) * f * 24, base - Math.sin(a) * f * 20 + f * f * 10, i % 2 ? PAL.soil : PAL.brownL, 3, 3);
    }
  } else {
    drawPlant(ctx, cx, base, plant.traits, 0, { frame, soil: true });
  }
}
