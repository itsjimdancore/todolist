'use client';
// The printed parts of the Christmas card: the photograph on the front, the wreath inside the cover, the pine over the words.
import { seasonYear } from '@/lib/christmas';

const Gold = ({ id }) => <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8f6219" /><stop offset=".2" stopColor="#e9c878" /><stop offset=".38" stopColor="#a97a24" /><stop offset=".58" stopColor="#f6e3a8" /><stop offset=".78" stopColor="#b08130" /><stop offset="1" stopColor="#8a5d16" /></linearGradient>;
const Paper = () => <><rect width="440" height="640" fill="#f8eedb" /><image href="/christmas/paper.webp" width="440" height="640" preserveAspectRatio="xMidYMid slice" className="xc-paper" /></>;
const FLAKES = Array.from({ length: 34 }, (_, i) => [44 + ((i * 97.3) % 352), 1 + ((i * 7) % 5) * 0.42, 7 + ((i * 3) % 6), -((i * 1.37) % 12)]);

// ---- the front: our house, with the snow still falling on it
export function CardFront() {
  return (
    <svg className="xc-front" viewBox="0 0 440 640" role="img" aria-label="The front of the Christmas card: a photograph of a little red house in the snow at night">
      <defs>
        <Gold id="xc-gold" />
        <linearGradient id="xc-ink" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6b4710" /><stop offset=".3" stopColor="#a87a26" /><stop offset=".5" stopColor="#74500f" /><stop offset=".72" stopColor="#b4852c" /><stop offset="1" stopColor="#6b4710" /></linearGradient>
        <clipPath id="xc-photo"><rect x="36" y="36" width="368" height="462" rx="2" /></clipPath>
      </defs>
      <Paper />
      <rect x="16" y="16" width="408" height="608" rx="3" fill="none" stroke="url(#xc-gold)" strokeWidth="3" />
      <g clipPath="url(#xc-photo)">
        <rect x="36" y="36" width="368" height="462" fill="#10181c" />
        <image href="/christmas/card-front.webp" x="36" y="36" width="368" height="462" preserveAspectRatio="xMidYMid slice" />
        <g fill="#fff">{FLAKES.map(([x, r, s, d], i) => <circle key={i} className="xc-flake" cx={x} cy="28" r={r} style={{ animationDuration: `${s}s`, animationDelay: `${d}s` }} />)}</g>
      </g>
      <rect x="35" y="35" width="370" height="464" rx="2" fill="none" stroke="url(#xc-gold)" strokeWidth="2.4" />
      <text className="xc-merry" x="220" y="565" textAnchor="middle" fill="url(#xc-ink)">Merry Christmas</text>
      <text className="xc-year" x="220" y="600" textAnchor="middle">{seasonYear()}</text>
    </svg>
  );
}

// ---- inside the cover: the wreath, and our two initials
const first = (s) => (s || '').trim().charAt(0).toUpperCase();
export function CardLeft({ toName, sign }) {
  const a = first(sign);
  const b = first(toName);
  const heart = 'M0 14Q-18 0 -12 -11Q-6 -18 0 -9Q6 -18 12 -11Q18 0 0 14Z';
  return (
    <svg className="xc-left" viewBox="0 0 440 640" aria-hidden="true">
      <defs><Gold id="xc-gold2" /></defs>
      <Paper />
      <rect x="24" y="24" width="392" height="592" rx="2" fill="none" stroke="url(#xc-gold2)" strokeWidth="1.6" />
      <image href="/christmas/wreath.webp" x="52" y="52" width="336" height="351" preserveAspectRatio="xMidYMid slice" />
      <rect x="51" y="51" width="338" height="353" fill="none" stroke="url(#xc-gold2)" strokeWidth="2.4" />
      {a && b ? (
        <g><text className="xc-ini" x="160" y="510" textAnchor="middle" fill="url(#xc-gold2)">{a}</text><text className="xc-ini" x="280" y="510" textAnchor="middle" fill="url(#xc-gold2)">{b}</text>
          <path d={heart} transform="translate(220 482)" fill="#a81f30" /></g>
      ) : <path d={heart} transform="translate(220 482) scale(2)" fill="#a81f30" />}
      <text className="xc-year" x="220" y="572" textAnchor="middle">Christmas {seasonYear()}</text>
    </svg>
  );
}

// ---- over the words: pine and berries across the top of the page
export const Swag = () => (
  <svg className="xc-swag" viewBox="0 0 360 74" aria-hidden="true">
    {[1, -1].map((s) => <image key={s} href="/christmas/sprig.webp" width="78" height="159" x="-39" y="-159" transform={`translate(${180 + s * 14} 36) scale(${s} 1) rotate(-84)`} />)}
  </svg>
);
