'use client';
import { useEffect, useState } from 'react';
import LivePhoto, { MOVE, preload } from './LivePhoto';
import Snow from './Snow';
import './christmas.css';

const HOLD = 8600; // reading time before the view moves in through the window

// Our house in the snow at night: the countdown's picture, and where the animation begins
export function Landscape({ move = null }) {
  return <LivePhoto scene="night" move={move} />;
}

// Snow over the house; "Merry Christmas" and the names (both of ours) are written across the sky, then in through the window.
// stay: we've just come out of the house. The view draws back from the window, and stays until "Come inside".
export default function SnowyNight({ names = [], stay = false, onDone }) {
  const [go, setGo] = useState(false);
  useEffect(() => { preload('room'); }, []);
  useEffect(() => {
    if (stay) return undefined;
    const t = setTimeout(() => setGo(true), HOLD);
    return () => clearTimeout(t);
  }, [stay]);
  useEffect(() => {
    if (!go) return undefined;
    const t = setTimeout(onDone, MOVE.in);
    return () => clearTimeout(t);
  }, [go]); // eslint-disable-line react-hooks/exhaustive-deps
  const fit = Math.max(0.42, Math.min(1, 13 / Math.max(1, ...names.map((n) => n.length + 2)))); // long names are written smaller
  return (
    <div className={`xm-scene xm-night${stay ? ' stay' : ''}${go ? ' go' : ''}`}>
      <Landscape move={go ? 'in' : stay ? 'out' : null} />
      <Snow count={190} />
      <p className="xm-words"><span className="l1"><i>Merry</i> <i>Christmas</i></span>{names.length > 0 && <span className="l2" style={{ '--fit': fit }}>{names.map((n, i) => <b key={i}>{i ? ' ' : ''}<em>{n}{i < names.length - 1 ? ' &' : ''}</em></b>)}</span>}</p>
      <Snow close count={11} />
      {stay && !go && <div className="xm-acts"><button type="button" className="xm-btn gold" onClick={() => setGo(true)}>Come inside</button></div>}
    </div>
  );
}
