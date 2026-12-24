'use client';
// The printed parts of the Christmas card: the picture on the front, the wreath inside the cover, the swag over the words.
import { seasonYear } from '@/lib/christmas';

const r1 = (n) => Math.round(n * 10) / 10;
// the same "random" every time, so the card never changes
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// one pine frond from (x, y) going towards angle a
function frond(x, y, a, len, rnd) {
  let d = `M${r1(x)} ${r1(y)}L${r1(x + Math.cos(a) * len)} ${r1(y + Math.sin(a) * len)}`;
  const n = Math.round(len / 3.2);
  for (let i = 0; i < n; i += 1) {
    const t = (i / n) * len;
    const px = x + Math.cos(a) * t;
    const py = y + Math.sin(a) * t;
    const l = 13 * (1 - (i / n) * 0.55) + rnd() * 3;
    for (const s of [-1, 1]) {
      const b = a + s * (0.62 + rnd() * 0.22);
      d += `M${r1(px)} ${r1(py)}L${r1(px + Math.cos(b) * l)} ${r1(py + Math.sin(b) * l)}`;
    }
  }
  return d;
}
const GREENS = ['#143f31', '#1f5a43', '#2f7a58', '#4a9670'];
// pine along a line of points [x, y, angle of the line there]: darkest at the back
function pine(points, len, seed) {
  const rnd = seeded(seed);
  const out = GREENS.map(() => '');
  GREENS.forEach((_, g) => points.forEach(([x, y, a], i) => {
    if ((i + g) % 2 && g > 1) return;
    const side = (i + g) % 3 - 1;
    out[g] += frond(x + (rnd() - 0.5) * 7, y + (rnd() - 0.5) * 7, a + side * 0.55 + (rnd() - 0.5) * 0.35, len * (1.05 - g * 0.12), rnd);
  }));
  return out;
}
const Pine = ({ of }) => <g fill="none" strokeWidth="1.9" strokeLinecap="round">{of.map((d, i) => <path key={i} d={d} stroke={GREENS[i]} />)}</g>;

const LEAF = 'M0 0Q3 -8 10 -8Q12 -14 19 -12Q24 -17 30 -11Q37 -10 42 0Q37 10 30 11Q24 17 19 12Q12 14 10 8Q3 8 0 0Z';
function Holly({ x, y, r = 0, s = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      {[-158, -22].map((a, i) => <g key={a} transform={`rotate(${a})`}><path d={LEAF} fill={i ? '#1d6247' : '#17513b'} /><path d="M3 0H38" stroke="#6fae8f" strokeWidth="1.3" /></g>)}
      {[[-6, 2], [6, 3], [0, -7]].map(([cx, cy]) => <g key={cx}><circle cx={cx} cy={cy} r="6.6" fill="#b3202f" /><circle cx={cx - 2} cy={cy - 2} r="1.8" fill="#ffc9c4" /></g>)}
    </g>
  );
}
function Bow({ x, y, s = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-4 4Q-16 40 -40 66L-24 65L-19 80Q2 44 4 8Z" fill="#8f1826" /><path d="M4 4Q16 40 40 66L24 65L19 80Q-2 44 -4 8Z" fill="#a31d2d" />
      <path d="M0 0Q-34 -34 -58 -20Q-70 0 -56 20Q-32 26 0 4Z" fill="#c22a3b" /><path d="M0 0Q34 -34 58 -20Q70 0 56 20Q32 26 0 4Z" fill="#c22a3b" />
      <path d="M-4 1Q-30 -12 -48 -6Q-52 4 -44 10Q-26 12 -4 3ZM4 1Q30 -12 48 -6Q52 4 44 10Q26 12 4 3Z" fill="#8f1826" />
      <rect x="-11" y="-10" width="22" height="23" rx="8" fill="#d63c4c" /><path d="M-5 -6Q-2 2 -5 9M4 -6Q2 2 4 9" stroke="#8f1826" strokeWidth="1.4" fill="none" />
    </g>
  );
}
const Bauble = ({ x, y, r = 9, c }) => <g><circle cx={x} cy={y} r={r} fill={c} /><ellipse cx={x - r * 0.35} cy={y - r * 0.38} rx={r * 0.3} ry={r * 0.2} fill="#fff" opacity=".65" /></g>;

const Gold = ({ id }) => <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#a97a24" /><stop offset=".25" stopColor="#f0d48a" /><stop offset=".5" stopColor="#b88a30" /><stop offset=".75" stopColor="#f3dc9c" /><stop offset="1" stopColor="#a3741f" /></linearGradient>;

// ---- the front
// up the left side of the arch, over the top and down the right
const ARCH = [
  ...Array.from({ length: 11 }, (_, i) => [58, 426 - i * 18, -Math.PI / 2]),
  ...Array.from({ length: 29 }, (_, i) => { const t = Math.PI + (i / 28) * Math.PI; return [220 + Math.cos(t) * 162, 238 + Math.sin(t) * 162, t + (i < 14 ? 1 : -1) * Math.PI / 2]; }),
  ...Array.from({ length: 11 }, (_, i) => [382, 426 - i * 18, -Math.PI / 2]),
];
const ARCH_PINE = pine(ARCH, 30, 7);
const FOOT_PINE = pine([...Array.from({ length: 9 }, (_, i) => [206 - i * 17, 446 + i * 0.6, Math.PI]), ...Array.from({ length: 9 }, (_, i) => [234 + i * 17, 446 + i * 0.6, 0])], 27, 23);
const flakes = seeded(41);
const FLAKES = Array.from({ length: 70 }, () => [r1(62 + flakes() * 316), r1(84 + flakes() * 350), r1(0.8 + flakes() * 1.8)]);
const tier = (x, y, w, h) => `M${x} ${y}L${x + w} ${y + h}Q${x} ${y + h * 1.14} ${x - w} ${y + h}Z`;
function Fir({ x, y, s, dark }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-4 0H4V12H-4Z" fill="#3b2620" />
      {[[-46, 27, 48], [-72, 22, 44], [-94, 16, 38]].map(([ty, w, h]) => (
        <g key={ty}><path d={tier(0, ty, w, h)} fill={dark ? '#173c46' : '#1d5648'} /><path d={`M0 ${ty}L${w * 0.62} ${ty + h * 0.62}Q${w * 0.3} ${ty + h * 0.5} ${w * 0.12} ${ty + h * 0.66}Q${-w * 0.1} ${ty + h * 0.42} ${-w * 0.5} ${ty + h * 0.5}Z`} fill="#eef4ff" /></g>
      ))}
    </g>
  );
}

export function CardFront() {
  return (
    <svg className="xc-front" viewBox="0 0 440 640" role="img" aria-label="The front of the Christmas card: a snowy house at night, framed in pine and holly">
      <defs>
        <Gold id="xc-gold" />
        <linearGradient id="xc-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0d1c42" /><stop offset=".6" stopColor="#2b4a86" /><stop offset="1" stopColor="#7d9bcb" /></linearGradient>
        <linearGradient id="xc-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f6f9ff" /><stop offset="1" stopColor="#b9cbe8" /></linearGradient>
        <radialGradient id="xc-glow"><stop offset="0" stopColor="#ffd27e" stopOpacity=".75" /><stop offset="1" stopColor="#ffd27e" stopOpacity="0" /></radialGradient>
        <radialGradient id="xc-paper" cx=".5" cy=".4" r=".8"><stop offset="0" stopColor="#fffaf0" /><stop offset="1" stopColor="#f3e7cf" /></radialGradient>
        <clipPath id="xc-arch"><path d="M60 442V238A160 160 0 0 1 380 238V442Z" /></clipPath>
      </defs>
      <rect width="440" height="640" fill="url(#xc-paper)" />
      <rect x="15" y="15" width="410" height="610" rx="4" fill="none" stroke="url(#xc-gold)" strokeWidth="4" /><rect x="23" y="23" width="394" height="594" rx="2" fill="none" stroke="url(#xc-gold)" strokeWidth="1.2" />
      <g clipPath="url(#xc-arch)">
        <rect x="60" y="70" width="320" height="380" fill="url(#xc-sky)" />
        <circle cx="300" cy="158" r="52" fill="#fff3cf" opacity=".16" /><circle cx="300" cy="158" r="27" fill="#fff6dc" />
        <path d="M60 330Q130 280 210 318T380 296V450H60Z" fill="#8ea9d6" />
        <Fir x={102} y={350} s={0.72} dark /><Fir x={336} y={344} s={0.8} dark /><Fir x={292} y={348} s={0.5} dark /><Fir x={146} y={350} s={0.5} dark />
        <path d="M60 356Q140 330 230 350T380 342V450H60Z" fill="#c3d3ee" />
        <circle cx="220" cy="336" r="92" fill="url(#xc-glow)" />
        {/* our house */}
        <path d="M252 258h20v36h-20z" fill="#7a3d33" /><path d="M249 252h26v9h-26z" fill="#fff" />
        <path d="M168 306L220 262L272 306V376H168Z" fill="#8a4738" /><path d="M168 322H272M168 338H272M168 354H272" stroke="#6f362b" strokeWidth="1.5" />
        <path d="M154 316L220 256L286 316L276 322L220 274L164 322Z" fill="#fbfdff" />
        <circle cx="220" cy="296" r="8.5" fill="#ffd98c" stroke="#f3e4c8" strokeWidth="2.5" />
        <path d="M209 376V337a11 11 0 0 1 22 0V376Z" fill="#1c5a47" stroke="#f3e4c8" strokeWidth="2.5" /><circle cx="220" cy="346" r="6" fill="none" stroke="#7fc09c" strokeWidth="3" /><path d="M217 351h6l-3 4z" fill="#d23c4f" />
        {[177, 241].map((x) => <g key={x}><rect x={x} y="328" width="22" height="24" fill="#ffd98c" stroke="#f3e4c8" strokeWidth="2.5" /><path d={`M${x + 11} 328v24M${x} 340h22`} stroke="#f3e4c8" strokeWidth="1.8" /><path d={`M${x - 4} 355q15 -7 30 0z`} fill="#fff" /></g>)}
        <path d="M60 384Q150 356 232 374T380 368V450H60Z" fill="url(#xc-snow)" /><path d="M211 374Q216 398 192 450H262Q240 402 230 374Z" fill="#a9bfe2" opacity=".75" />
        <Fir x={96} y={404} s={1.02} /><Fir x={350} y={402} s={1.08} />
        {/* the two of us, walking home */}
        <g transform="translate(222 426) scale(.92)"><path d="M-17 -4Q-18 -26 -10 -28Q-2 -26 -3 -4Z" fill="#22324f" /><circle cx="-10" cy="-33" r="5.5" fill="#3a241c" /><path d="M-15 -35Q-10 -43 -5 -35Z" fill="#22324f" /><path d="M1 -4Q0 -23 8 -25Q16 -23 17 -4Z" fill="#a82a3a" /><circle cx="8" cy="-30" r="5.2" fill="#3a241c" /><path d="M3 -31Q8 -40 13 -31Z" fill="#fff" /><path d="M-5 -16H4" stroke="#22324f" strokeWidth="3.4" strokeLinecap="round" /><path d="M-15 -4v5M-6 -4v5M4 -4v5M13 -4v5" stroke="#2c1c18" strokeWidth="3" /></g>
        <g fill="#fff">{FLAKES.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} opacity={i % 3 ? 0.9 : 0.55} />)}</g>
      </g>
      <path d="M60 442V238A160 160 0 0 1 380 238V442Z" fill="none" stroke="url(#xc-gold)" strokeWidth="5" />
      <Pine of={ARCH_PINE} /><Pine of={FOOT_PINE} />
      {[[60, 330], [80, 158], [146, 92], [294, 92], [360, 158], [380, 330]].map(([x, y], i) => <Holly key={i} x={x} y={y} r={[-70, -50, -26, 26, 50, 70][i]} s={0.72} />)}
      {[[52, 280, '#d9a340'], [62, 214, '#b3202f'], [108, 122, '#e6bd62'], [332, 122, '#e6bd62'], [378, 214, '#b3202f'], [388, 280, '#d9a340'], [56, 382, '#e6bd62'], [384, 382, '#e6bd62'], [128, 450, '#d9a340'], [312, 450, '#d9a340']].map(([x, y, c], i) => <Bauble key={i} x={x} y={y} c={c} />)}
      <Holly x={220} y={450} s={1.05} />
      <Bow x={220} y={76} s={0.82} />
      <text className="xc-merry" x="220" y="540" textAnchor="middle">Merry Christmas</text>
      <g stroke="url(#xc-gold)" strokeWidth="1.6" fill="none"><path d="M112 577Q146 567 180 577M260 577Q294 587 328 577" /></g>
      <text className="xc-year" x="220" y="583" textAnchor="middle">{seasonYear()}</text>
    </svg>
  );
}

// ---- inside the cover: a wreath around our two initials
const WREATH = pine(Array.from({ length: 34 }, (_, i) => { const t = (i / 34) * Math.PI * 2; return [220 + Math.cos(t) * 118, 300 + Math.sin(t) * 118, t + Math.PI / 2]; }), 32, 11);
const first = (s) => (s || '').trim().charAt(0).toUpperCase();
export function CardLeft({ toName, sign }) {
  const a = first(sign);
  const b = first(toName);
  return (
    <svg className="xc-left" viewBox="0 0 440 640" aria-hidden="true">
      <defs><Gold id="xc-gold2" /></defs>
      <rect x="24" y="24" width="392" height="592" rx="2" fill="none" stroke="url(#xc-gold2)" strokeWidth="1.4" />
      <Pine of={WREATH} />
      {[20, 100, 160, 215, 325].map((d) => { const t = (d * Math.PI) / 180; return <Holly key={d} x={r1(220 + Math.cos(t) * 118)} y={r1(300 + Math.sin(t) * 118)} r={d + 90} s={0.74} />; })}
      {[58, 130, 188, 242, 298, 352].map((d, i) => { const t = (d * Math.PI) / 180; return <Bauble key={d} x={r1(220 + Math.cos(t) * 116)} y={r1(300 + Math.sin(t) * 116)} c={i % 2 ? '#b3202f' : '#d9a340'} />; })}
      <Bow x={220} y={182} s={0.9} />
      {a && b ? (
        <g><text className="xc-ini" x="176" y="334" textAnchor="middle">{a}</text><text className="xc-ini" x="264" y="334" textAnchor="middle">{b}</text>
          <path d="M220 330Q202 316 208 305Q214 298 220 307Q226 298 232 305Q238 316 220 330Z" fill="#b3202f" /></g>
      ) : <path d="M220 340Q184 312 196 290Q208 276 220 294Q232 276 244 290Q256 312 220 340Z" fill="#b3202f" />}
      <text className="xc-year" x="220" y="520" textAnchor="middle">Christmas {seasonYear()}</text>
    </svg>
  );
}

// ---- over the words: a swag of pine across the top of the page
const SWAG = pine(Array.from({ length: 27 }, (_, i) => { const u = (i - 13) / 13; return [180 + u * 158, 34 - u * u * 20, u < 0 ? Math.PI - 0.24 * u : -0.24 * u]; }), 25, 5);
export const Swag = () => (
  <svg className="xc-swag" viewBox="0 0 360 74" aria-hidden="true">
    <Pine of={SWAG} />
    <Holly x={84} y={28} r={-10} s={0.62} /><Holly x={276} y={28} r={10} s={0.62} /><Holly x={180} y={38} s={0.86} />
    <Bauble x={130} y={36} r={7} c="#d9a340" /><Bauble x={230} y={36} r={7} c="#d9a340" /><Bauble x={42} y={20} r={6} c="#b3202f" /><Bauble x={318} y={20} r={6} c="#b3202f" />
  </svg>
);
