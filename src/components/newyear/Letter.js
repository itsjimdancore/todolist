'use client';
import { useEffect, useRef, useState } from 'react';
import { CardFront, WaxSeal } from './cardArt';

// Their card: it rises over the fireworks in its envelope, the seal is broken, and it opens. Each burst lights the paper
// (--glow and --light, set by NewYearShow from the footage).
// onOpen: called as the seal breaks · onBack: the card is closed
export default function Letter({ card, onOpen, onBack }) {
  const [step, setStep] = useState('sealed'); // sealed | broken | card
  const env = useRef(null);
  const inside = useRef(null);
  useEffect(() => { env.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (step !== 'broken') return undefined;
    const t = setTimeout(() => setStep('card'), 1150);
    return () => clearTimeout(t);
  }, [step]);
  useEffect(() => { if (step === 'card') inside.current?.focus({ preventScroll: true }); }, [step]);

  if (step === 'card') {
    return (
      <div className="xm-open read ny-open">
        <div className="xm-card">
          <div className="xm-inside">
            <div className="scroll" ref={inside} tabIndex={0} role="group" aria-label="New Year card">
              <h2>Happy New Year</h2>
              {card.toName && <p className="dear">Dear {card.toName},</p>}
              <p>{card.message}</p>
              {card.sign && <p className="sign">{card.sign}</p>}
            </div>
          </div>
          <div className="xm-leaf" aria-hidden="true">
            <div className="xm-cover"><CardFront year={card.year} /></div>
            <div className="xm-back ny-back"><b>{card.year}</b></div>
          </div>
        </div>
        <button type="button" className="xm-btn" onClick={onBack}>Close the card</button>
      </div>
    );
  }
  return (
    <div className={`xm-open ny-open ${step}`}>
      <div className="ny-stage">
        <button type="button" ref={env} className="xm-env" onClick={() => { if (step === 'sealed') { setStep('broken'); onOpen?.(); } }} aria-label={`An envelope for ${card.toName || 'you'}. Break the seal`}>
          <span className="body" />
          <svg className="folds" viewBox="0 0 330 218" preserveAspectRatio="none" aria-hidden="true"><path d="M0 218L140 104M330 218L190 104" stroke="#8d7449" strokeOpacity=".4" strokeWidth="1.3" fill="none" /></svg>
          <span className="to">{card.toName ? `For ${card.toName}` : 'For you'}</span>
          <span className="flap"><i /></span>
          <span className="xm-seal"><WaxSeal /></span>
        </button>
        <p className="xm-hint" aria-hidden="true">Tap the seal to open it</p>
      </div>
    </div>
  );
}
