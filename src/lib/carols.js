// Christmas carols on a music box, played by the browser itself: old tunes that belong to everyone (Silent Night 1818,
// Jingle Bells 1857, We Wish You a Merry Christmas, traditional), written out below as notes. No recordings or downloads.
import { useEffect, useSyncExternalStore } from 'react';

// note:beats, bars split by | · chords: one a bar · lead: beats before the first full bar
export const CAROLS = [
  {
    id: 'silent', name: 'Silent Night', bpm: 92, meter: 3, lead: 0,
    tune: `G4:1.5 A4:.5 G4:1|E4:3|G4:1.5 A4:.5 G4:1|E4:3|D5:2 D5:1|B4:3|C5:2 C5:1|G4:3|A4:2 A4:1|C5:1.5 B4:.5 A4:1|G4:1.5 A4:.5 G4:1|E4:3|
      A4:2 A4:1|C5:1.5 B4:.5 A4:1|G4:1.5 A4:.5 G4:1|E4:3|D5:2 D5:1|F5:1.5 D5:.5 B4:1|C5:3|E5:3|C5:1 G4:1 E4:1|G4:1.5 F4:.5 D4:1|C4:3|-:3`,
    chords: 'C C C C G G C C F F C C F F C C G G C C C G C C',
  },
  {
    id: 'jingle', name: 'Jingle Bells', bpm: 168, meter: 4, lead: 0,
    tune: `G4:1 E5:1 D5:1 C5:1|G4:3 G4:.5 G4:.5|G4:1 E5:1 D5:1 C5:1|A4:4|A4:1 F5:1 E5:1 D5:1|B4:4|G5:1 G5:1 F5:1 D5:1|E5:4|
      G4:1 E5:1 D5:1 C5:1|G4:4|G4:1 E5:1 D5:1 C5:1|A4:3 A4:1|A4:1 F5:1 E5:1 D5:1|G5:1 G5:1 G5:1 G5:1|A5:1 G5:1 F5:1 D5:1|C5:2 G5:2|
      E5:1 E5:1 E5:2|E5:1 E5:1 E5:2|E5:1 G5:1 C5:1.5 D5:.5|E5:4|F5:1 F5:1 F5:1.5 F5:.5|F5:1 E5:1 E5:1 E5:.5 E5:.5|E5:1 D5:1 D5:1 E5:1|D5:2 G5:2|
      E5:1 E5:1 E5:2|E5:1 E5:1 E5:2|E5:1 G5:1 C5:1.5 D5:.5|E5:4|F5:1 F5:1 F5:1.5 F5:.5|F5:1 E5:1 E5:1 E5:.5 E5:.5|G5:1 G5:1 F5:1 D5:1|C5:4`,
    chords: 'C C C F F G G C C C C F F G G C C C C C F C D G C C C C F C G C',
  },
  {
    id: 'wish', name: 'We Wish You a Merry Christmas', bpm: 144, meter: 3, lead: 1,
    tune: `G4:1|C5:1 C5:.5 D5:.5 C5:.5 B4:.5|A4:1 A4:1 A4:1|D5:1 D5:.5 E5:.5 D5:.5 C5:.5|B4:1 G4:1 G4:1|E5:1 E5:.5 F5:.5 E5:.5 D5:.5|C5:1 A4:1 G4:.5 G4:.5|A4:1 D5:1 B4:1|C5:2 G4:1|
      C5:1 C5:1 C5:1|B4:2 B4:1|C5:1 B4:1 A4:1|G4:2 D5:1|E5:1 D5:1 C5:1|G5:1 G4:1 G4:.5 G4:.5|A4:1 D5:1 B4:1|C5:3`,
    chords: 'C F D G E Am G C C G D G C C G C',
  },
];
const CHORDS = { C: ['C3', 'G3', 'E4'], G: ['G2', 'D3', 'B3'], F: ['F2', 'C3', 'A3'], D: ['D3', 'A3', 'F#4'], E: ['E2', 'B2', 'G#3'], Am: ['A2', 'E3', 'C4'] };
const STEP = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
export const hz = (n) => 440 * 2 ** ((STEP[n.slice(0, -1)] + (Number(n.slice(-1)) + 1) * 12 - 69) / 12);

// a carol → its notes in order: { at, freq, loud } in beats, and how long it is
export function notesOf(c) {
  const out = [];
  let at = 0;
  for (const n of c.tune.split(/[|\s]+/).filter(Boolean)) {
    const [p, len] = n.split(':');
    if (p !== '-') out.push({ at, freq: hz(p) * 2, loud: 1 });
    at += Number(len);
  }
  c.chords.split(' ').forEach((name, i) => {
    const [root, ...rest] = CHORDS[name];
    for (let b = 0; b < c.meter; b += 1) out.push({ at: c.lead + i * c.meter + b, freq: hz(b === 0 ? root : rest[(b - 1) % rest.length]) * 2, loud: b === 0 ? 0.42 : 0.24 });
  });
  return { notes: out.sort((a, b) => a.at - b.at), beats: at };
}

let state = { on: false, id: CAROLS[0].id };
const listeners = new Set();
const set = (next) => { state = { ...state, ...next }; listeners.forEach((f) => f()); };
let ctx = null;
let out = null;
let timer = null;
let song = null; // { notes, beats, i, start } while playing
let holders = 0;

function setup() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (ctx || !AC) return !!ctx;
  ctx = new AC();
  out = ctx.createGain();
  out.gain.value = 0.5;
  // a small room's echo
  const len = Math.floor(ctx.sampleRate * 1.8);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
  }
  const room = ctx.createConvolver();
  room.buffer = buf;
  const wet = ctx.createGain();
  wet.gain.value = 0.22;
  const limit = ctx.createDynamicsCompressor();
  out.connect(limit);
  out.connect(room).connect(wet).connect(limit);
  limit.connect(ctx.destination);
  return true;
}
// one plucked tooth of the comb: a clear tone with two bright, quickly fading ones over it
function pluck(freq, t, loud) {
  for (const [ratio, vol, ring] of [[1, 0.3, 1.9], [3.01, 0.07, 0.5], [6.27, 0.03, 0.16]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = freq * ratio;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * loud, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + ring + 0.05);
  }
}
function ahead() {
  if (!song || ctx.state !== 'running') return;
  const beat = 60 / song.bpm;
  for (;;) {
    if (song.i >= song.notes.length) { // then the next carol, after a breath
      const from = song.start + (song.beats + 3) * beat;
      if (from > ctx.currentTime + 0.35) return;
      const next = CAROLS[(CAROLS.findIndex((c) => c.id === state.id) + 1) % CAROLS.length];
      song = { ...notesOf(next), bpm: next.bpm, i: 0, start: from };
      set({ id: next.id });
      return;
    }
    const n = song.notes[song.i];
    const t = song.start + n.at * beat;
    if (t > ctx.currentTime + 0.35) return;
    if (t > ctx.currentTime - 0.05) pluck(n.freq, Math.max(t, ctx.currentTime), n.loud);
    song.i += 1;
  }
}
export function playCarol(id = state.id) {
  if (!setup()) return;
  const c = CAROLS.find((x) => x.id === id) || CAROLS[0];
  ctx.resume?.().catch(() => {});
  out.gain.cancelScheduledValues(ctx.currentTime);
  out.gain.setValueAtTime(0.5, ctx.currentTime);
  song = { ...notesOf(c), bpm: c.bpm, i: 0, start: ctx.currentTime + 0.15 };
  clearInterval(timer);
  timer = setInterval(ahead, 80);
  set({ on: true, id: c.id });
}
export const carolOn = () => state.on; // right now (useCarol: as of the last render)
export function stopCarol() {
  clearInterval(timer);
  song = null;
  if (ctx) out.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  set({ on: false });
}

// What's playing, for as long as something of Christmas is on screen: the music stops when the last of it goes,
// and pauses while the app is hidden
export function useCarol() {
  useEffect(() => {
    holders += 1;
    const hush = () => { if (ctx && song) (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}); };
    // browsers keep sound back until the first tap: let it through then
    const wake = () => { if (ctx && song && ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
    document.addEventListener('visibilitychange', hush);
    document.addEventListener('pointerup', wake);
    document.addEventListener('keydown', wake);
    return () => {
      document.removeEventListener('visibilitychange', hush);
      document.removeEventListener('pointerup', wake);
      document.removeEventListener('keydown', wake);
      holders -= 1;
      setTimeout(() => { if (!holders && song) stopCarol(); }, 0);
    };
  }, []);
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state, () => state);
}
