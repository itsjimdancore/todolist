'use client';
import { memo, useEffect, useState } from 'react';
import { TOP, TREE, firRun } from './tree';
import './christmas.css';

const GREENS = ['#0d3a2a', '#17543a', '#2b7650'];
const MANTEL = firRun(400, 3, 25);
const SILL = firRun(290, 9, 20);

const Fir = ({ parts }) => parts.map((d, i) => <path key={i} d={d} stroke={GREENS[i]} strokeWidth="2.6" fill="none" strokeLinecap="round" />);

// Everything's colours and shading, once per drawing
function Defs() {
  const ball = (id, a, b, c) => (
    <radialGradient id={`xm-${id}`} cx=".34" cy=".3" r=".8"><stop offset="0" stopColor={a} /><stop offset=".45" stopColor={b} /><stop offset="1" stopColor={c} /></radialGradient>
  );
  const down = (id, a, b) => <linearGradient id={`xm-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>;
  const glow = (id, c, o = 0.9) => <radialGradient id={`xm-${id}`}><stop offset="0" stopColor={c} stopOpacity={o} /><stop offset=".35" stopColor={c} stopOpacity={o * 0.36} /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>;
  return (
    <defs>
      {ball('ruby', '#ff9a9a', '#c4243a', '#5c0a18')}
      {ball('gold', '#fff3c9', '#dba63f', '#7a4d10')}
      {ball('pearl', '#ffffff', '#e8dccb', '#9b8a78')}
      {ball('pine', '#9fe0cf', '#1f7a6b', '#083a34')}
      {ball('rose', '#ffd9d9', '#d98a8f', '#7d3c46')}
      {down('wall', '#33504b', '#3f5f57')}
      {down('panel', '#2c4742', '#294039')}
      {down('floor', '#7c5236', '#4b2e1f')}
      {down('sky', '#0c1a38', '#33507e')}
      {down('stone', '#efe6d8', '#cfc1ad')}
      {down('sofa', '#d9c8ae', '#b39d80')}
      {down('throw', '#a5343f', '#7a2230')}
      {down('flame', '#ffb347', '#e8501c')}
      {down('trunk', '#5a3b26', '#34200f')}
      <linearGradient id="xm-curtain" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#8f2f3a" /><stop offset=".3" stopColor="#b5424d" /><stop offset=".55" stopColor="#84283a" /><stop offset=".8" stopColor="#ad3c49" /><stop offset="1" stopColor="#74212f" /></linearGradient>
      {glow('warm', '#ffc873', 0.85)}
      {glow('fire', '#ff8f3a', 0.95)}
      {glow('bulb', '#ffe2a3', 1)}
      <radialGradient id="xm-shade" cx=".5" cy=".5" r=".75"><stop offset=".45" stopColor="#0a0d18" stopOpacity="0" /><stop offset="1" stopColor="#0a0d18" stopOpacity=".62" /></radialGradient>
    </defs>
  );
}

// ---- the tree (its foot at 0, 0)
const Tree = memo(function Tree() {
  return (
    <g>
      <ellipse cx="0" cy="8" rx="250" ry="26" fill="#000" opacity=".28" />
      <path d="M-20 -110h40l6 82h-52z" fill="url(#xm-trunk)" />
      {/* a woven basket for a stand */}
      <path d="M-78 -48h156l-15 58q-63 14 -126 0z" fill="#a67c4e" />
      <path d="M-76 -36h152M-73 -22h146M-70 -8h140" stroke="#7b5733" strokeWidth="4" strokeDasharray="13 7" fill="none" />
      <path d="M-82 -52h164v9h-164z" fill="#c19564" rx="4" />
      <path d={`M0 ${TOP + 8}L-262 -96Q0 -52 262 -96Z`} fill="#0a2c20" />
      {TREE.boughs.map((shades, i) => <g key={i}>{shades.map((d, s) => d && <path key={s} d={d} stroke={GREENS[s]} strokeWidth="2.7" fill="none" strokeLinecap="round" />)}</g>)}
      {TREE.garland.map((d, i) => (
        <g key={i} fill="none" strokeLinecap="round">
          <path d={d} stroke="#6f4a12" strokeWidth="7" opacity=".5" transform="translate(0 3)" />
          <path d={d} stroke="#e4b954" strokeWidth="6" strokeDasharray=".1 8.5" />
          <path d={d} stroke="#fff0bd" strokeWidth="2.4" strokeDasharray=".1 8.5" transform="translate(-1 -1.4)" />
        </g>
      ))}
      {TREE.baubles.map((b, i) => (
        <g key={i} transform={`translate(${b.x} ${b.y})`}>
          <g>
            <path d={`M0 ${-b.s - 11}V${-b.s}`} stroke="#d9b45b" strokeWidth="1.4" />
            <rect x="-3.4" y={-b.s - 4} width="6.8" height="5.4" rx="1.4" fill="#d9b45b" />
            <circle r={b.s} fill={`url(#xm-${b.k})`} />
            {i % 3 === 0 && <path d={`M${-b.s * 0.93} ${b.s * 0.2}Q0 ${b.s * 0.62} ${b.s * 0.93} ${b.s * 0.2}`} stroke="#fff" strokeOpacity=".5" strokeWidth="1.8" fill="none" />}
            <ellipse cx={-b.s * 0.34} cy={-b.s * 0.4} rx={b.s * 0.22} ry={b.s * 0.14} fill="#fff" opacity=".75" transform="rotate(-35)" />
          </g>
        </g>
      ))}
    </g>
  );
});
// its lights and star, drawn above the room's dusk so they really glow
const TreeLights = memo(function TreeLights() {
  return (
    <g>
      <circle className="xm-lit" cx="0" cy="-400" r="620" fill="url(#xm-warm)" opacity=".5" style={{ '--on': '300ms', '--full': 0.42 }} />
      {[0, 1, 2, 3, 4].map((g) => (
        <g key={g}>
          {TREE.lights.filter((b) => b.g === g).map((b, i) => <circle key={i} cx={b.x} cy={b.y} r={3.6 * b.s} fill="#d8c9a4" opacity=".55" />)}
          <g className={`xm-tw g${g}`}>
            {TREE.lights.filter((b) => b.g === g).map((b, i) => (
              <g key={i} className="xm-lit" style={{ '--on': `${b.on}ms` }}>
                <circle cx={b.x} cy={b.y} r={20 * b.s} fill={b.c} opacity=".13" /><circle cx={b.x} cy={b.y} r={11 * b.s} fill={b.c} opacity=".3" />
                <circle cx={b.x} cy={b.y} r={4.6 * b.s} fill={b.c} /><circle cx={b.x} cy={b.y} r={2.2 * b.s} fill="#fffdf5" />
              </g>
            ))}
          </g>
        </g>
      ))}
      <g transform={`translate(0 ${TOP - 6})`}>
        <circle className="xm-lit" r="130" fill="url(#xm-bulb)" style={{ '--on': '1400ms', '--full': 0.8 }} />
        <path d="M0 -46L12 -15L45 -13L19 7L28 39L0 21L-28 39L-19 7L-45 -13L-12 -15Z" fill="#c8963a" />
        <path d="M0 -46L0 0L12 -15ZM45 -13L0 0L19 7ZM28 39L0 0L0 21ZM-28 39L0 0L-19 7ZM-45 -13L0 0L-12 -15Z" fill="#f0cf7f" />
        <path className="xm-lit" d="M0 -46L12 -15L45 -13L19 7L28 39L0 21L-28 39L-19 7L-45 -13L-12 -15Z" fill="#fff3cc" style={{ '--on': '1400ms', '--full': 0.85 }} />
      </g>
    </g>
  );
});

// ---- the window, with the night outside (snow is laid over it by CSS)
function Window() {
  return (
    <g>
      <rect x="-14" y="-14" width="318" height="388" rx="4" fill="#e9dfd0" />
      <rect width="290" height="360" fill="url(#xm-sky)" />
      <circle cx="222" cy="74" r="25" fill="#fbf3dc" /><circle cx="222" cy="74" r="62" fill="#fbf3dc" opacity=".1" />
      {[[40, 50], [96, 92], [150, 40], [70, 150], [182, 130], [256, 158], [122, 176]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 2 ? 1.5 : 2.2} fill="#fff" opacity=".8" />)}
      <path d="M0 262Q70 216 150 250T290 226V360H0Z" fill="#8ea7cc" /><path d="M0 306Q90 262 180 296T290 282V360H0Z" fill="#dfe9f7" />
      {[[48, 288, 1], [92, 296, 0.7], [236, 280, 1.15]].map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${s})`}><path d="M0 -78L20 -40H10L28 -8H-28L-10 -40H-20Z" fill="#1d3c4f" /><path d="M0 -78L9 -61L0 -56L-9 -61Z" fill="#fff" /></g>
      ))}
      <path d="M145 0V360M0 130H290M0 245H290" stroke="#e9dfd0" strokeWidth="9" />
      <rect x="-30" y="372" width="350" height="20" rx="3" fill="#f3eadc" /><rect x="-30" y="389" width="350" height="7" fill="#000" opacity=".18" />
      <path d="M-62 -34Q-28 150 -66 420H-8Q22 170 10 -34Z" fill="url(#xm-curtain)" /><path d="M352 -34Q318 150 356 420H298Q268 170 280 -34Z" fill="url(#xm-curtain)" />
      <rect x="-80" y="-46" width="450" height="13" rx="6" fill="#b98d45" /><circle cx="-82" cy="-40" r="11" fill="#d9ae62" /><circle cx="372" cy="-40" r="11" fill="#d9ae62" />
      <g transform="translate(0 370)"><Fir parts={SILL} /></g>
      {[40, 145, 250].map((x) => <Candle key={x} x={x} y={366} h={x === 145 ? 50 : 34} />)}
    </g>
  );
}
function WindowSnow() {
  return (
    <g>
      <clipPath id="xm-pane"><rect width="290" height="312" /></clipPath>
      <g clipPath="url(#xm-pane)">
        {Array.from({ length: 24 }, (_, i) => <circle key={i} className="xm-flake" cx={(i * 37) % 290} cy="-8" r={1.6 + (i % 4) * 0.7} style={{ animationDelay: `${-((i * 1.7) % 9)}s`, animationDuration: `${6 + (i % 5)}s` }} />)}
      </g>
      <path d="M145 0V312M0 130H290M0 245H290" stroke="#e9dfd0" strokeWidth="9" />
      {[40, 145, 250].map((x) => <Flame key={x} x={x} y={366} h={x === 145 ? 50 : 34} />)}
    </g>
  );
}
function Flame({ x, y, h }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cy={-h - 12} r="34" fill="url(#xm-warm)" opacity=".6" /><path className="xm-candle" d={`M0 ${-h - 24}Q8 ${-h - 9} 0 ${-h - 2}Q-8 ${-h - 9} 0 ${-h - 24}Z`} fill="#ffdc8a" />
    </g>
  );
}
function Candle({ x, y, h }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-8" y={-h} width="16" height={h} rx="3" fill="#f7efe0" /><rect x="3" y={-h} width="5" height={h} rx="2" fill="#d8c8ad" />
    </g>
  );
}

// ---- the fireplace, its mantel dressed, two stockings with our initials
function Stocking({ x, letter, color }) {
  return (
    <g transform={`translate(${x} 0)`}><g>
      <path d="M-25 22V96Q-26 116 -46 124Q-66 134 -56 152Q-48 164 -26 158Q12 150 22 128Q27 116 25 22Z" fill={color} />
      <path d="M-56 152Q-48 164 -26 158L-34 134Q-50 134 -56 152Z" fill="#f3eadc" opacity=".9" />
      <rect x="-31" y="4" width="62" height="30" rx="9" fill="#f8f1e4" /><path d="M20 5q9 -16 -4 -18" stroke="#f3eadc" strokeWidth="4" fill="none" />
      <text x="0" y="82" textAnchor="middle" className="xm-initial">{letter}</text>
    </g></g>
  );
}
const MANTEL_CANDLES = [[34, 62], [76, 42], [326, 42], [368, 66]];
const Fire = memo(function Fire() {
  return (
    <g>
      <clipPath id="xm-hearth"><path d="M80 426V170Q80 98 200 98Q320 98 320 170V426Z" /></clipPath>
      <g clipPath="url(#xm-hearth)"><circle cx="200" cy="370" r="210" fill="url(#xm-fire)" className="xm-hearth" /></g>
      <g transform="translate(200 396)">
        <g className="xm-flames">
          <path className="f1" d="M-68 0Q-82 -66 -44 -96Q-46 -54 -22 -36Q-18 -110 14 -156Q14 -92 42 -72Q54 -98 48 -120Q90 -66 66 0Z" fill="url(#xm-flame)" />
          <path className="f2" d="M-44 0Q-54 -44 -28 -66Q-24 -34 -8 -26Q-2 -78 18 -104Q18 -58 38 -44Q56 -28 44 0Z" fill="#ffc247" />
          <path className="f3" d="M-22 0Q-26 -26 -8 -42Q-2 -20 6 -24Q12 -48 18 -56Q30 -22 24 0Z" fill="#fff0b8" />
        </g>
      </g>
      <g transform="translate(200 404)">
        <rect x="-86" y="-14" width="172" height="25" rx="12" fill="#5d3a22" /><rect x="-66" y="-31" width="126" height="22" rx="11" fill="#74492c" transform="rotate(-6)" />
        <circle cx="-80" cy="-2" r="11" fill="#c99a68" /><circle cx="80" cy="-2" r="11" fill="#c99a68" />
      </g>
      {MANTEL_CANDLES.map(([x, h]) => <Flame key={x} x={x} y={-30} h={h} />)}
    </g>
  );
});
// breast: the wall above it built out to the ceiling (on a phone the window is up there instead)
function Fireplace({ letters, breast }) {
  return (
    <g>
      {breast && <rect x="40" y="-420" width="320" height="420" fill="#e2d6c4" />}
      <rect x="0" y="0" width="400" height="430" fill="url(#xm-stone)" />
      {Array.from({ length: 6 }, (_, r) => <path key={r} d={`M0 ${70 + r * 62}H400`} stroke="#b7a78f" strokeWidth="2" opacity=".6" />)}
      <path d="M74 430V170Q74 92 200 92Q326 92 326 170V430Z" fill="#1b100c" />
      <path d="M74 430V170Q74 92 200 92Q326 92 326 170V430" fill="none" stroke="#a8967d" strokeWidth="11" />
      <g transform="translate(200 404)">
        <rect x="-86" y="-14" width="172" height="25" rx="12" fill="#5d3a22" /><rect x="-66" y="-31" width="126" height="22" rx="11" fill="#74492c" transform="rotate(-6)" />
        <circle cx="-80" cy="-2" r="11" fill="#c99a68" /><circle cx="80" cy="-2" r="11" fill="#c99a68" />
      </g>
      <rect x="-34" y="426" width="468" height="26" rx="4" fill="#c4b49c" />
      <Stocking x={66} letter={letters[0]} color="#9c2b38" /><Stocking x={344} letter={letters[1]} color="#1f5a48" />
      <rect x="-24" y="-24" width="448" height="30" rx="4" fill="#7b4f31" /><rect x="-24" y="-24" width="448" height="8" rx="4" fill="#a06b45" />
      <g transform="translate(0 -26)"><Fir parts={MANTEL} /></g>
      {MANTEL_CANDLES.map(([x, h]) => <Candle key={x} x={x} y={-30} h={h} />)}
      {/* us, above the fire */}
      <g transform="translate(200 -152) scale(.74)">
        <rect x="-104" y="-122" width="208" height="248" rx="4" fill="#b98a42" /><rect x="-94" y="-112" width="188" height="228" fill="#f6eedf" /><rect x="-78" y="-96" width="156" height="196" fill="#c9a08a" />
        <circle cx="30" cy="-52" r="28" fill="#ffd9a0" /><path d="M-78 40Q-20 10 78 48V100H-78Z" fill="#7c4a4a" />
        <path d="M-40 100V34Q-40 6 -18 6Q4 6 5 34V100Z" fill="#34222b" /><circle cx="-18" cy="-14" r="17" fill="#34222b" />
        <path d="M-2 100V44Q0 20 20 20Q42 20 43 46V100Z" fill="#4c2d38" /><circle cx="16" cy="1" r="16" fill="#4c2d38" /><path d="M0 -2Q0 -20 18 -18Q36 -16 34 8Q38 26 32 32Q30 12 24 -6Q10 -8 0 -2Z" fill="#4c2d38" />
      </g>
    </g>
  );
}

function Sofa() {
  const cushion = (x, y, rot, a, b, kind) => (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <path d="M-44 -42Q0 -52 44 -42Q53 0 44 42Q0 52 -44 42Q-53 0 -44 -42Z" fill={a} />
      {kind === 'star' ? <path d="M0 -24L7 -8L24 -7L11 4L15 21L0 12L-15 21L-11 4L-24 -7L-7 -8Z" fill={b} /> : <path d="M-46 -16H46M-47 0H47M-46 16H46M-20 -46V46M0 -48V48M20 -46V46" stroke={b} strokeWidth="4" opacity=".55" />}
    </g>
  );
  return (
    <g>
      <ellipse cx="245" cy="246" rx="285" ry="17" fill="#000" opacity=".3" />
      <path d="M36 224v24M454 224v24" stroke="#5b3b24" strokeWidth="15" strokeLinecap="round" />
      <path d="M40 130V38Q40 0 86 0H404Q450 0 450 38V130Z" fill="url(#xm-sofa)" /><path d="M245 6V130" stroke="#9a8569" strokeWidth="3" />
      <rect x="30" y="122" width="430" height="62" rx="18" fill="#dccbb1" /><path d="M245 124V182" stroke="#a08a6d" strokeWidth="3" />
      <rect x="26" y="172" width="438" height="58" rx="10" fill="#b39d80" />
      <path d="M-14 104Q-14 66 22 66Q58 66 58 104V230H-14Z" fill="url(#xm-sofa)" /><path d="M432 104Q432 66 468 66Q504 66 504 104V230H432Z" fill="url(#xm-sofa)" />
      {cushion(112, 86, -9, '#9c2b38', '#f3dfb4', 'star')}{cushion(176, 92, 8, '#f0e6d4', '#9c2b38', 'plaid')}{cushion(392, 88, 10, '#1f5a48', '#f0d79a', 'star')}
      <path d="M268 -6H354Q362 80 356 128L362 206H262Q270 130 262 128Q272 60 268 -6Z" fill="url(#xm-throw)" />
      <path d="M284 -6Q288 90 280 206M311 -6V206M338 -6Q334 90 344 206M266 36H358M264 92H359M262 150H359" stroke="#efd9a8" strokeWidth="3" opacity=".5" fill="none" />
      <path d="M264 206v15M280 206v17M296 206v15M312 206v17M328 206v15M344 206v17M360 206v15" stroke="#a5343f" strokeWidth="4" />
    </g>
  );
}

function Present({ x, y, w, h, fill, ribbon, onClick, label }) {
  const c = w / 2;
  const act = onClick ? { role: 'button', tabIndex: 0, 'aria-label': label, className: 'xm-gift', onClick, onKeyDown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick()) } : {};
  return (
    <g transform={`translate(${x} ${y})`} {...act}>
      <ellipse cx={c} cy={h} rx={w * 0.6} ry="9" fill="#000" opacity=".3" />
      <rect y="0" width={w} height={h} rx="4" fill={fill} /><rect x={w * 0.72} width={w * 0.28} height={h} rx="4" fill="#000" opacity=".13" />
      <rect x={c - 7} width="14" height={h} fill={ribbon} /><rect x="-5" y="-6" width={w + 10} height="22" rx="4" fill={fill} /><rect x="-5" y="12" width={w + 10} height="4" fill="#000" opacity=".16" /><rect x={c - 7} y="-6" width="14" height="22" fill={ribbon} />
      <path d={`M${c} -6Q${c - 38} -44 ${c - 40} -16Q${c - 34} -2 ${c} -6Q${c + 38} -44 ${c + 40} -16Q${c + 34} -2 ${c} -6Z`} fill={ribbon} /><circle cx={c} cy="-8" r="7" fill={ribbon} stroke="#000" strokeOpacity=".2" />
    </g>
  );
}
function Presents({ onGift, giftLabel }) {
  return (
    <g>
      <Present x={-232} y={-58} w={100} h={76} fill="#1f5a48" ribbon="#e6c26a" />
      <Present x={118} y={-92} w={92} h={112} fill="#e9dcc4" ribbon="#a32c3a" />
      <Present x={186} y={-40} w={96} h={68} fill="#274a75" ribbon="#e9dcc4" />
      <Present x={-150} y={-24} w={82} h={60} fill="#d8b160" ribbon="#7a1f2d" />
      {/* hers: in front, the one that opens */}
      <Present x={-34} y={-46} w={124} h={92} fill="#a82a3a" ribbon="#f3cf78" onClick={onGift} label={giftLabel} />
    </g>
  );
}

// a string of lights along the top of the wall: w wide
function StringLights({ w, swags }) {
  const step = w / swags;
  const out = [];
  for (let i = 0; i < swags; i += 1) for (let k = 0; k < 7; k += 1) {
    const t = (k + 0.5) / 7;
    out.push({ x: (i + t) * step, y: 4 * 46 * t * (1 - t), i: i * 7 + k });
  }
  return (
    <g>
      {Array.from({ length: swags }, (_, i) => <path key={i} d={`M${i * step} 0Q${(i + 0.5) * step} 92 ${(i + 1) * step} 0`} stroke="#1d2f2b" strokeWidth="2.5" fill="none" />)}
      {out.map((b) => (
        <g key={b.i} transform={`translate(${b.x} ${b.y + 7})`}>
          <circle r="4" fill="#d8c9a4" opacity=".6" />
          <g className="xm-lit" style={{ '--on': `${200 + b.i * 28}ms` }}><g><circle r="24" fill="#ffd68a" opacity=".14" /><circle r="12" fill="#ffd68a" opacity=".3" /><circle r="5" fill="#fff0cd" /></g></g>
        </g>
      ))}
    </g>
  );
}

const Rug = ({ rx, ry }) => (
  <g><ellipse rx={rx} ry={ry} fill="#7d2632" /><ellipse rx={rx * 0.9} ry={ry * 0.86} fill="none" stroke="#e8cf9a" strokeWidth="5" /><ellipse rx={rx * 0.8} ry={ry * 0.73} fill="#93323d" /><ellipse rx={rx * 0.5} ry={ry * 0.45} fill="none" stroke="#e8cf9a" strokeWidth="4" strokeDasharray="17 12" /></g>
);

// Where things stand: beside each other on a wide screen, stacked closer on a phone held upright
const WIDE = { w: 1600, h: 1000, floor: 742, window: [150, 122, 1], fire: [1090, 316, 1], sofa: [28, 566, 1.02], tree: [790, 842, 0.93], rug: [800, 900, 470, 74], swags: 7 };
const TALL = { w: 820, h: 1640, floor: 1130, window: [124, 150, 0.52], fire: [36, 777, 0.82], sofa: [-196, 1290, 0.96], tree: [502, 1262, 1.02], rug: [470, 1392, 420, 108], swags: 4 };

// The sitting room of our dream home. on: the lights · letters: the two initials on the stockings
// onGift: her present can be opened (tapping it does the same as the button)
export default function LivingRoom({ on = true, letters = ['', ''], onGift = null, giftLabel = 'Open the present', tall: fixed = null, className = '' }) {
  const [tall, setTall] = useState(() => fixed ?? (typeof window !== 'undefined' && window.innerWidth < window.innerHeight * 0.92));
  useEffect(() => {
    if (fixed !== null) { setTall(fixed); return undefined; }
    const go = () => setTall(window.innerWidth < window.innerHeight * 0.92);
    window.addEventListener('resize', go);
    go();
    return () => window.removeEventListener('resize', go);
  }, [fixed]);
  const L = tall ? TALL : WIDE;
  const box = { viewBox: `0 0 ${L.w} ${L.h}`, preserveAspectRatio: 'xMidYMid slice' };
  // Two drawings, one over the other: the room itself, drawn once, and everything that glows or moves
  return (
    <div className={`xm-room ${on ? 'on' : 'off'} ${className}`} role="group"
      aria-label={`A sitting room with a decorated Christmas tree, a fire and stockings. The lights are ${on ? 'on' : 'off'}.`}>
      <Still L={L} box={box} tall={tall} a={letters[0]} b={letters[1]} />
      <svg {...box} aria-hidden={onGift ? undefined : true}>
        <g transform={at(L.window)}><WindowSnow /></g>
        <g transform={at(L.fire)}><Fire /></g>
        {/* the hour: dusk when the lights are off, lit by the fire alone */}
        <rect className="xm-dusk" width={L.w} height={L.h} fill="#0a1026" />
        <g transform={at(L.fire)} className="xm-firelight"><circle cx="200" cy="350" r="560" fill="url(#xm-fire)" /></g>
        <g transform={at(L.tree)}><TreeLights /></g>
        <g transform="translate(0 26)"><StringLights w={L.w} swags={L.swags} /></g>
        {/* not dimmed by the dusk, so hers can be found */}
        <g transform={at(L.tree)}><Presents onGift={onGift} giftLabel={giftLabel} /></g>
      </svg>
    </div>
  );
}

const at = ([x, y, s = 1]) => `translate(${x} ${y}) scale(${s})`;
const Still = memo(function Still({ L, box, tall, a, b }) {
  return (
    <svg {...box} aria-hidden="true">
      <Defs />
      <rect width={L.w} height={L.floor} fill="url(#xm-wall)" />
      {Array.from({ length: Math.ceil(L.w / 200) }, (_, i) => <rect key={i} x={i * 200 + 16} y={L.floor - 178} width="168" height="138" rx="3" fill="url(#xm-panel)" stroke="#496b62" strokeWidth="3" />)}
      <rect y={L.floor - 208} width={L.w} height="13" fill="#4b6e65" /><rect y={L.floor - 24} width={L.w} height="24" fill="#e6dccb" />
      <rect y={L.floor} width={L.w} height={L.h - L.floor} fill="url(#xm-floor)" />
      {Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${(L.w / 2) + (i - 5) * L.w * 0.11} ${L.floor}L${(L.w / 2) + (i - 5) * L.w * 0.24} ${L.h}`} stroke="#38200f" strokeWidth="3" opacity=".45" />)}
      <g transform={at(L.window)}><Window /></g>
      <g transform={at(L.fire)}><Fireplace letters={[a, b]} breast={!tall} /></g>
      {!tall && <g transform={at(L.sofa)}><Sofa /></g>}
      <g transform={`translate(${L.rug[0]} ${L.rug[1]})`}><Rug rx={L.rug[2]} ry={L.rug[3]} /></g>
      <g transform={at(L.tree)}><Tree /></g>
      {tall && <g transform={at(L.sofa)}><Sofa /></g>}
      <rect width={L.w} height={L.h} fill="url(#xm-shade)" />
    </svg>
  );
}, (p, q) => p.tall === q.tall && p.a === q.a && p.b === q.b);
