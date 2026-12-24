'use client';
import { useEffect, useState } from 'react';
import Snow from './Snow';
import './christmas.css';

const STARS = Array.from({ length: 70 }, (_, i) => [(i * 137.5) % 1000, ((i * 71.3) % 640), 1 + (i % 3) * 0.7, 'abc'[i % 3]]);
const PINES = [[60, 800, 1.5], [150, 836, 1.1], [236, 846, 0.9], [306, 806, 1.25], [712, 800, 1.35], [776, 846, 1], [852, 820, 1.5], [946, 842, 1.2],
  [-40, 836, 1], [-140, 806, 1.5], [-250, 842, 1.15], [-380, 812, 1.4], [-500, 850, 1], [-640, 816, 1.45], [1040, 806, 1.45], [1150, 846, 1.05], [1270, 812, 1.5], [1400, 850, 1.1], [1530, 818, 1.4], [1660, 846, 1.1]];
const HOLD = 8600; // reading time before the view moves in through the window
const ZOOM = 2700;

// Our house in the snow at night: the countdown's picture, and where the animation begins. It's always as tall as the
// page, with the snow running on to both sides, so the house has the same place on a phone and on a wide screen.
export function Landscape() {
  return (
    <>
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
        {STARS.map(([x, y, r, k], i) => <circle key={i} className={`xm-star ${k}`} cx={x} cy={y} r={r} />)}
      </svg>
      <div className="xm-moon" aria-hidden="true" />
      <svg className="xm-ground" viewBox="0 0 1000 1000" aria-hidden="true">
        <defs>
          <linearGradient id="xn-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e6eefb" /><stop offset="1" stopColor="#a9bfe2" /></linearGradient>
          <linearGradient id="xn-win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe9b0" /><stop offset="1" stopColor="#ffb95e" /></linearGradient>
          <radialGradient id="xn-glow"><stop offset="0" stopColor="#ffcf7d" stopOpacity=".6" /><stop offset="1" stopColor="#ffcf7d" stopOpacity="0" /></radialGradient>
        </defs>
        <g className="xm-land">
          <path d="M-2200 760Q-1700 640 -1200 720T-300 700Q150 660 360 730T760 700Q1000 690 1300 740T2100 690T3200 750V1000H-2200Z" fill="#5f7db4" />
          <path d="M-2200 800Q-1500 750 -900 810T-50 806Q200 760 480 806T1050 790Q1500 750 2000 806T3200 790V1000H-2200Z" fill="#8fa9d4" />
          {PINES.map(([x, y, s], i) => (
            <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
              <rect x="-5" y="-8" width="10" height="18" fill="#2b2430" />
              <path d="M0 -128L24 -84H13L36 -46H20L46 -4H-46L-20 -46H-36L-13 -84H-24Z" fill="#17364a" />
              <path d="M0 -128L15 -100L5 -105L-2 -97L-14 -101ZM-24 -84H-13L-2 -92L-12 -76ZM-36 -46H-20L-4 -56L-20 -36ZM24 -84L36 -62L20 -72Z" fill="#eaf1fc" />
            </g>
          ))}
          <ellipse cx="500" cy="850" rx="330" ry="90" fill="url(#xn-glow)" />
          {/* the house */}
          <rect x="600" y="556" width="40" height="92" fill="#6d3f3c" /><rect x="592" y="546" width="56" height="16" rx="6" fill="#eef4fd" />
          <rect x="372" y="664" width="256" height="176" fill="#7b4a3e" />
          {[690, 716, 742, 768, 794, 820].map((y) => <path key={y} d={`M372 ${y}H628`} stroke="#5f362d" strokeWidth="3" />)}
          <path d="M340 676L500 552L660 676L640 690L500 584L360 690Z" fill="#eef4fd" /><path d="M372 676L500 578L628 676V684H372Z" fill="#6a3d33" />
          <circle cx="500" cy="634" r="17" fill="url(#xn-win)" stroke="#f2e6d2" strokeWidth="5" />
          <g className="xm-glowwin">
            <circle cx="500" cy="742" r="112" fill="url(#xn-glow)" />
            <rect x="462" y="702" width="76" height="80" fill="url(#xn-win)" stroke="#f2e6d2" strokeWidth="7" />
            <path d="M500 702V782M462 740H538" stroke="#f2e6d2" strokeWidth="3" />
            <path d="M518 716L530 748H524L534 776H502L512 748H506Z" fill="#2b7650" /><circle cx="518" cy="714" r="3" fill="#fff3c0" /><circle cx="514" cy="756" r="2" fill="#c4243a" /><circle cx="522" cy="766" r="2" fill="#c4243a" />
          </g>
          {[392, 562].map((x) => <g key={x}><rect x={x} y="724" width="46" height="54" fill="url(#xn-win)" stroke="#f2e6d2" strokeWidth="5" /><path d={`M${x + 23} 724V778M${x} 751H${x + 46}`} stroke="#f2e6d2" strokeWidth="3" /><path d={`M${x - 5} 784h56v7h-56z`} fill="#eef4fd" /></g>)}
          <path d="M455 790h90v8h-90z" fill="#eef4fd" />
          {Array.from({ length: 13 }, (_, i) => <circle key={i} cx={384 + i * 19.4} cy={690 + Math.abs(6 - i) * 0.6} r="3.4" fill={['#ffd68a', '#ff9d7a', '#fff1d6'][i % 3]} className={`xm-star ${'abc'[i % 3]}`} />)}
          <path d="M-2200 850Q-1500 800 -900 846T-50 842Q230 806 470 838T1050 836Q1500 800 2100 850T3200 836V1000H-2200Z" fill="url(#xn-snow)" />
          <path d="M486 838Q470 900 400 1000H590Q540 900 514 838Z" fill="#c3d3ee" />
        </g>
      </svg>
    </>
  );
}

// Snow over the house; "Merry Christmas" and the names (both of ours) are written across the sky, then in through the window.
// stay: we've just come out of the house. The view draws back from the window, and stays until "Come inside".
export default function SnowyNight({ names = [], stay = false, onDone }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (stay) return undefined;
    const t = setTimeout(() => setGo(true), HOLD);
    return () => clearTimeout(t);
  }, [stay]);
  useEffect(() => {
    if (!go) return undefined;
    const t = setTimeout(onDone, ZOOM);
    return () => clearTimeout(t);
  }, [go]); // eslint-disable-line react-hooks/exhaustive-deps
  const fit = Math.max(0.42, Math.min(1, 13 / Math.max(1, ...names.map((n) => n.length + 2)))); // long names are written smaller
  return (
    <div className={`xm-scene xm-night${stay ? ' stay' : ''}${go ? ' go' : stay ? ' back' : ''}`}>
      <Landscape />
      <Snow count={170} />
      <p className="xm-words"><span className="l1"><i>Merry</i> <i>Christmas</i></span>{names.length > 0 && <span className="l2" style={{ '--fit': fit }}>{names.map((n, i) => <b key={i}>{i ? ' ' : ''}<em>{n}{i < names.length - 1 ? ' &' : ''}</em></b>)}</span>}</p>
      {stay && !go && <div className="xm-acts"><button type="button" className="xm-btn gold" onClick={() => setGo(true)}>Come inside</button></div>}
    </div>
  );
}
