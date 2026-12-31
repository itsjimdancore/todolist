'use client';
import { useEffect, useRef, useState } from 'react';
import { now, syncClock } from '@/lib/serverClock';
import { FullScreen } from '../christmas/ChristmasShow';
import Letter from './Letter';
import '../christmas/christmas.css';
import './card.css';
import './newyear.css';

// Nairobi: public/newyear/nairobi.html, a whole page of its own (the photos, the year, the countdown, the fireworks and
// the sound). The two talk by messages: it says which moment it has reached and how bright the bursts are; it's told the
// server's time, and when a card is being read (its words and buttons step aside).
// after: the night already turned, whatever the time is · onPhase(phase, preview) · onEscape: Esc was pressed in it
function Scene({ reading = false, after = false, onPhase, onEscape }) {
  const frame = useRef(null);
  const timed = useRef(after); // the server's time is known (or can't be had)
  const call = useRef({});
  call.current = { onPhase, onEscape };
  const tell = useRef(null);
  tell.current = () => timed.current && frame.current?.contentWindow?.postMessage({ type: 'newyear-app', skew: now() - Date.now(), reading }, window.location.origin);
  useEffect(() => { tell.current(); }, [reading]);
  useEffect(() => {
    const say = () => tell.current();
    syncClock().then(() => { timed.current = true; say(); });
    const t = setInterval(say, 2000);
    const onMessage = (e) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== window.location.origin || e.data?.type !== 'newyear') return;
      if (e.data.escape) call.current.onEscape?.();
      if (e.data.phase) { call.current.onPhase?.(e.data.phase, !!e.data.preview); say(); }
      if (e.data.glow !== undefined) {
        const s = frame.current.parentElement.style;
        s.setProperty('--glow', e.data.glow);
        s.setProperty('--light', e.data.rgb);
      }
    };
    window.addEventListener('message', onMessage);
    return () => { clearInterval(t); window.removeEventListener('message', onMessage); };
  }, []);
  return <iframe ref={frame} className="ny-scene" src={`/newyear/nairobi.html${after ? '#after' : ''}`} title="Nairobi on New Year's Eve: the countdown to 2027" allow="autoplay" onLoad={() => tell.current()} />;
}

// The year turning, with the app's part over it: the card, and the ways in and out.
// card: theirs to me (or null) · own: { card, label }, mine to look at
// onOpened(card): it has been seen · onSeen: the greeting has been on screen · children: more buttons
export function Turning({ card, own = null, onOpened, onSeen, onClose, children }) {
  const [phase, setPhase] = useState(''); // wait | minute | red | ten | midnight | greeting | after
  const [preview, setPreview] = useState(false); // "Preview midnight" is on
  const [letter, setLetter] = useState(null); // the card on screen, as it was when it came up
  const offered = useRef(false); // it comes up by itself once
  const seen = useRef(onSeen);
  seen.current = onSeen;

  const over = !preview && (phase === 'greeting' || phase === 'after');
  useEffect(() => { if (over) seen.current?.(); }, [over]);
  // the greeting has a moment to itself, then the card comes up over it
  const due = over && !!card;
  const latest = useRef(card);
  latest.current = card;
  useEffect(() => {
    if (!due || offered.current) return undefined;
    const t = setTimeout(() => { offered.current = true; setLetter((l) => l || latest.current); }, 3000);
    return () => clearTimeout(t);
  }, [due]);
  // Esc closes the card first, then the show
  useEffect(() => {
    if (!letter) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setLetter(null); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [letter]);

  return (
    <div className="ny-turn">
      <Scene reading={!!letter} onPhase={(p, trial) => { setPhase(p); setPreview(trial); }} onEscape={() => (letter ? setLetter(null) : onClose?.())} />
      {letter && <Letter key={letter.id} card={letter} onOpen={() => onOpened?.(letter)} onBack={() => setLetter(null)} />}
      {!letter && !preview && (over || phase === 'wait') && (
        <div className="xm-acts ny-acts">
          {over && card && <button type="button" className="xm-btn gold" onClick={() => { offered.current = true; setLetter(card); }}>View your card</button>}
          {over && own && <button type="button" className="xm-btn" onClick={() => setLetter(own.card)}>{own.label}</button>}
          {children}
        </div>
      )}
      {onClose && !letter && (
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

// One card just as it appears after midnight: a preview while it's being written, or to read again
export function NewYearLetter({ card, onClose }) {
  return (
    <FullScreen label="New Year card" className="ny-show" onClose={onClose}>
      <div className="ny-turn"><Scene after reading onEscape={onClose} /><Letter card={card} onBack={onClose} /></div>
    </FullScreen>
  );
}
