'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAX_MESSAGE, MAX_NAME, inSeason, isChristmas, removeCard, saveCard } from '@/lib/christmas';
import { friendlyError } from '@/lib/firebase';
import { nameOf } from '@/lib/data';
import { useToast } from '../Toast';
import { Seal } from './CardGift';
import { CardFront, Swag } from './cardArt';
import './christmas.css';
import './page.css';

// Writing my card to my partner: a page of its own, a desk with the card lying on it. It can be written all
// season (1 December to 6 January). One sealed before Christmas stays hidden from them until Christmas Day, when it appears
// on their Christmas page.
// api: useChristmas() · to: the email of the partner I named · name: what I call them · onShow({ card, demo }): plays it
export default function ChristmasCard({ user, api, to, name, onShow, onPartner, onBack }) {
  const { year, mine } = api;
  const [open, setOpen] = useState(() => inSeason());
  const [early, setEarly] = useState(() => !isChristmas()); // they'll get it on Christmas Day
  useEffect(() => {
    const t = setInterval(() => { setOpen(inSeason()); setEarly(!isChristmas()); }, 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="xp xp-study">
      <button type="button" className="xm-btn xp-back" onClick={onBack}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>Back to Christmas
      </button>
      {mine === undefined ? null : mine && (mine.openedAt || !open) ? <Sent card={mine} to={to} onShow={onShow} />
        : !open ? (
          <div className="xp-note">
            <Seal className="big" />
            <h1>The desk is closed</h1>
            <p>You can write your Christmas card here from 1 December to 6 January.</p>
          </div>
        ) : !to ? (
          <div className="xp-note">
            <h1>Who is your card for?</h1>
            <p>Add your partner first. Then you can write them a Christmas card at this desk.</p>
            <button type="button" className="xm-btn gold" onClick={onPartner}>Add your partner</button>
          </div>
        ) : <Desk key={`${year}:${to}`} user={user} year={year} to={to} name={name} me={nameOf(user).split(' ')[0]} mine={mine} early={early} onShow={onShow} />}
    </div>
  );
}

function Sent({ card, to, onShow }) {
  const at = card.openedAt?.toDate?.();
  const who = card.toName || to;
  return (
    <div className="xp-note">
      <div className="xp-front-card"><CardFront /></div>
      <h1>{at ? `${who} opened your card` : 'Your card is sent'}</h1>
      <p>{at ? at.toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : `${who} hasn't opened it yet.`}</p>
      <button type="button" className="xm-btn" onClick={() => onShow({ card, start: 'room' })}>See it again</button>
    </div>
  );
}

const draftKey = (year, uid) => `christmas-draft:${year}:${uid}`;
const readDraft = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const keepDraft = (k, v) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch {} };

function Desk({ user, year, to, name, me, mine, early, onShow }) {
  const toast = useToast();
  const key = draftKey(year, user.uid);
  const [v, setV] = useState(() => readDraft(key) || { toName: mine?.toName ?? name, message: mine?.message || '', sign: mine?.sign ?? me });
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const words = useRef(null);
  // the page never scrolls, so the handwriting gets smaller as the message fills the card (16px is the smallest a phone
  // can type in without zooming; past that the words move inside the card)
  useLayoutEffect(() => {
    const el = words.current;
    if (!el) return undefined;
    const fit = () => {
      let size = 25;
      do el.style.setProperty('--ink', `${size}px`); while (el.scrollHeight > el.clientHeight + 1 && (size -= 1) >= 16);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [v.message]);
  const change = (k) => (e) => { const next = { ...v, [k]: e.target.value }; setV(next); keepDraft(key, next); };
  const card = { toName: v.toName.trim(), message: v.message.trim(), sign: v.sign.trim() };
  const changed = !mine || ['toName', 'message', 'sign'].some((k) => mine[k] !== card[k]) || mine.to !== to;
  const who = card.toName || 'your partner';
  const done = mine && !changed && !busy;
  const run = async (work, ok) => {
    setBusy(true);
    try { await work(); keepDraft(key, null); toast(ok); } catch (err) { toast(friendlyError(err), 'err'); } finally { setBusy(false); setSure(false); }
  };
  const seal = (e) => {
    e.preventDefault();
    run(() => saveCard(user, year, to, card, mine), mine ? 'Changes saved' : early ? 'Card sealed until Christmas Day' : `Card sent to ${who}`);
  };

  return (
    <form className="xp-desk" onSubmit={seal}>
      <div className="xp-paper">
        <Swag />
        <h2>Merry Christmas</h2>
        <label className="dear"><span>Dear</span><input value={v.toName} maxLength={MAX_NAME} onChange={change('toName')} aria-label="Name on the card" placeholder="Their name" autoComplete="off" /></label>
        <textarea ref={words} value={v.message} maxLength={MAX_MESSAGE} onChange={change('message')} rows={2} aria-label="Your message" placeholder="Write your message here" />
        <input className="sign" value={v.sign} maxLength={MAX_NAME} onChange={change('sign')} aria-label="Signed" placeholder="Your name" autoComplete="off" />
        {v.message.length > MAX_MESSAGE - 200 && <p className="cnt">{MAX_MESSAGE - v.message.length} left</p>}
      </div>
      <div className="xp-side">
        <div className="xp-front-card"><CardFront /></div>
        <h1>{done ? (early ? 'Your card is ready' : 'Your card is sent') : `Write ${name ? `${name}'s` : 'their'} card`}</h1>
        <p role="status">
          {done
            ? early ? `Hidden from ${who} until Christmas Day starts. You can still change it.` : `${who} hasn't opened it yet, so you can still change it.`
            : early ? `It appears on ${who}'s Christmas page when Christmas Day starts.` : `It appears on ${who}'s Christmas page straight away.`}
        </p>
        <button type="submit" className="xp-seal" disabled={busy || !card.message || !changed}>
          <Seal /><span>{busy ? 'Saving…' : mine ? 'Save changes' : early ? 'Seal the card' : 'Seal and send'}</span>
        </button>
        <div className="two">
          {sure ? (
            <>
              <button type="button" className="xm-btn" disabled={busy} onClick={() => run(() => removeCard(user, year), 'Card removed')}>Yes, remove it</button>
              <button type="button" className="xm-btn" onClick={() => setSure(false)}>Keep it</button>
            </>
          ) : (
            <>
              <button type="button" className="xm-btn" onClick={() => onShow({ card, demo: early })}>{early ? 'See the demo' : 'See how it looks'}</button>
              {mine && <button type="button" className="xm-btn plain" onClick={() => setSure(true)}>Remove card</button>}
            </>
          )}
        </div>
      </div>
    </form>
  );
}
