'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import Emblem from '@/components/Emblem';
import { DeskChat, DeskLetter, DeskList, DeskNote, Icon } from '@/components/AuthShell';
import { LOGIN, markWelcomed, useOnboardingGuard } from '@/lib/onboarding';
import { useFit } from '../fit';

const TICK_AT = 2900; // ms: the last task ticks itself, and the chat answers
const READY_AT = 3500; // ms: the buttons take over from the privacy line

// First screen a phone sees, signed out. A brief intro first: the sign-in desk settles in, the chat answers, the last
// task ticks itself and the chat cheers, with what the app is and that it's private. Then Get started and Sign in
// take the privacy line's place. A tap anywhere skips the intro; reduced motion shows the buttons straight away.
export default function Welcome() {
  const ok = useOnboardingGuard();
  const [hero, s] = useFit(540, 380);
  const [trip, setTrip] = useState([true, true, false]);
  const [ready, setReady] = useState(false);
  const allDone = trip.every(Boolean);

  useEffect(() => {
    if (!ok) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setReady(true); return undefined; }
    const a = setTimeout(() => setTrip([true, true, true]), TICK_AT);
    const b = setTimeout(() => setReady(true), READY_AT);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [ok]);

  return (
    <main className="ob ob-welcome" aria-busy={!ok} onPointerDown={() => setReady(true)}>
      <div className="ob-hero" ref={hero} aria-hidden="true">
        <div className="ob-glow" />
        {ok && (
          <div className="ob-collage" style={{ '--s': s }}>
            <DeskNote />
            <DeskList done={trip} onTick={(i) => setTrip((xs) => xs.map((x, j) => (j === i ? !x : x)))}>
              {!allDone && (
                <span className="desk-hint">
                  <svg width="46" height="30" viewBox="0 0 46 30" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                    <path d="M2 26C14 26 30 20 40 6" /><path d="m33 7 7-1 1 7" />
                  </svg>
                  go on, tick one
                </span>
              )}
            </DeskList>
            <DeskLetter />
            <DeskChat answered={allDone} />
          </div>
        )}
      </div>

      {ok && (
        <>
          <motion.div className="ob-copy" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.5 }}>
            <span className="ob-badge"><Emblem size={16} />Shared To-Do</span>
            <h1>Plan it together.</h1>
            <p>Lists, love letters and a private chat, shared live.</p>
          </motion.div>

          {/* one slot at the bottom: the privacy line during the intro, then the two ways on */}
          <div className="ob-actions">
            <motion.p className="ob-private" initial={{ opacity: 0 }} animate={{ opacity: ready ? 0 : 1 }}
              transition={{ delay: ready ? 0 : 0.9, duration: 0.35 }} aria-hidden={ready}>
              <Icon name="lock" size={14} />Private by default. Only the people you share with can see a thing.
            </motion.p>
            <motion.div className="ob-buttons" initial={false} animate={{ opacity: ready ? 1 : 0, y: ready ? 0 : 18 }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }} inert={!ready}>
              <Link className="ob-btn primary" href="/onboarding" onClick={markWelcomed}>Get started</Link>
              {/* marked onboarded first, or the sign-in page would send them straight back here */}
              <Link className="ob-btn" href={LOGIN} onClick={markWelcomed}>Sign in</Link>
            </motion.div>
          </div>
        </>
      )}
    </main>
  );
}
