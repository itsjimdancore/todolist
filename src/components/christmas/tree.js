// The Christmas tree, worked out once: its boughs (hundreds of small needle strokes, back to front), and where the
// lights, baubles and garland hang. (0, 0) is the middle of its foot, y goes up to about -800. The same every time.
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = (x) => Math.round(x * 10) / 10;
export const TOP = -790;
const FOOT = -92;
const TIERS = 7;

// half the tree's width at height y (each tier of branches spreads, then the next one starts narrower)
export function halfAt(y) {
  const t = Math.min(1, Math.max(0, (y - TOP) / (FOOT - TOP)));
  const tier = (t * TIERS) % 1;
  return 8 + 292 * t ** 0.92 * (0.8 + 0.2 * tier);
}

// a spray of needles hanging out and down from (x, y)
function spray(r, x, y, lean, size) {
  let d = '';
  for (let i = 0; i < 7; i += 1) {
    const a = lean + (i - 3) * 0.2 + (r() - 0.5) * 0.12;
    const len = size * (0.72 + r() * 0.45) * (1 - Math.abs(i - 3) * 0.08);
    const dx = Math.sin(a) * len;
    const dy = Math.cos(a) * len;
    d += `M${n(x)} ${n(y)}q${n(dx * 0.62)} ${n(dy * 0.28)} ${n(dx)} ${n(dy)}`;
  }
  return d;
}

function boughs() {
  const r = random(25);
  const rows = [];
  const ROWS = 34;
  for (let i = 0; i < ROWS; i += 1) { // the lowest first, so higher branches lie over them
    const t = 1 - i / (ROWS - 1);
    const y = TOP + 22 + (FOOT - TOP - 40) * t;
    const half = Math.max(5, halfAt(y) - 26);
    const shades = ['', '', ''];
    const count = Math.max(2, Math.round(half / 8.5));
    for (let k = 0; k <= count; k += 1) {
      const u = (k / count) * 2 - 1;
      const x = u * half + (r() - 0.5) * 9;
      const lit = r() + (Math.abs(u) < 0.5 ? 0.16 : -0.08);
      shades[lit > 0.72 ? 2 : lit > 0.34 ? 1 : 0] += spray(r, x, y + (r() - 0.5) * 12, u * 1.12, 25 + t * 20);
    }
    rows.push(shades);
  }
  return rows;
}

const BULB = ['#ffd68a', '#ffe9c4', '#ff9d7a', '#ffd68a', '#ffc65c', '#fff1d6', '#f2788f'];
function lights() {
  const r = random(7);
  const out = [];
  for (let row = 0; row < 13; row += 1) {
    const y = -118 - row * 50;
    const half = halfAt(y) * 0.93;
    const count = Math.max(2, Math.round(half / 27));
    for (let k = 0; k <= count; k += 1) {
      const u = (k / count) * 2 - 1;
      const by = y + (1 - u * u) * 20 + u * (row % 2 ? 11 : -11) + (r() - 0.5) * 12;
      out.push({ x: n(u * half + (r() - 0.5) * 12), y: n(by), c: BULB[Math.floor(r() * BULB.length)], s: n(0.8 + r() * 0.45), g: Math.floor(r() * 5), on: Math.round((row + Math.abs(u) * 0.6) * 95) });
    }
  }
  return out;
}

const BALL = ['ruby', 'gold', 'pearl', 'ruby', 'pine', 'gold', 'rose'];
function baubles() {
  const r = random(41);
  const out = [];
  for (let row = 0; row < 9; row += 1) {
    const y = -108 - row * 68;
    const half = halfAt(y) * 0.8;
    const count = Math.max(1, Math.round(half / 62));
    for (let k = 0; k <= count; k += 1) {
      const u = ((k + (row % 2 ? 0.5 : 0)) / count) * 2 - 1;
      if (u > 1) continue;
      out.push({ x: n(u * half + (r() - 0.5) * 16), y: n(y + 22 + (r() - 0.5) * 22), k: BALL[(row * 3 + k * 2) % BALL.length], s: n(11 + (row < 5 ? 5 : 1) + r() * 4), d: n(r() * 4) });
    }
  }
  return out;
}

// gold garland: a swoop across each tier, alternately higher on the left and on the right
function garland() {
  return Array.from({ length: 7 }, (_, i) => {
    const y = -150 - i * 88;
    const l = halfAt(y) * 0.9;
    const tilt = i % 2 ? 26 : -26;
    return `M${n(-l)} ${n(y + tilt)}Q0 ${n(y + 62)} ${n(l)} ${n(y - tilt)}`;
  });
}

export const TREE = { boughs: boughs(), lights: lights(), baubles: baubles(), garland: garland() };

// a run of fir (the mantelpiece, the window): w wide, from (0, 0)
export function firRun(w, seed = 3, size = 24) {
  const r = random(seed);
  const shades = ['', '', ''];
  for (let x = 0; x <= w; x += 9) shades[Math.floor(r() * 3)] += spray(r, x, (r() - 0.5) * 8, (r() - 0.5) * 2.2, size);
  return shades;
}
export { random };
