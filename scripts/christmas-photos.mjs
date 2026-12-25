// Makes public/christmas/ from the Pexels photos listed in the README. Run once, on a computer, when a photo changes:
//   node scripts/christmas-photos.mjs <a folder to keep the full-size photos and the depth model in> [names, to redo only those: room-tall present …]
// Photos that aren't in the folder yet are downloaded. For each scene it writes the picture and its "map", which
// LivePhoto reads: red = how near each part is, green = where the lights are, blue = the fire's opening (a room), or
// what sways (half) and the open sky (full) (a night).
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve(process.argv[2] || 'christmas-src');
const only = process.argv.slice(3);
const wanted = (name) => !only.length || only.includes(name);
const OUT = path.resolve('public/christmas');
await mkdir(SRC, { recursive: true });
await mkdir(OUT, { recursive: true });

async function photo(id) {
  const file = path.join(SRC, `${id}.jpg`);
  try { await access(file); } catch {
    const res = await fetch(`https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg`);
    if (!res.ok) throw new Error(`Photo ${id}: ${res.status}`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  return file;
}

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const poly = (pts, fill = '#fff') => `<polygon points="${pts.map(([x, y]) => `${x * 1000},${y * 1000}`).join(' ')}" fill="${fill}"/>`;
const box = (x0, y0, x1, y1, fill) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fill);
// shapes (in parts of the picture, 0 to 1) as one grey channel
const shape = async (svg, w, h, blur) => {
  const img = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1000 1000" preserveAspectRatio="none"><rect width="1000" height="1000" fill="#000"/>${svg}</svg>`)).removeAlpha().toColourspace('b-w');
  return (blur ? img.blur(blur) : img).raw().toBuffer();
};
const grey = (data, w, h) => sharp(Buffer.from(data), { raw: { width: w, height: h, channels: 1 } });
const blurred = (data, w, h, s) => grey(data, w, h).blur(s).toColourspace('b-w').raw().toBuffer();

const SCENES = [
  { name: 'night-tall', id: 3551230, w: 1440, kind: 'night',
    lights: box(0.455, 0.575, 0.506, 0.625) + box(0.322, 0.76, 0.358, 0.805) + box(0.43, 0.74, 0.605, 0.885),
    sky: (r, g, b, y) => y < 0.52 && r + g + b > 72 && r + g + b < 200 && b >= r,
    still: poly([[0.48, 0.5], [0.16, 0.86], [0, 0.9], [0, 1], [1, 1], [0.9, 0.9], [0.8, 0.88]]),
    grade: (r, g, b) => [r * 0.98, g * 0.99, b * 1.1 + 3] },
  { name: 'night-wide', id: 2403402, w: 2560, kind: 'night',
    sky: (r, g, b, y) => y < 0.5 && b > 62 && b > r * 1.9,
    lit: (r, g, b, x, y) => (x > 0.3 && x < 0.47 && y > 0.6 && y < 0.77 && r > b * 1.15 ? step(120, 225, r) : 0),
    still: poly([[0.4, 0.62], [0.42, 0.53], [0.56, 0.6], [0.56, 0.7], [0.8, 0.62], [1, 0.7], [1, 1], [0.3, 1], [0.29, 0.76]]),
    grade: (r, g, b) => [r * 1.06, g * 1.05, b * 1.04] },
  { name: 'room-tall', id: 30073590, w: 1440, kind: 'room',
    lit: (r, g, b, x, y) => ((x < 0.48 && y > 0.36) || (x > 0.9 && y > 0.45) || (x > 0.44 && y > 0.4 && y < 0.53) ? step(185, 245, r) * step(20, 90, r - b) : 0),
    fire: box(0.603, 0.672, 0.86, 0.806),
    // the skylight and the window were photographed by day: make it evening out there (the star is in front of it)
    evening: poly([[0, 0.112], [0.2, 0.212], [0.398, 0.314], [0.398, 0.385], [0.29, 0.392], [0.29, 0.338], [0.19, 0.348], [0, 0.205]]) + box(0.315, 0.402, 0.416, 0.71),
    logs: { x: 0.612, y: 0.735, w: 0.24, h: 0.07 },
    grade: (r, g, b) => [r * 0.86, g * 0.83, b * 0.78] },
  { name: 'room-wide', id: 1708601, w: 2560, kind: 'room',
    lit: (r, g, b, x, y) => (x > 0.55 && r > 150 ? step(190, 245, r) * step(120, 200, g) : 0),
    fire: poly([[0.0, 0.36], [0.236, 0.35], [0.236, 0.822], [0.03, 0.846], [0.03, 0.63], [0, 0.63]]),
    logs: { x: 0.032, y: 0.735, w: 0.2, h: 0.1 },
    // a cushion was standing in the fireplace
    paint: '<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b110a" stop-opacity="0"/><stop offset=".3" stop-color="#1a1009"/><stop offset="1" stop-color="#120a06"/></linearGradient></defs>' + poly([[0.036, 0.62], [0.234, 0.62], [0.243, 0.72], [0.246, 0.826], [0.036, 0.848]], 'url(#a)') + poly([[0.388, 0.47], [0.487, 0.47], [0.487, 0.477], [0.388, 0.4925]], '#22150c') + poly([[0.036, 0.846], [0.252, 0.822], [0.252, 0.85], [0.036, 0.888]], '#4a2f1b'),
    // photographs of people on the shelf: the shelf's own shadow instead, taken from either side of them
    empty: [0.388, 0.27, 0.487, 0.478],
    hide: box(0, 0.7, 0.036, 0.88) + box(0.47, 0.735, 0.575, 0.9),
    grade: (r, g, b) => [r, g * 0.985, b * 0.94] },
];

const scenes = SCENES.filter((s) => wanted(s.name));
let depthOf = null;
let RawImage = null;
if (scenes.length) {
  const hf = await import('@huggingface/transformers');
  RawImage = hf.RawImage;
  hf.env.cacheDir = path.join(SRC, 'models');
  depthOf = await hf.pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { dtype: 'fp32' }); // Apache 2.0
}

for (const s of scenes) {
  let img = sharp(await photo(s.id)).rotate().resize({ width: s.w }).removeAlpha();
  if (s.hide) {
    const { data, info } = await img.png().toBuffer({ resolveWithObject: true });
    const mask = await shape(s.hide, info.width, info.height, 4);
    const soft = await sharp(data).blur(s.w / 110).joinChannel(mask, { raw: { width: info.width, height: info.height, channels: 1 } }).png().toBuffer();
    img = sharp(data).composite([{ input: soft }]).removeAlpha();
  }
  const { data, info: { width: W, height: H } } = await img.raw().toBuffer({ resolveWithObject: true });
  if (s.empty) {
    const [x0, y0, x1, y1] = [s.empty[0] * W, s.empty[1] * H, s.empty[2] * W, s.empty[3] * H].map(Math.round);
    const side = (x, y, k) => { let sum = 0; for (let j = -6; j <= 6; j += 1) for (let i = -4; i <= 4; i += 1) sum += data[((y + j) * W + x + i) * 3 + k]; return sum / 117; };
    for (let y = y0; y < y1; y += 1) {
      const ends = [0, 1, 2].map((k) => [side(x0 - 6, y, k), side(x1 + 6, y, k)]);
      for (let x = x0; x < x1; x += 1) {
        const u = (x - x0) / (x1 - x0);
        const grain = (Math.random() - 0.5) * 9;
        for (let k = 0; k < 3; k += 1) data[(y * W + x) * 3 + k] = clamp(ends[k][0] * (1 - u) + ends[k][1] * u + grain, 0, 255);
      }
    }
  }
  const evening = s.evening && await shape(s.evening, W, H, 1.2);
  for (let i = 0; i < W * H; i += 1) {
    if (evening?.[i]) {
      const [r, g, b] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
      const l = (r + g + b) / 3;
      const k = (evening[i] / 255) * (Math.floor(i / W) / H > 0.395 ? step(100, 64, r - b) : step(34, 8, r - b)) * step(50, 100, l);
      [0.17, 0.25, 0.46].forEach((c, n) => { data[i * 3 + n] = data[i * 3 + n] * (1 - k) + l * c * k; });
    }
    const c = s.grade(data[i * 3], data[i * 3 + 1], data[i * 3 + 2], (i % W) / W, Math.floor(i / W) / H);
    for (let k = 0; k < 3; k += 1) data[i * 3 + k] = clamp(Math.round(c[k]), 0, 255);
  }
  if (s.paint || s.logs) {
    const over = [];
    if (s.paint) over.push({ input: await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 1000 1000" preserveAspectRatio="none">${s.paint}</svg>`)).blur(5).png().toBuffer() });
    if (s.logs) { // real burning logs, faded out at their edges and laid into the dark
      const [lw, lh] = [Math.round(s.logs.w * W), Math.round(s.logs.h * H)];
      const meta = await sharp(await photo(6184763)).metadata();
      const cut = { left: Math.round(meta.width * 0.225), top: Math.round(meta.height * 0.7), width: Math.round(meta.width * 0.55), height: Math.round(meta.height * 0.255) };
      const fade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${lw}" height="${lh}"><defs><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000"/><stop offset=".3" stop-color="#fff"/><stop offset="1" stop-color="#fff"/></linearGradient><linearGradient id="h"><stop offset="0"/><stop offset=".08" stop-opacity="0"/><stop offset=".92" stop-opacity="0"/><stop offset="1"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#v)"/><rect width="100%" height="100%" fill="url(#h)"/></svg>`);
      over.push({ input: await sharp(await photo(6184763)).extract(cut).resize(lw, lh, { fit: 'fill' }).composite([{ input: fade, blend: 'multiply' }]).png().toBuffer(), left: Math.round(s.logs.x * W), top: Math.round(s.logs.y * H), blend: 'screen' });
    }
    (await sharp(data, { raw: { width: W, height: H, channels: 3 } }).composite(over).removeAlpha().raw().toBuffer()).copy(data);
  }
  const graded = () => sharp(data, { raw: { width: W, height: H, channels: 3 } });
  await graded().webp({ quality: 78, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, `${s.name}.webp`));

  // the map, smaller: everything in it is soft
  const w = Math.min(1024, W);
  const h = Math.round((H * w) / W);
  const small = await graded().resize(w, h).raw().toBuffer();
  const { predicted_depth: d } = await depthOf(new RawImage(small, w, h, 3));
  const [dh, dw] = d.dims.slice(-2);
  const sorted = Float32Array.from(d.data).sort();
  const lo = sorted[Math.floor(sorted.length * 0.01)];
  const hi = sorted[Math.floor(sorted.length * 0.99)];
  const near = await grey(Array.from(d.data, (v) => 255 * clamp((v - lo) / (hi - lo))), dw, dh).resize(w, h, { fit: 'fill' }).blur(s.kind === 'room' ? 8 : 2.2).toColourspace('b-w').raw().toBuffer();
  const lit = s.lights ? await shape(s.lights, w, h) : Buffer.alloc(w * h);
  const sky = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const [r, g, b] = [small[i * 3], small[i * 3 + 1], small[i * 3 + 2]];
    if (s.lit) lit[i] = 255 * s.lit(r, g, b, (i % w) / w, Math.floor(i / w) / h);
    if (s.sky?.(r, g, b, Math.floor(i / w) / h)) sky[i] = 255;
  }
  const core = await blurred(lit, w, h, 1.6);
  const halo = await blurred(lit, w, h, 9);
  let blue;
  if (s.kind === 'room') blue = await shape(s.fire, w, h, 1.6);
  else {
    const open = await grey(sky, w, h).median(5).blur(1.6).toColourspace('b-w').raw().toBuffer();
    const still = await shape(s.still, w, h, 9);
    blue = Buffer.from(open.map((v, i) => Math.max(v, 128 * (1 - still[i] / 255))));
  }
  const map = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i += 1) { map[i * 3] = near[i]; map[i * 3 + 1] = clamp(core[i] + halo[i] * 1.6, 0, 255); map[i * 3 + 2] = blue[i]; }
  await sharp(map, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 88, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, `${s.name}-map.webp`));
  console.log(s.name, `${W}x${H}`);
}

// ---- things cut out of their photos
const rgba = (img) => img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const save = (data, info, name, more = (x) => x) => more(sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })).webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile(path.join(OUT, name));

// the present, off its white table; then the lid (with its bow) and the box apart
if (wanted('present')) {
  const { data, info } = await rgba(sharp(await photo(29692429)).resize({ width: 1000 }));
  const { width: w, height: h } = info;
  for (let i = 0; i < w * h; i += 1) {
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    data[i * 4 + 3] = 255 * step(0.2, 0.36, (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, r, g, b));
  }
  // the pink light it throws on the table isn't part of it, and the gold's pale glints are
  const body = await shape(poly([[0.069, 0.37], [0.27, 0.31], [0.27, 0.19], [0.36, 0.19], [0.43, 0.27], [0.52, 0.258], [0.6, 0.18], [0.69, 0.2], [0.69, 0.31], [0.91, 0.378], [0.91, 0.51], [0.888, 0.52], [0.884, 0.771], [0.466, 0.934], [0.1, 0.76], [0.098, 0.51], [0.069, 0.5]]), w, h, 0.8);
  const solid = await shape(poly([[0.075, 0.375], [0.285, 0.325], [0.52, 0.262], [0.7, 0.318], [0.905, 0.382], [0.905, 0.503], [0.883, 0.512], [0.879, 0.766], [0.466, 0.927], [0.104, 0.755], [0.102, 0.51], [0.075, 0.498]]), w, h, 0.8);
  for (let i = 0; i < w * h; i += 1) {
    // the table's white, seen through the bow, becomes the lid in its shadow
    const gap = (solid[i] / 255) * (1 - data[i * 4 + 3] / 255);
    const l = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3;
    [0.62, 0.1, 0.14].forEach((c, k) => { data[i * 4 + k] = data[i * 4 + k] * (1 - gap) + l * c * gap; });
    data[i * 4 + 3] = Math.min(body[i], Math.max(solid[i], data[i * 4 + 3]));
  }
  const lidShape = await shape(poly([[0, 0], [1, 0], [1, 0.507], [0.908, 0.507], [0.466, 0.664], [0.44, 0.658], [0.07, 0.5], [0, 0.5]]), w, h, 0.7);
  const crop = { left: 60, top: Math.round(h * 0.17), width: 860, height: Math.round(h * 0.78) };
  const part = (keep) => { const c = Buffer.from(data); for (let i = 0; i < w * h; i += 1) c[i * 4 + 3] = Math.round((c[i * 4 + 3] * keep(lidShape[i])) / 255); return c; };
  await save(data, info, 'present.webp', (x) => x.extract(crop));
  await save(part((v) => v), info, 'present-lid.webp', (x) => x.extract(crop));
  await save(part((v) => 255 - v), info, 'present-box.webp', (x) => x.extract(crop));
}
// the wax seal
if (wanted('seal')) {
  const file = await photo(36824942);
  const { data, info } = await rgba(sharp(file).extract({ left: Math.round(6192 * 0.296), top: Math.round(4128 * 0.54), width: 545, height: 620 }).resize({ width: 320 }));
  const middle = await shape('<ellipse cx="500" cy="500" rx="370" ry="400" fill="#fff"/>', info.width, info.height);
  for (let i = 0; i < info.width * info.height; i += 1) data[i * 4 + 3] = Math.max(middle[i], 255 * step(0.3, 0.5, (data[i * 4] - data[i * 4 + 1]) / Math.max(1, data[i * 4])));
  await save(data, info, 'seal.webp');
}
// the pine sprig: whatever is darker than its white table, so its thin needles stay thin
if (wanted('sprig')) {
  const { data, info } = await rgba(sharp(await photo(10349674)).extract({ left: 215, top: 0, width: 725, height: 1480 }).resize({ width: 420 }));
  const { width: w, height: h } = info;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = (y * w + x) * 4;
    const a = step(0.12, 0.45, 1 - Math.min(data[i], data[i + 1], data[i + 2]) / 236);
    // the other branch comes in at the left
    const other = (x / w < 0.3 && y / h > 0.72) || (x / w < 0.06 && y / h > 0.35) ? 0 : 1;
    for (let k = 0; k < 3; k += 1) data[i + k] = clamp((data[i + k] - (1 - a) * 238) / Math.max(a, 0.05), 0, 255);
    data[i + 3] = 255 * a * other * step(0, 0.05, y / h) * step(1, 0.93, y / h);
  }
  await save(data, info, 'sprig.webp');
}
// the desk the card is written on: the bare wood beside the envelopes
if (wanted('wood')) await sharp(await photo(36824942)).extract({ left: 0, top: 0, width: 1980, height: 900 }).resize({ width: 1600 }).modulate({ brightness: 1.1 }).webp({ quality: 74 }).toFile(path.join(OUT, 'wood.webp'));
if (wanted('paper')) await sharp(await photo(5425653)).extract({ left: 100, top: 1350, width: 1300, height: 900 }).resize({ width: 900 }).modulate({ brightness: 1.12, saturation: 0.7 }).webp({ quality: 74 }).toFile(path.join(OUT, 'paper.webp'));
if (wanted('wreath')) await sharp(await photo(1708842)).extract({ left: 1240, top: 120, width: 2300, height: 2400 }).resize({ width: 800 }).modulate({ brightness: 1.05 }).webp({ quality: 78 }).toFile(path.join(OUT, 'wreath.webp'));
if (wanted('card-front')) await sharp(await photo(3551230)).extract({ left: 380, top: 1150, width: 2200, height: 2882 }).resize({ width: 800 }).modulate({ brightness: 1.15, saturation: 1.08 }).webp({ quality: 80 }).toFile(path.join(OUT, 'card-front.webp'));
console.log('done');
