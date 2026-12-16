'use client';
import { useEffect, useState } from 'react';
import { MAX_NAME } from '@/lib/data';
import { friendlyError } from '@/lib/firebase';
import { Avatar } from '@/lib/people';
import { useToast } from './Toast';

// The Partner page's Settings, at the top: the two of us, what we call each other, and the two ways sharing goes.
// The pet names are the heart of it, written by hand like a note: the one they gave you, and the one you gave them
// (yours is edited in place). Under them, sharing said as two plain sentences, each with its fix when it's off.
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export default function Bond({ me, myName, partner, added, nick, busy, first, partnerName, onShareBack, mail, addForm }) {
  const other = partner || (added ? { email: added, name: '' } : null);
  const otherFirst = partner ? first : added ? added.split('@')[0] : '';
  const mineOn = !!added && (!partner || added === partner.email);
  const theirsOn = !!partner;
  const both = mineOn && theirsOn;
  const myFirst = myName.split(' ')[0];
  const waiting = !!(partner && nick && !nick.theirsReady); // what they call me is still on its way
  const meCalled = (partner && nick?.theirs) || myFirst;
  const real = partner ? cap((partner.name || partner.email.split('@')[0]).split(' ')[0]) : '';
  const status = both ? 'Shared both ways' : theirsOn ? `Only ${otherFirst} shares with you so far`
    : mineOn ? `Waiting for ${otherFirst} to add you back` : 'Add your partner to share everything';

  return (
    <section className={both ? 'bd-bond both' : 'bd-bond'} aria-label="You and your partner">
      <header className="bd-top">
        <span className="bd-pair" aria-hidden="true">
          <Avatar person={me} size={56} title={false} />
          {other ? <Avatar person={{ email: other.email, displayName: other.name }} size={56} title={false} />
            : <span className="bd-empty">?</span>}
        </span>
        <div className="bd-who">
          {/* the two of us as we saved each other: me as they call me, them as I call them (else our first names) */}
          <h2 className="bd-title" aria-busy={waiting || undefined}>
            {waiting ? <span className="bd-loading bd-title-wait" aria-hidden="true" />
              : other ? (
                // each name stays whole (emoji and all); a narrow screen breaks the line at the "&" only
                <><span className="bd-nm">{meCalled}</span> &amp; <span className="bd-nm">{partner ? first || partnerName : otherFirst}</span></>
              ) : myFirst}
          </h2>
          <p className={both ? 'bd-status on' : 'bd-status'}>{status}</p>
        </div>
      </header>

      {partner ? (
        <div className="bd-names">
          <div className="bd-note">
            <span className="bd-note-l">{first} calls you</span>
            {/* the name they saved for me, read live from their settings and shown exactly as they wrote it */}
            {nick?.theirs ? <span className="bd-hand">{nick.theirs}</span>
              : nick && !nick.theirsReady ? <span className="bd-hand bd-loading" role="status" aria-label={`Getting what ${first} calls you`} />
                : <span className="bd-hand none">No pet name yet</span>}
            <span className="bd-hint">{nick?.theirsReady && !nick.theirs ? `When ${first} gives you one, it shows here.` : `Only ${first} can change it.`}</span>
          </div>
          <div className="bd-note mine">
            {nick ? <NickInput nick={nick} real={real} /> : (
              <><span className="bd-note-l">Their email</span><span className="bd-mail">{partner.email}</span></>
            )}
          </div>
        </div>
      ) : !added && <div className="bd-ask">{addForm}</div>}

      {other && (
        <ul className="bd-ways" aria-label="Sharing">
          <li className={mineOn ? 'on' : ''}>
            <Way dir="out" />
            <span className="bd-way-t">
              <b>Your things</b>
              {mineOn ? <span>{otherFirst} sees and changes them</span> : <span>Private for now</span>}
            </span>
            {mineOn ? <span className="bd-state">On</span>
              : <button type="button" className="btn primary bd-fix" disabled={busy} onClick={onShareBack}>Share with {first}</button>}
          </li>
          <li className={theirsOn ? 'on' : ''}>
            <Way dir="in" />
            <span className="bd-way-t">
              <b>{otherFirst}&apos;s things</b>
              {theirsOn ? <span>You see and change them</span> : <span>Shows once {otherFirst} adds you back</span>}
            </span>
            {theirsOn ? <span className="bd-state">On</span>
              : <a className="btn bd-fix" href={mail}>Email {otherFirst}</a>}
          </li>
        </ul>
      )}
    </section>
  );
}

// a small mark for which way a row's sharing goes: from you to them, or from them to you
function Way({ dir }) {
  return (
    <svg className="bd-way" width="34" height="14" viewBox="0 0 34 14" aria-hidden="true">
      <circle cx="4" cy="7" r="3" />
      <circle cx="30" cy="7" r="3" />
      <path d={dir === 'out' ? 'M9 7h15m-4-4 4 4-4 4' : 'M25 7H10m4-4-4 4 4 4'} />
    </svg>
  );
}

// What I call my partner (they can see it), handwritten and edited in place. Saved on blur or Enter;
// empty removes it, Escape puts it back.
function NickInput({ nick, real }) {
  const toast = useToast();
  const [v, setV] = useState(nick.mine);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setV(nick.mine); }, [nick.mine]);
  async function save(e) {
    e?.preventDefault();
    const next = v.replace(/\s+/g, ' ').trim();
    if (next === nick.mine || busy) return;
    setBusy(true);
    try {
      await nick.save(next);
      toast(next ? `Saved ${real} as ${next}` : `Pet name removed. ${real} shows by their name again.`);
    } catch (er) {
      setV(nick.mine);
      toast(`Pet name not saved: ${friendlyError(er)}`, 'err');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="bd-nick-f" onSubmit={save}>
      <label className="bd-note-l" htmlFor="partner-nick">You call {real}</label>
      <input id="partner-nick" className="bd-hand" value={v} maxLength={MAX_NAME} placeholder="Give them a pet name" autoComplete="off"
        aria-describedby="partner-nick-hint" onChange={(e) => setV(e.target.value)} onBlur={() => save()}
        onKeyDown={(e) => { if (e.key === 'Escape') setV(nick.mine); }} />
      <span id="partner-nick-hint" className="bd-hint">{real} sees this name. Change it here anytime.</span>
    </form>
  );
}
