'use client';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { WaxSeal } from './cardArt';

// The card, in the middle of the screen and open at the words, with the fireworks going on around it. Each burst lights
// the paper (--glow and --light, set by NewYearShow).
// onOpen: called once it has been seen · onBack: it's closed
export default function Letter({ card, onOpen, onBack }) {
  const words = useRef(null);
  const seen = useRef(onOpen);
  seen.current = onOpen;
  useEffect(() => {
    words.current?.focus({ preventScroll: true });
    let told = false;
    const look = () => { if (!document.hidden && !told) { told = true; seen.current?.(); } };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  // a long message is written smaller, before it has to scroll
  useLayoutEffect(() => {
    const el = words.current;
    const fit = () => {
      let size = 25;
      do el.style.setProperty('--ink', `${size}px`); while (el.scrollHeight > el.clientHeight + 1 && (size -= 1) >= 18);
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [card.message]);
  return (
    <div className="xm-open ny-open">
      <div className="ny-card">
        <WaxSeal />
        <div className="xm-inside">
          <div className="scroll" ref={words} tabIndex={0} role="group" aria-label="New Year card">
            <h2>Happy New Year</h2>
            {card.toName && <p className="dear">Dear {card.toName},</p>}
            <p>{card.message}</p>
            {card.sign && <p className="sign">{card.sign}</p>}
          </div>
        </div>
      </div>
      <button type="button" className="xm-btn" onClick={onBack}>Close the card</button>
    </div>
  );
}
