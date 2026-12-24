'use client';
import { useEffect, useRef, useState } from 'react';
import { CardFront, CardLeft, Swag } from './cardArt';
import './christmas.css';

export const Seal = ({ className }) => (
  <svg className={className} viewBox="-31 -31 62 62" aria-hidden="true">
    <path d="M0 -29Q11 -31 17 -23Q28 -20 28 -9Q32 3 26 11Q25 23 13 25Q3 32 -8 27Q-21 27 -24 15Q-32 6 -27 -5Q-27 -18 -16 -22Q-9 -30 0 -29Z" fill="#a3202f" /><circle r="19" fill="none" stroke="#7a1521" strokeWidth="2.5" />
    <path d="M0 11Q-14 1 -9 -7Q-4 -12 0 -5Q4 -12 9 -7Q14 1 0 11Z" fill="#f0a3a3" />
  </svg>
);

// The card's inside: their name, my words, my name. scroll: a long message scrolls inside the card.
export function CardInside({ toName, message, sign, focusRef }) {
  return (
    <div className="xm-inside">
      <div className="scroll" ref={focusRef} tabIndex={0} role="group" aria-label="Christmas card">
        <Swag />
        <h2>Merry Christmas</h2>
        {toName && <p className="dear">Dear {toName},</p>}
        {message && <p>{message}</p>}
        {sign && <p className="sign">{sign}</p>}
      </div>
    </div>
  );
}

// A folded card: the front turns over like paper. Where there's room for both pages its back stays open on the left.
function FoldedCard({ card, focusRef }) {
  return (
    <div className="xm-card">
      <CardInside {...card} focusRef={focusRef} />
      <div className="xm-leaf" aria-hidden="true">
        <div className="xm-cover"><CardFront /></div>
        <div className="xm-back"><CardLeft toName={card.toName} sign={card.sign} /></div>
      </div>
    </div>
  );
}

const SPARKS = Array.from({ length: 18 }, (_, i) => ({ '--x': `${Math.round(Math.cos(i * 2.4) * (70 + (i % 5) * 26))}px`, '--y': `${-60 - ((i * 47) % 190)}px`, animationDelay: `${2.15 + (i % 6) * 0.07}s` }));

// The present unties, an envelope with their name comes out, they break the seal, the card opens.
// onOpen: called as the seal breaks · onBack: the card is closed
export default function CardGift({ card, onOpen, onBack }) {
  const [step, setStep] = useState('gift'); // gift | broken | card
  const env = useRef(null);
  const inside = useRef(null);
  useEffect(() => { env.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (step !== 'broken') return undefined;
    const t = setTimeout(() => setStep('card'), 1150);
    return () => clearTimeout(t);
  }, [step]);
  useEffect(() => { if (step === 'card') inside.current?.focus({ preventScroll: true }); }, [step]);
  const breakSeal = () => { if (step !== 'gift') return; setStep('broken'); onOpen?.(); };

  if (step === 'card') {
    return (
      <div className="xm-open read">
        <FoldedCard card={card} focusRef={inside} />
        <button type="button" className="xm-btn" onClick={onBack}>Close the card</button>
      </div>
    );
  }
  return (
    <div className={step === 'broken' ? 'xm-open broken' : 'xm-open'}>
      <div className="xm-stage">
        <svg className="xm-box back" viewBox="0 0 270 190" aria-hidden="true"><path d="M12 34H258V60H12Z" fill="#5c1420" /></svg>
        <button type="button" ref={env} className="xm-env" onClick={breakSeal} aria-label={`An envelope for ${card.toName || 'you'}. Break the seal`}>
          <span className="body" />
          <svg className="folds" viewBox="0 0 330 218" preserveAspectRatio="none" aria-hidden="true"><path d="M0 218L140 104M330 218L190 104" stroke="#cdb68c" strokeWidth="1.6" fill="none" /></svg>
          <span className="to">{card.toName ? `For ${card.toName}` : 'For you'}</span>
          <span className="flap" />
          <Seal className="xm-seal" />
        </button>
        <svg className="xm-box front" viewBox="0 0 270 190" aria-hidden="true">
          <rect x="12" y="52" width="246" height="138" rx="5" fill="#a82a3a" /><rect x="188" y="52" width="70" height="138" rx="5" fill="#000" opacity=".12" /><rect x="120" y="52" width="30" height="138" fill="#f3cf78" />
          <g className="xm-lid"><rect y="26" width="270" height="38" rx="6" fill="#bf3547" /><rect x="120" y="26" width="30" height="38" fill="#ffdf94" /></g>
          <g className="xm-bow"><path d="M135 28Q74 -34 62 8Q66 36 135 28Q196 -34 208 8Q204 36 135 28Z" fill="#f3cf78" /><path d="M135 28Q92 -6 80 10M135 28Q178 -6 190 10" stroke="#c4963e" strokeWidth="3" fill="none" /><circle cx="135" cy="24" r="12" fill="#ffe3a0" /></g>
        </svg>
        {SPARKS.map((s, i) => <i key={i} className="xm-spark" style={s} />)}
        <p className="xm-hint" aria-hidden="true">Tap the seal to open it</p>
      </div>
    </div>
  );
}
