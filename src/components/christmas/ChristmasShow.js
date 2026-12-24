'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { carolOn, playCarol, stopCarol, useCarol } from '@/lib/carols';
import CardGift from './CardGift';
import LivingRoom from './LivingRoom';
import SnowyNight from './SnowyNight';
import './christmas.css';

export const initial = (s) => ([...(s || '').trim()][0] || '').toUpperCase();
const Bulb = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18h6M10 21.5h4M12 2.5a6.5 6.5 0 0 0-4 11.6c.7.6 1 1.2 1 1.9h6c0-.7.3-1.3 1-1.9a6.5 6.5 0 0 0-4-11.6z" /></svg>;
export const LightsButton = ({ on, onClick }) => <button type="button" className="xm-btn" onClick={onClick}><Bulb />{on ? 'Turn the lights off' : 'Turn the lights on'}</button>;

// The snowy night, then the sitting room, then the card: what a card plays, and what the Christmas
// page itself is once the countdown is over.
// card: { toName, message, sign }; without a message there's no present to open · letters: the two on the stockings
// label: what the button to open it says · also: { card, label }, a second card to open · greet: the name in the sky (card.toName)
// start: 'night', or 'room' to go straight in · music: start a carol with it (it's heard
// from the first tap if the browser holds sound back until then) · onOpened(card): its seal was broken
// onClose: shows a close button · children: more buttons in the room
export function Scenes({ card, label, also = null, greet, letters, start = 'night', music = true, onOpened, onClose, children }) {
  const [scene, setScene] = useState(start); // night | room
  const [fading, setFading] = useState(false); // the night, still leaving over the room
  const [lights, setLights] = useState(false);
  const [gift, setGift] = useState(null); // the card being opened, as it was when they started
  const carol = useCarol();
  useEffect(() => {
    if (!music || carolOn()) return undefined;
    playCarol('silent');
    return stopCarol;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the room is dark when we come in, then the lights come on
  useEffect(() => {
    if (scene !== 'room') return undefined;
    const a = setTimeout(() => setLights(true), 1100);
    const b = setTimeout(() => setFading(false), 1300);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [scene]);
  const enter = () => { setFading(true); setScene('room'); };
  const open = card.message ? () => setGift(card) : null;
  const says = label || (card.openedAt ? 'See your card again' : 'Open your Christmas card');

  return (
    <>
      {scene === 'room' && (
        <div className="xm-scene">
          <LivingRoom on={lights} letters={letters || [initial(card.toName), initial(card.sign)]} onGift={gift ? null : open} giftLabel={says} />
          {!gift && (
            <div className="xm-acts">
              <LightsButton on={lights} onClick={() => setLights((v) => !v)} />
              {open && <button type="button" className="xm-btn gold" onClick={open}>{says}</button>}
              {also && <button type="button" className="xm-btn" onClick={() => setGift(also.card)}>{also.label}</button>}
              {children}
            </div>
          )}
        </div>
      )}
      {scene === 'night' && <SnowyNight name={greet ?? card.toName} onDone={enter} />}
      {fading && <div className="xm-scene out" style={{ background: '#ffc66e', pointerEvents: 'none' }} />}
      {gift && <CardGift card={gift} onOpen={() => onOpened?.(gift)} onBack={() => setGift(null)} />}
      <div className="xm-top">
        <span className="grow" />
        <button type="button" className="xm-btn round" onClick={() => (carol.on ? stopCarol() : playCarol())} aria-label={carol.on ? 'Turn the music off' : 'Turn the music on'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />{!carol.on && <path d="M3 3l18 18" />}</svg>
        </button>
        {scene === 'night' && <button type="button" className="xm-btn" onClick={enter}>Skip</button>}
        {onClose && (
          <button type="button" className="xm-btn round" onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        )}
      </div>
    </>
  );
}

// The same, full screen over the app: a card playing by itself or being seen again
export default function ChristmasShow({ onClose, ...scenes }) {
  const root = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    root.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); }
      if (e.key !== 'Tab') return;
      const all = [...root.current.querySelectorAll('button, [tabindex="0"]')];
      const i = all.indexOf(document.activeElement);
      const next = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : (i + 1) % all.length;
      e.preventDefault();
      all[next]?.focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); before?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className="xm-show" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Merry Christmas">
      <Scenes {...scenes} onClose={onClose} />
    </div>,
    document.body,
  );
}
