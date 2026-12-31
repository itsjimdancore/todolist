'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAX_MESSAGE, MAX_NAME } from '@/lib/christmas';
import { inNewYear, isNewYear, removeNewYearCard, saveNewYearCard } from '@/lib/newYear';
import { friendlyError } from '@/lib/firebase';
import { nameOf } from '@/lib/data';
import { useToast } from '../Toast';
import { CardFront, WaxSeal } from './cardArt';
import '../christmas/christmas.css';
import '../christmas/page.css';
import './card.css';

// Writing my New Year card to my partner (the Christmas card's desk, at night). Sealed before midnight, it stays hidden
// from them until the year turns. It can be changed until they open it.
// api: useNewYear() · to: the email of the partner I named · name: what I call them ·
// calledMe: what they call me · onShow({ card }): shows it as it appears after midnight
export default function NewYearCard({ user, api, to, name, calledMe = '', onShow, onPartner, onBack }) {
  const { year, mine } = api;
  const [open, setOpen] = useState(() => inNewYear());
  const [early, setEarly] = useState(() => !isNewYear());
  useEffect(() => {
    const t = setInterval(() => { setOpen(inNewYear()); setEarly(!isNewYear()); }, 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="xp xp-study ny-study">
      <button type="button" className="xm-btn xp-back" onClick={onBack}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>Back to the countdown
      </button>
      {mine === undefined ? null : mine && (mine.openedAt || !open) ? <Sent card={mine} to={to} onShow={onShow} />
        : !open ? (
          <div className="xp-note">
            <WaxSeal className="big" />
            <h1>The desk is closed</h1>
            <p>You can write your New Year card here from 26 December to 6 January.</p>
          </div>
        ) : !to ? (
          <div className="xp-note">
            <h1>Who is your card for?</h1>
            <p>Add your partner first. Then you can write them a New Year card here.</p>
            <button type="button" className="xm-btn gold" onClick={onPartner}>Add your partner</button>
          </div>
        ) : <Desk key={`${year}:${to}`} user={user} year={year} to={to} name={name} me={nameOf(user).split(' ')[0]} calledMe={calledMe} mine={mine} early={early} onShow={onShow} />}
    </div>
  );
}

function Sent({ card, to, onShow }) {
  const at = card.openedAt?.toDate?.();
  const who = card.toName || to;
  return (
    <div className="xp-note">
      <div className="xp-front-card"><CardFront year={card.year} /></div>
      <h1>{at ? `${who} opened your card` : 'Your card is sent'}</h1>
      <p>{at ? at.toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : `${who} hasn't opened it yet.`}</p>
      {onShow && <button type="button" className="xm-btn" onClick={() => onShow({ card })}>See it again</button>}
    </div>
  );
}

const draftKey = (year, uid) => `newyear-draft:${year}:${uid}`;
const readDraft = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const keepDraft = (k, v) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch {} };

// it's signed with what they call me: saved as "Love" or "My love", it's from "Your love"
const signed = (called) => `Your ${called.trim().replace(/^(my|your)\s+/i, '')}`.slice(0, MAX_NAME);

function Desk({ user, year, to, name, me, calledMe, mine, early, onShow }) {
  const toast = useToast();
  const key = draftKey(year, user.uid);
  // both names are null until I change them myself, and follow what we've saved each other as (cards begun earlier had my own name)
  const [v, setV] = useState(() => {
    const from = readDraft(key) || { toName: mine?.toName ?? null, message: mine?.message || '', sign: mine?.sign ?? null };
    return { ...from, toName: from.toName || null, sign: from.sign === me ? null : from.sign };
  });
  const sign = v.sign ?? signed(calledMe || me);
  const toName = v.toName ?? name;
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const words = useRef(null);
  // the page never scrolls: the handwriting gets smaller as the message fills the card (see ChristmasCard)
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
  const card = { toName: toName.trim(), message: v.message.trim(), sign: sign.trim() };
  const changed = !mine || ['toName', 'message', 'sign'].some((k) => mine[k] !== card[k]) || mine.to !== to;
  const who = card.toName || 'your partner';
  const done = mine && !changed && !busy;
  const run = async (work, ok) => {
    setBusy(true);
    try { await work(); keepDraft(key, null); toast(ok); } catch (err) { toast(err?.code === 'permission-denied' ? "Your card isn't saved: this app isn't allowed to keep it. Your words are still here." : friendlyError(err), 'err'); } finally { setBusy(false); setSure(false); }
  };
  const seal = (e) => {
    e.preventDefault();
    run(() => saveNewYearCard(user, year, to, card, mine), mine ? 'Changes saved' : early ? 'Card sealed until midnight' : `Card sent to ${who}`);
  };

  return (
    <form className="xp-desk" onSubmit={seal}>
      <div className="xp-paper">
        <h2>Happy New Year</h2>
        <label className="dear"><span>Dear</span><input value={toName} maxLength={MAX_NAME} onChange={change('toName')} aria-label="Name on the card" placeholder="Their name" autoComplete="off" /></label>
        <textarea ref={words} value={v.message} maxLength={MAX_MESSAGE} onChange={change('message')} rows={2} aria-label="Your message" placeholder="Write your message here" />
        <input className="sign" value={sign} maxLength={MAX_NAME} onChange={change('sign')} aria-label="Signed" placeholder="Your name" autoComplete="off" />
        {v.message.length > MAX_MESSAGE - 200 && <p className="cnt">{MAX_MESSAGE - v.message.length} left</p>}
      </div>
      <div className="xp-side">
        <div className="xp-front-card"><CardFront year={year} /></div>
        <h1>{done ? (early ? 'Your card is ready' : 'Your card is sent') : `Write ${name ? `${name}'s` : 'their'} card`}</h1>
        <p role="status">
          {done
            ? early ? `Hidden from ${who} until ${year} begins. You can still change it.` : `${who} hasn't opened it yet, so you can still change it.`
            : early ? `It appears over the fireworks for ${who} just after midnight.` : `It appears on ${who}'s New Year page straight away.`}
        </p>
        <button type="submit" className="xp-seal" disabled={busy || !card.message || !changed}>
          <WaxSeal /><span>{busy ? 'Saving…' : mine ? 'Save changes' : early ? 'Seal the card' : 'Seal and send'}</span>
        </button>
        {onShow && <button type="button" className="xm-btn ny-look" disabled={!card.message} onClick={() => onShow({ card: { ...card, id: 'preview', kind: 'newyear', year } })}>Preview the card</button>}
        {mine && <div className="two">
          {sure ? (
            <>
              <button type="button" className="xm-btn" disabled={busy} onClick={() => run(() => removeNewYearCard(user, year), 'Card removed')}>Yes, remove it</button>
              <button type="button" className="xm-btn" onClick={() => setSure(false)}>Keep it</button>
            </>
          ) : (
            <button type="button" className="xm-btn plain" onClick={() => setSure(true)}>Remove card</button>
          )}
        </div>}
      </div>
    </form>
  );
}
