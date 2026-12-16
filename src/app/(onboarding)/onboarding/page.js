'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { DeskChat, DeskLetter, DeskList } from '@/components/AuthShell';
import { LOGIN, SIGNUP, markWelcomed, useOnboardingGuard } from '@/lib/onboarding';

// Three slides, one thing each, with the thing itself as the picture. Swipe left/right, or push the Go knob up
// (or tap it) for the next one; Go on the last slide finishes and opens sign up. Skip goes to sign in.
const SLIDES = [
  { title: 'Lists you tick off together', body: 'Plan a trip or a brunch — everyone sees each tick instantly.', art: 'list' },
  { title: 'Notebooks & love letters', body: 'Write something private, seal it, and send it to one person.', art: 'letter' },
  { title: 'Chat beside your plans', body: 'Ask “Did you add the cabin?” and get the answer right next to the list.', art: 'chat' },
];
const SWIPE = 60; // px
const PUSH = 50; // px the knob goes up before it counts

const slide = {
  enter: (dir) => ({ x: dir >= 0 ? '100%' : '-100%', opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir) => ({ x: dir >= 0 ? '-100%' : '100%', opacity: 0 }),
};

function Art({ kind }) {
  const [done, setDone] = useState([true, true, false]);
  if (kind === 'list') return <DeskList done={done} onTick={(i) => setDone((xs) => xs.map((x, j) => (j === i ? !x : x)))} />;
  if (kind === 'letter') return <DeskLetter />;
  return <DeskChat />;
}

export default function Onboarding() {
  const ok = useOnboardingGuard();
  const router = useRouter();
  const [[i, dir], setAt] = useState([0, 0]);
  const dragged = useRef(false);
  const last = i === SLIDES.length - 1;

  const step = (d) => {
    const n = i + d;
    if (n < 0) return;
    if (n >= SLIDES.length) { markWelcomed(); router.push(SIGNUP); return; }
    setAt([n, d]);
  };
  const skip = () => { markWelcomed(); router.push(LOGIN); };

  if (!ok) return <main className="ob" aria-busy="true" />;
  const s = SLIDES[i];
  return (
    <main className="ob ob-slides">
      <div className="ob-stage">
        <AnimatePresence initial={false} custom={dir}>
          <motion.section key={i} className="ob-slide" custom={dir} variants={slide} initial="enter" animate="center" exit="exit"
            transition={{ x: { type: 'spring', stiffness: 300, damping: 32 }, opacity: { duration: 0.2 } }}
            drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.5}
            onDragEnd={(e, { offset, velocity }) => {
              if (offset.x < -SWIPE || velocity.x < -500) step(1);
              else if (offset.x > SWIPE || velocity.x > 500) step(-1);
            }}
            aria-roledescription="slide" aria-label={`${i + 1} of ${SLIDES.length}`}>
            <div className="ob-hero" aria-hidden="true">
              <div className="ob-glow" />
              <div className={`ob-art ob-art-${s.art}`}><Art kind={s.art} /></div>
            </div>
            <div className="ob-copy">
              <h1>{s.title}</h1>
              <p>{s.body}</p>
            </div>
          </motion.section>
        </AnimatePresence>
      </div>

      <div className="ob-foot">
        <button type="button" className="ob-skip" onClick={skip}>Skip</button>
        <div className="ob-track">
          <span className="ob-chev" aria-hidden="true"><i>︿</i><i>︿</i></span>
          <motion.button type="button" className="ob-knob" aria-label={last ? 'Finish and create your account' : 'Next slide'}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.6, bottom: 0 }} dragSnapToOrigin
            onDragStart={() => { dragged.current = true; }}
            onDragEnd={(e, { offset }) => { if (offset.y < -PUSH) step(1); setTimeout(() => { dragged.current = false; }, 0); }}
            onClick={() => { if (!dragged.current) step(1); }}
            whileTap={{ scale: 0.94 }}>
            Go
          </motion.button>
        </div>
        <span className="ob-count" aria-live="polite">{i + 1}/{SLIDES.length}</span>
      </div>
    </main>
  );
}
