'use client';
import { useEffect, useRef, useState } from 'react';
import { now, syncClock } from '@/lib/serverClock';
import { FullScreen } from '../christmas/ChristmasShow';
import Letter from './Letter';
import '../christmas/christmas.css';
import './card.css';
import './newyear.css';

const SCENE = '/newyear/nairobi.html';

// The year turning in Nairobi: public/newyear/nairobi.html, which is a whole page of its own (the photos, the year, the
// countdown, the fireworks and the sound), with the app's part over it: the card, and the ways in and out.
// The two talk by messages: it says which moment it has reached; it's told the server's time, and when a card is being read.
// card: theirs to me (or null) · own: { card, label }, mine to look at
// onOpened(card): its seal was broken · onSeen: the greeting has been on screen · children: more buttons
export function Turning({ card, own = null, onOpened, onSeen, onClose, children }) {
  const [phase, setPhase] = useState(''); // wait | minute | red | ten | midnight | greeting | after
  const [preview, setPreview] = useState(false); // "Preview midnight" is on
  const [letter, setLetter] = useState(null); // the card on screen, as it was when it came up
  const offered = useRef(false); // it comes up by itself once
  const lived = useRef(false); // midnight was seen here, as it happened
  const root = useRef(null);
  const frame = useRef(null);
  const reading = !!letter;
  const call = useRef({});
  call.current = { onSeen, onClose };

  const tell = useRef(null);
  const timed = useRef(false); // the server's time is known (or can't be had)
  tell.current = () => timed.current && frame.current?.contentWindow?.postMessage({ type: 'newyear-app', skew: now() - Date.now(), reading }, window.location.origin);
  useEffect(() => { tell.current(); }, [reading]);
  useEffect(() => {
    const say = () => tell.current();
    syncClock().then(() => { timed.current = true; say(); });
    const t = setInterval(say, 2000);
    const onMessage = (e) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== window.location.origin || e.data?.type !== 'newyear') return;
      if (e.data.escape) call.current.onClose?.();
      if (e.data.phase) {
        if (e.data.phase === 'midnight' && !e.data.preview) lived.current = true;
        setPhase(e.data.phase);
        setPreview(!!e.data.preview);
        say();
      }
      if (e.data.glow !== undefined) { root.current?.style.setProperty('--glow', e.data.glow); root.current?.style.setProperty('--light', e.data.rgb); }
    };
    window.addEventListener('message', onMessage);
    return () => { clearInterval(t); window.removeEventListener('message', onMessage); };
  }, []);

  const over = !preview && (phase === 'greeting' || phase === 'after');
  useEffect(() => { if (over) call.current.onSeen?.(); }, [over]);
  // after the greeting the card rises; opened later, the fireworks have a moment to themselves first
  const due = !preview && phase === 'after' && !!card;
  const latest = useRef(card);
  latest.current = card;
  useEffect(() => {
    if (!due || offered.current) return undefined;
    const t = setTimeout(() => { offered.current = true; setLetter((l) => l || latest.current); }, lived.current ? 1500 : 6000);
    return () => clearTimeout(t);
  }, [due]);

  return (
    <div ref={root} className="ny-turn">
      <iframe ref={frame} className="ny-scene" src={SCENE} title="Nairobi on New Year's Eve: the countdown to 2027" allow="autoplay" onLoad={() => tell.current()} />
      {letter && <Letter card={letter} onOpen={() => onOpened?.(letter)} onBack={() => setLetter(null)} />}
      {!letter && !preview && (over || phase === 'wait') && (
        <div className="xm-acts ny-acts">
          {over && card && <button type="button" className="xm-btn gold" onClick={() => { offered.current = true; setLetter(card); }}>{card.openedAt ? 'Read your card again' : 'Open your card'}</button>}
          {over && own && <button type="button" className="xm-btn" onClick={() => setLetter(own.card)}>{own.label}</button>}
          {children}
        </div>
      )}
      {onClose && (
        <div className="xm-top">
          <span className="grow" />
          <button type="button" className="xm-btn round" onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      )}
    </div>
  );
}

// Full screen over the app: by itself in the last minute of the year, or the first time the app is opened after it
export default function NewYearShow({ year, onClose, ...turning }) {
  return <FullScreen label={`Welcoming ${year}`} className="ny-show" onClose={onClose}><Turning {...turning} onClose={onClose} /></FullScreen>;
}

// One card on its own, to read again (the Partner page, the writing page)
export function NewYearLetter({ card, onClose }) {
  return (
    <FullScreen label="New Year card" className="ny-show" onClose={onClose}>
      <div className="ny-turn ny-quiet"><Letter card={card} onBack={onClose} /></div>
    </FullScreen>
  );
}
