'use client';
import { useEffect, useState } from 'react';
import { MAX_NAME } from '@/lib/data';
import { friendlyError } from '@/lib/firebase';
import { Avatar } from '@/lib/people';
import { useToast } from './Toast';

// The Partner page's Settings, at the top: the two of us and the two ways sharing goes.
// The two of us, joined by the two ways sharing goes: mine to them on top, theirs to me below. A solid line
// with an arrow where it's on, a dashed one where it isn't, with what to do about it right on the line.
// Under each of us: our name, and the nickname the other one saved (mine for them, editable here).
export default function Bond({ me, myName, partner, added, nick, busy, first, partnerName, onShareBack, mail, addForm }) {
  const other = partner || (added ? { email: added, name: '' } : null);
  const otherFirst = partner ? first : added ? added.split('@')[0] : '';
  const mineOn = !!added && (!partner || added === partner.email);
  const theirsOn = !!partner;
  const both = mineOn && theirsOn;
  const Lane = ({ on, dir, label, children }) => (
    <div className={`bd-lane ${dir}${on ? ' on' : ''}`}>
      <span className="bd-line" aria-hidden="true"><i /></span>
      <span className="bd-cap"><b>{label}</b>{children}</span>
    </div>
  );
  return (
    <section className={both ? 'bd-bond both' : 'bd-bond'} aria-label="You and your partner">
      <div className="bd-p is-me">
        <Avatar person={me} size={72} title={false} />
        <b className="bd-name">{myName.split(' ')[0]}</b>
        <span className="bd-nick">
          {partner && nick?.theirs ? <>{first} calls you <em>{nick.theirs}</em></> : partner ? `${first} hasn't saved a name for you` : 'You'}
        </span>
      </div>

      <div className="bd-lanes">
        <Lane on={mineOn} dir="to-them" label={other ? `Yours → ${otherFirst}` : 'Yours'}>
          {mineOn ? <span>{otherFirst} sees and changes your things</span>
            : partner ? <button type="button" className="bd-do" disabled={busy} onClick={onShareBack}>Share yours with {first}</button>
              : <span>Not shared with anyone</span>}
        </Lane>
        <Lane on={theirsOn} dir="to-me" label={other ? `${otherFirst}'s → you` : 'Theirs'}>
          {theirsOn ? <span>You see and change {first}&apos;s things</span>
            : added ? <span>Waiting for {otherFirst} to add you back · <a className="bd-do" href={mail}>Email them</a></span>
              : <span>Shows once they add you</span>}
        </Lane>
      </div>

      <div className="bd-p is-them">
        {other ? <Avatar person={{ email: other.email, displayName: other.name }} size={72} title={false} />
          : <span className="bd-empty" aria-hidden="true">?</span>}
        {partner ? (
          <>
            <b className="bd-name">{partnerName}</b>
            {nick ? <NickInput nick={nick} real={(partner.name || partner.email.split('@')[0]).split(' ')[0]} /> : <span className="bd-nick">{partner.email}</span>}
          </>
        ) : added ? (
          <><b className="bd-name">{otherFirst}</b><span className="bd-nick">{added}</span></>
        ) : (
          <b className="bd-name">Who&apos;s your partner?</b>
        )}
      </div>
      {!partner && !added && <div className="bd-ask">{addForm}</div>}
    </section>
  );
}

// What I call my partner (they can see it): written under their name, edited in place. Saved on blur or Enter;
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
      toast(next ? `Saved ${real} as ${next}` : `Nickname removed. ${real} shows by their name again.`);
    } catch (er) {
      setV(nick.mine);
      toast(`Nickname not saved: ${friendlyError(er)}`, 'err');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="bd-nick-f" onSubmit={save}>
      <label htmlFor="partner-nick">You call {real}</label>
      <input id="partner-nick" value={v} maxLength={MAX_NAME} placeholder="Add a nickname" autoComplete="off"
        onChange={(e) => setV(e.target.value)} onBlur={() => save()}
        onKeyDown={(e) => { if (e.key === 'Escape') setV(nick.mine); }} />
      <span className="bd-hint">{real} can see it</span>
    </form>
  );
}
