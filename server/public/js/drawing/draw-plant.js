/**
 * Project: Bloomorrow
 * File: server/public/js/drawing/draw-plant.js
 * Purpose: Procedural pixel-art plant renderer.
 *
 * Sleep-derived traits control stem height, leaf shape/count, flower species,
 * symmetry, and distressed/withered appearance. Flower heads are PNG files
 * (flower-images.js); stem and leaves are drawn here. The progress
 * argument is clamped to 0..1 and drives stem (0..0.4), leaf (0.4..0.7),
 * and flower (0.7..1) growth.
 */
import { PAL, px, drawMap, outlined } from './pixel-tools.js';
import { flowerHead, groundPiece } from './flower-images.js';
import { speciesOf } from '../../shared/sleep-to-plant.js';

const SEG = 6;                                    // 1 cm of stem = 6 px
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------- Pixel maps and palette variants ----------
// Leaves point right; mirrored for the left side. g = shade, G = body, L = highlight.
const LEAVES = {
  small:  ['...GGG', '.GGLLG', 'GGLGGg', 'gGGGg.', '.ggg..'],
  medium: ['.....GGGG', '...GGLLLG', '..GGLLGGG', '.GGLGGGGg', 'GGGGGGGg.', 'gGGGGgg..', '.gggg....'],
  large:  ['......GGGGG', '....GGLLLLG', '...GGLLLLGG', '..GGLLGGGGG', '.GGLGGGGGGg', 'GGGGGGGGGg.', 'gGGGGGGgg..', '.ggggggg...'],
};
for (const size of Object.keys(LEAVES)) LEAVES[size] = outlined(LEAVES[size]);
const SMALLER = { large: 'medium', medium: 'small', small: 'small' };
const SPROUT_LEAF = ['..GGG.', '.GGLLG', 'gGGGG.', '.ggg..'];

// ---------- Growth rendering ----------
const FRESH = { k: PAL.outline, stem: PAL.stem, stemD: PAL.stemD, g: PAL.leafD, G: PAL.leaf, L: PAL.leafL };
const WITHER = { k: '#3c2616', stem: PAL.brown, stemD: PAL.brownD, g: PAL.brownD, G: PAL.brown, L: PAL.brownL };
const OUTLINED_SPROUT = outlined(SPROUT_LEAF);

function drawTear(ctx, x, y) {
  px(ctx, x + 1, y - 1, PAL.outline, 1, 1);
  px(ctx, x, y, PAL.outline, 3, 4);
  px(ctx, x + 1, y, PAL.tear, 1, 3);
  px(ctx, x, y + 1, PAL.tear, 3, 2);
  px(ctx, x, y + 1, PAL.tearL);
}

/** A dewdrop from a good nap, with a small sparkle. */
const DEW = ['...k...', '..kbk..', '.kbbbk.', 'kbwbbbk', 'kbwbbbk', '.kbbbk.', '..kkk..'];
function drawDew(ctx, x, y, frame) {
  drawMap(ctx, DEW, { k: PAL.outline, b: PAL.tear, w: '#ffffff' }, x, y);
  if (frame % 24 < 10) { px(ctx, x + 7, y - 3, PAL.tear, 1, 3); px(ctx, x + 6, y - 2, PAL.tear, 3, 1); }
}

/**
 * @param ctx      canvas 2D context
 * @param cx, base x center and y of the soil line
 * @param traits   plant traits
 * @param t        growth 0..1
 * @param o        { frame, crying, withered, soil }
 */
export function drawPlant(ctx, cx, base, traits, t, o = {}) {
  const frame = o.frame || 0;
  const C = o.withered ? WITHER : FRESH;
  const segsTarget = traits.stemCm;
  const ts = clamp01(t / 0.4);
  const height = Math.max(4, Math.round(SEG * (0.5 + (segsTarget - 0.5) * ts)));
  const droop = o.withered ? 6 : o.crying ? 3 : 0;
  const sway = o.withered || o.crying ? 0 : Math.sin(frame / 10) * 1.2;
  const xAt = (h) => cx + Math.round((sway + droop) * (h / height) ** 2);
  const sink = o.withered ? 3 : o.crying ? 2 : 0;          // top dips down when sad
  const yAt = (h) => base - h + Math.round(sink * (h / height) ** 3);

  // stem: outline first, then two greens
  for (let h = 0; h <= height; h++) px(ctx, xAt(h) - 2, yAt(h), C.k, 5, 1);
  for (let h = 0; h < height; h++) { px(ctx, xAt(h) - 1, yAt(h), C.stem, 2, 1); px(ctx, xAt(h) + 1, yAt(h), C.stemD); }

  // two seed leaves while the stem is still young
  if (t < 0.45) {
    const top = height - 1;
    drawMap(ctx, OUTLINED_SPROUT, C, xAt(top) + 1, yAt(top) - 3);
    drawMap(ctx, OUTLINED_SPROUT, C, xAt(top) - 8, yAt(top) - 3, { flip: true });
  }

  // leaves
  const tl = clamp01((t - 0.4) / 0.3);
  const n = traits.leafCount, pairs = n / 2;
  const shift = { sym: 0, near: 1, asym: 2 }[traits.symmetry] ?? 0;
  const slots = [];
  for (let j = 0; j < pairs; j++) {
    const s = Math.max(1, Math.round(((j + 1) * segsTarget) / (pairs + 1)));
    slots.push({ side: -1, seg: s, size: traits.leafSize });
    slots.push({
      side: 1,
      seg: Math.min(segsTarget - 1, s + shift),
      size: traits.symmetry === 'asym' ? SMALLER[traits.leafSize] : traits.leafSize,
    });
  }
  slots.sort((a, b) => a.seg - b.seg || a.side - b.side);
  slots.forEach((L, i) => {
    const k = tl * n - i;
    if (k <= 0) return;
    const h = Math.min(height - 2, L.seg * SEG - 3);
    if (h < 2) return;
    const x = xAt(h), y = yAt(h);
    const map = k < 0.5 ? LEAVES.small : LEAVES[L.size];
    const lw = map[0].length, lh = map.length;
    const ly = y - lh + 2 + (o.withered ? 2 : 0);
    if (L.side > 0) drawMap(ctx, map, C, x + 1, ly);
    else drawMap(ctx, map, C, x - 1 - lw, ly, { flip: true });
  });

  // flower
  const tf = clamp01((t - 0.7) / 0.3);
  const top = height - 1;
  let left = xAt(top) - 7, right = xAt(top) + 5, tearY = yAt(top);
  if (t >= 0.45) {                                // a bud replaces the seed leaves
    const stage = o.withered ? (tf > 0.66 ? 1 : 0) : tf < 0.34 ? 0 : tf < 0.67 ? 1 : 2;
    const head = flowerHead(speciesOf(traits), stage, o.withered);
    if (head) {
      left = xAt(top) - Math.floor(head.width / 2);
      right = left + head.width - 3;
      tearY = yAt(top) - Math.round(head.height / 2);
      ctx.drawImage(head, left, yAt(top) - head.height + 2);
      if (traits.dew && stage === 2) drawDew(ctx, right + 1, tearY + 1, frame);
    }
  }
  if (o.crying) {
    drawTear(ctx, left, tearY + ((frame * 2) % 20));
    drawTear(ctx, right, tearY + ((frame * 2 + 10) % 20));
  }

  const soil = o.soil && groundPiece('soil');
  if (soil) ctx.drawImage(soil, Math.round(cx - soil.width / 2), base - 4);
}
