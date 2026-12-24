'use client';
import { useEffect, useState } from 'react';
import { isChristmas, nextChristmas, timeLeft } from '@/lib/christmas';
import { CAROLS, playCarol, stopCarol, useCarol } from '@/lib/carols';
import { nameOf } from '@/lib/data';
import { LightsButton, Scenes, initial } from './ChristmasShow';
import LivingRoom from './LivingRoom';
import Snow from './Snow';
import { Landscape } from './SnowyNight';
import './christmas.css';
import './page.css';

let beenIn = false; // the night plays once each time the app is opened; after that the page starts in the room

// The Christmas page. Until Christmas: the countdown over our house, on one screen. The moment it reaches
// zero (and until 6 January) the page is the thing itself: the snowy night, the sitting room, and their card if there's one.
// api: useChristmas() · name: what I call my partner · canMusic: nothing else is playing · onShow({ card, demo }): plays it
// full screen · onOpened(card) · onWrite: to the page where my card is written (ChristmasCard)
export default function ChristmasPage({ user, api, name, canMusic = true, onShow, onOpened, onWrite }) {
  const { mine, theirs } = api;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const me = nameOf(user).split(' ')[0];
  const today = new Date(now);
  if (isChristmas(today)) {
    return (
      <section className="xm-show page" aria-label="Merry Christmas">
        <Scenes card={theirs || { toName: me }} letters={[initial(name), initial(me)]} start={beenIn ? 'room' : 'night'} music={canMusic}
          onRoom={() => { beenIn = true; }} onOpened={() => onOpened(theirs)}>
          {mine === null && <button type="button" className="xm-btn" onClick={onWrite}>{name ? `Write ${name}'s card` : 'Write a card'}</button>}
        </Scenes>
      </section>
    );
  }
  return <Waiting now={now} name={name} me={me} mine={mine} theirs={theirs} onShow={onShow} />;
}

// ---- before Christmas: one screen, nothing to scroll. The baubles count down over our house in the snow, the same
// picture that comes alive at midnight. "Come inside" goes into the sitting room.
const UNITS = [['days', 'day', 'ruby'], ['hours', 'hour', 'gold'], ['minutes', 'minute', 'pine'], ['seconds', 'second', 'rose']];

function Waiting({ now, name, me, mine, theirs, onShow }) {
  const [inside, setInside] = useState(false);
  const [on, setOn] = useState(true);
  const left = timeLeft(nextChristmas(new Date(now)), now);
  // what the page becomes at midnight: with my card to them if I've written it, or a stand-in for the words
  const demo = () => onShow({ demo: true, card: mine || { toName: name, message: 'This is where your own words will be.\n\nChoose “Write a card” in the menu to write them.', sign: me } });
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
            <button type="button" className="xm-btn" onClick={demo}>See the demo</button>
          </div>
        </div>
        <div className="xp-foot"><Songs /></div>
      </div>
    </section>
  );
}

// the music box: play or stop, and the next carol
function Songs() {
  const carol = useCarol();
  const at = CAROLS.findIndex((c) => c.id === carol.id);
  return (
    <div className="xp-songs">
      <button type="button" className="xm-btn" onClick={() => (carol.on ? stopCarol() : playCarol())} aria-label={`${carol.on ? 'Stop' : 'Play'} ${CAROLS[at].name}`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{carol.on ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M7 4v16l13-8z" />}</svg>
        {CAROLS[at].name}
      </button>
      <button type="button" className="xm-btn round" onClick={() => playCarol(CAROLS[(at + 1) % CAROLS.length].id)} aria-label="Next carol">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5v14l9-7zM15 5h3.5v14H15z" /></svg>
      </button>
    </div>
  );
}
