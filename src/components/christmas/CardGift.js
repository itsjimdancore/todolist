'use client';
import { useEffect, useRef, useState } from 'react';
import { CardFront, CardLeft, Swag } from './cardArt';
import './christmas.css';

export const Seal = ({ className }) => <img className={className} src="/christmas/seal.webp" alt="" draggable={false} />;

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

// The present's lid comes off, an envelope with their name comes out, they break the seal, the card opens.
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
        <svg className="xm-box back" viewBox="0 0 270 190" aria-hidden="true">
          <defs><linearGradient id="xm-inside" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8d1522" /><stop offset="1" stopColor="#2a0409" /></linearGradient></defs>
          <path d="M12.6 82L144 46L259 82L127 122Z" fill="url(#xm-inside)" />
        </svg>
        <button type="button" ref={env} className="xm-env" onClick={breakSeal} aria-label={`An envelope for ${card.toName || 'you'}. Break the seal`}>
          <span className="body" />
          <svg className="folds" viewBox="0 0 330 218" preserveAspectRatio="none" aria-hidden="true"><path d="M0 218L140 104M330 218L190 104" stroke="#8d7449" strokeOpacity=".4" strokeWidth="1.3" fill="none" /></svg>
          <span className="to">{card.toName ? `For ${card.toName}` : 'For you'}</span>
          <span className="flap"><i /></span>
          <Seal className="xm-seal" />
        </button>
        <img className="xm-box front" src="/christmas/present-box.webp" alt="" draggable={false} />
        <div className="xm-box lid"><img src="/christmas/present-lid.webp" alt="" draggable={false} /></div>
        {SPARKS.map((s, i) => <i key={i} className="xm-spark" style={s} />)}
        <p className="xm-hint" aria-hidden="true">Tap the seal to open it</p>
      </div>
    </div>
  );
}
