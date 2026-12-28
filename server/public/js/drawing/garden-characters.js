/**
 * Project: Bloomorrow
 * File: server/public/js/drawing/garden-characters.js
 * Purpose: Grandma and the cat: sprite sheets and what they do.
 *
 * One PNG per character. Every row is one action, every row has 4 frames.
 * All frames face left; walking right mirrors them. Feet stand on the bottom edge.
 */
const FRAMES = 4;

// rows: action -> row in the PNG. rest: [action, shortest, longest] in seconds.
const CHARACTERS = {
  grandma: {
    file: () => 'grandma/grandma.png', width: 40, height: 40, speed: 12,
    rows: { idle: 0, walk: 1, water: 2 }, rest: [['idle', 3, 6], ['water', 4, 8], ['water', 4, 8]],
  },
  cat: {
    file: (wearing) => `${wearing.cat}.png`, width: 24, height: 24, speed: 9,
    rows: { sleep: 0, sit: 1, walk: 2 }, rest: [['sleep', 12, 25], ['sit', 4, 9]],
  },
  'sleeping-cat': {                                  // the large cat of the night garden
    file: (wearing) => `${wearing.cat}-night.png`, width: 48, height: 32, speed: 0,
    rows: { sleep: 0 }, rest: [['sleep', 60, 60]],
  },
};
const FRAMES_PER_SECOND = { walk: 6, water: 4, idle: 2, sit: 2, sleep: 1.5 };

const between = (a, b) => a + Math.random() * (b - a);

/** area: the Tiled rectangle the feet stay inside. */
export function createCharacter(name, area) {
  const kind = CHARACTERS[name];
  if (!kind) throw new Error(`Unknown character "${name}" in the Tiled map`);
  let x = kind.speed ? between(area.x, area.x + area.width) : area.x + area.width / 2, y = area.y + area.height / 2;
  let target = null, action, until = 0, last = null, facingRight = false;

  function rest(seconds) {
    const [next, shortest, longest] = kind.rest[Math.floor(Math.random() * kind.rest.length)];
    action = next; target = null; until = seconds + between(shortest, longest);
  }
  function walk() {
    target = { x: between(area.x, area.x + area.width), y: between(area.y, area.y + area.height) };
    facingRight = target.x > x;
    action = 'walk';
  }

  const self = {
    y,
    move(seconds) {
      const passed = Math.min(seconds - (last ?? seconds), 0.2);      // no jump after another page was open
      last = seconds;
      if (!action) rest(seconds);
      if (target) {
        const dx = target.x - x, dy = target.y - y, distance = Math.hypot(dx, dy), step = kind.speed * passed;
        if (distance <= step) rest(seconds);
        else { x += dx / distance * step; y += dy / distance * step; }
      } else if (seconds > until) { if (kind.speed) walk(); else rest(seconds); }
      self.y = y;
      return self;
    },
    picture: (wearing) => kind.file(wearing),
    draw(ctx, img, seconds) {
      const { width: w, height: h } = kind;
      const frame = Math.floor(seconds * FRAMES_PER_SECOND[action]) % FRAMES;
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      if (facingRight) ctx.scale(-1, 1);
      ctx.drawImage(img, frame * w, kind.rows[action] * h, w, h, -w / 2, -h, w, h);
      ctx.restore();
    },
  };
  return self;
}
