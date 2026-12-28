/**
 * Project: Bloomorrow
 * File: server/public/js/drawing/pixel-tools.js
 * Purpose: Palette and the small drawing helpers every canvas uses.
 */
export const PAL = {
  outline: '#2a160f',
  stem: '#79b82f', stemD: '#4d8a22',
  leaf: '#7fc035', leafD: '#4f9023', leafL: '#a5dc4f',
  soil: '#7a452a', soilD: '#5a2f1c',
  tear: '#7fd0ff', tearL: '#e2f6ff', white: '#ffffff',
  brown: '#9a7446', brownD: '#6d4d2b', brownL: '#bd9661',
};

export function px(ctx, x, y, c, w = 1, h = 1) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }

/** Draw a character map. colors: character -> hex ('.' = transparent). flip mirrors horizontally. */
export function drawMap(ctx, map, colors, x, y, { flip = false } = {}) {
  const w = map[0].length;
  map.forEach((row, r) => {
    for (let c = 0; c < w; c++) {
      const color = colors[row[c]];
      if (color) px(ctx, x + (flip ? w - 1 - c : c), y + r, color);
    }
  });
}

/** Add a one-pixel outline ("k") around a character map. */
export function outlined(map) {
  const w = map[0].length, h = map.length;
  const at = (x, y) => (map[y]?.[x] ?? '.') !== '.';
  return Array.from({ length: h + 2 }, (_, r) => Array.from({ length: w + 2 }, (_, c) => {
    const x = c - 1, y = r - 1;
    if (at(x, y)) return map[y][x];
    return at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) ? 'k' : '.';
  }).join(''));
}

/** Give a canvas a fixed size in art pixels, shown at a whole number of screen pixels so edges stay sharp. */
export function fitPixelCanvas(canvas, { width, height }) {
  canvas.width = width;
  canvas.height = height;
  const box = canvas.parentElement;
  new ResizeObserver(() => {
    const largest = Math.min(box.clientWidth / width, box.clientHeight / height);
    if (largest <= 0) return;                    // the page is hidden
    const dpr = window.devicePixelRatio || 1;
    const sharp = Math.floor(largest * dpr) / dpr;
    const scale = sharp >= largest * 0.75 ? sharp : largest;
    canvas.style.width = `${width * scale}px`;
    canvas.style.height = `${height * scale}px`;
  }).observe(box);
  return { ctx: canvas.getContext('2d'), width, height };
}
