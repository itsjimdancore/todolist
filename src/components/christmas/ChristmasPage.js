'use client';
import { useEffect, useState } from 'react';
import { isChristmas, nextChristmas, timeLeft } from '@/lib/christmas';
import { nameOf } from '@/lib/data';
import { LightsButton, Scenes, Songs, initial } from './ChristmasShow';
import LivingRoom from './LivingRoom';
import Snow from './Snow';
import { Landscape } from './SnowyNight';
import './christmas.css';
import './page.css';

// The Christmas page. Until Christmas: the countdown over our house, on one screen. The moment it reaches
// zero (and until 6 January) the page is the thing itself: the snowy night, the sitting room, and their card if there's one. It
// plays every time the page is opened (Skip goes straight to the room).
// The card I wrote can be opened there too: under the tree if they haven't written one, or with a button of its own.
// api: useChristmas() · name: what I call my partner · greet: our names, as we've saved each other · canMusic: nothing else is playing · onShow({ card }): plays it
// full screen · covered: something is playing full screen over the page · onOpened(card) · onWrite: to the page where my card is written (ChristmasCard)
export default function ChristmasPage({ user, api, name, greet, canMusic = true, covered = false, onShow, onOpened, onWrite }) {
  const { mine, theirs } = api;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const me = nameOf(user).split(' ')[0];
  const today = new Date(now);
  if (isChristmas(today)) {
    const own = mine && { card: mine, label: `See your card to ${mine.toName || name || 'your partner'}` };
    return (
      <section className="xm-show page" aria-label="Merry Christmas">
        {!covered && <Scenes card={theirs || mine || {}} label={theirs ? '' : own?.label} also={theirs ? own : null} greet={greet} letters={[initial(name), initial(me)]} music={canMusic}
          onOpened={onOpened}>
          {mine === null && <button type="button" className="xm-btn" onClick={onWrite}>{name ? `Write ${name}'s card` : 'Write a card'}</button>}
        </Scenes>}
      </section>
    );
  }
  return <Waiting now={now} name={name} me={me} theirs={theirs} onShow={onShow} />;
}

// ---- before Christmas: one screen, nothing to scroll. The baubles count down over our house in the snow, the same
// picture that comes alive at midnight. "Come inside" goes into the sitting room.
const UNITS = [['days', 'day', 'ruby'], ['hours', 'hour', 'gold'], ['minutes', 'minute', 'pine'], ['seconds', 'second', 'rose']];

function Waiting({ now, name, me, theirs, onShow }) {
  const [inside, setInside] = useState(false);
  const [on, setOn] = useState(true);
  const left = timeLeft(nextChristmas(new Date(now)), now);
  const waiting = theirs && <button type="button" className="xm-btn gold" onClick={() => onShow({ card: theirs })}>{theirs.openedAt ? 'See your card again' : 'Open your Christmas card'}</button>;

  if (inside) {
    return (
      <section className="xm-show page" aria-label="Our sitting room">
        <div className="xm-scene">
          <LivingRoom on={on} letters={[initial(name), initial(me)]} />
          <div className="xm-top"><span className="grow" /><Songs /></div>
          <div className="xm-acts now">
            <LightsButton on={on} onClick={() => setOn((v) => !v)} />
            <button type="button" className="xm-btn gold" onClick={() => setInside(false)}>Back to the countdown</button>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="xm-show page" aria-label="Countdown to Christmas">
      <div className="xm-scene xm-night xp-front">
        <Landscape />
        <Snow count={130} />
        <div className="xp-hero">
          <div role="timer" aria-label={`${left.days} days, ${left.hours} hours and ${left.minutes} minutes until Christmas`}>
            <ol className="xp-balls" aria-hidden="true">
              {UNITS.map(([k, one, color]) => (
                <li key={k} className={color}><span className="ball"><b>{String(left[k]).padStart(2, '0')}</b><small>{left[k] === 1 ? one : k}</small></span></li>
              ))}
            </ol>
            <h1>until Christmas</h1>
          </div>
          <div className="xp-cta">
            {waiting}
            <button type="button" className={waiting ? 'xm-btn' : 'xm-btn gold'} onClick={() => setInside(true)}>Come inside</button>
          </div>
        </div>
        <div className="xp-foot"><Songs /></div>
      </div>
    </section>
  );
}
