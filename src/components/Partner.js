'use client';
import { useEffect, useState } from 'react';
import SheetGrab from './SheetGrab';
import { PHONE } from './Sheet';
import { friendlyError } from '@/lib/firebase';
import { emailOf, nameOf } from '@/lib/data';
import { EMAIL_RE } from '@/lib/permissions';
import { addPartner, removePartner, stopSeeing } from '@/lib/partner';
import { appUrl } from '@/lib/appUrl';
import { Avatar, displayName } from '@/lib/people';
import { useToast } from './Toast';
import PartnerTogether from './PartnerTogether';
import Bond from './PartnerBond';

// What a partner sees and changes, shown as a checklist beside the partner card (below it on narrow screens)
const SHARED = ['Lists', 'Love letters', 'Unplaced tasks', 'Calendar', 'Music', 'Activity'];

// An email to let them know, opened in their mail app (Gmail etc.), the same way list sharing offers it
const mailTo = (to, from) => `mailto:${to}?subject=${encodeURIComponent(`${from} added you as their partner`)}&body=${encodeURIComponent(
  `I added you as my partner on our shared to-do app, so you can see and change everything of mine: lists, love letters, the calendar and music.\n\nOpen it here: ${appUrl('/?view=partner')}\n\nSign in with this email address, then tap "Add back" to share yours with me too.`,
)}`;

// "Not now" on the prompt below, remembered on this device per person and per time they added me
const promptKey = (p) => `partner-prompt:${p.uid}:${p.at?.getTime?.() || 0}`;
const wasDismissed = (p) => { try { return localStorage.getItem(promptKey(p)) === 'later'; } catch { return false; } };

// Pops up when someone has added me as their partner and I haven't shared mine back: one tap shares everything
// of mine with them too (their things are already mine to see). "Not now" leaves it on the Partner page.
export function PartnerPrompt({ user, api }) {
  const toast = useToast();
  const { partner, both, added, loading } = api;
  const [hidden, setHidden] = useState(null); // promptKey of the one I've just answered
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!partner || both) return undefined;
    const onKey = (e) => e.key === 'Escape' && later();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  if (loading || !partner || both || hidden === promptKey(partner) || wasDismissed(partner)) return null;

  const who = displayName({ email: partner.email, displayName: partner.name });
  const first = who.split(' ')[0];
  function later() {
    try { localStorage.setItem(promptKey(partner), 'later'); } catch {}
    setHidden(promptKey(partner));
  }
  async function share() {
    setBusy(true);
    try {
      await addPartner(user, partner.email);
      setHidden(promptKey(partner));
      toast(`You and ${first} are partners now. You each see everything.`);
    } catch (e) {
      toast(friendlyError(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && later()}>
      <div className="modal small-modal partner-prompt" role="dialog" aria-modal="true" aria-labelledby="pp-title">
        <SheetGrab onClose={later} media={PHONE} label="window" />
        <div className="m-h">
          <h2 id="pp-title">{who} added you as their partner</h2>
          <button className="ic" type="button" onClick={later} aria-label="Not now">✕</button>
        </div>
        <div className="m-b">
          <div className="pp-who">
            <Avatar person={{ email: partner.email, displayName: partner.name }} size={48} />
            <span>{partner.email}</span>
          </div>
          <p>You can now see and change everything of {first}&apos;s: lists, love letters, the calendar, music and activity.</p>
          <p><b>Share yours with {first} too</b>, so {first} sees your lists, letters, music and activity?</p>
          {added && added !== partner.email && (
            <p className="muted">This stops sharing yours with {added} (one partner at a time).</p>
          )}
        </div>
        <div className="m-f end">
          <button className="btn" type="button" onClick={later}>Not now</button>
          <button className="btn primary" type="button" onClick={share} disabled={busy} autoFocus>
            {busy ? 'Sharing…' : 'Yes, share mine'}
          </button>
        </div>
      </div>
    </div>
  );
}

// The Partner page. Works like sharing a list: add your partner by email and they see and change everything of yours
// straight away. They add you back (one tap) to share theirs. api: usePartner(user). contacts: people to pick from.
// Wide: the partner card, nicknames and requests on the left, "What you share" on the right, removing at the bottom.
// Narrow: the same, one under the other.
// tab: 'together' (the live dashboard, once I can see theirs) or 'settings' (all of the below). live: what the dashboard shows.
export default function Partner({ user, api, contacts = [], nick = null, tab = 'together', onTab = () => {}, live = null, cards = [], onCard, onChristmas = null }) {
  const toast = useToast();
  const me = emailOf(user);
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(''); // which removal is asking once more: 'both' | 'added'
  const { added, partner, both, others, loading } = api;
  const name = (p) => displayName({ email: p.email, displayName: p.name });
  const first = (p) => (p === partner && nick?.mine) || name(p).split(' ')[0];
  const mePerson = { email: me, displayName: nameOf(user), photoURL: user.photoURL };

  const run = async (work, ok) => {
    setBusy(true);
    try { await work(); if (ok) toast(ok); return true; } catch (e) { toast(friendlyError(e), 'err'); return false; } finally { setBusy(false); setSure(''); }
  };
  async function add(e) {
    e.preventDefault();
    const v = email.trim().toLowerCase();
    if (!EMAIL_RE.test(v)) return setErr('Enter an email address, like name@example.com');
    if (v === me) return setErr("That's your own email.");
    if (await run(() => addPartner(user, v), `${v} can now see and change everything of yours`)) setEmail('');
  }

  // who sees what, said once, under the checklist
  const sharedNote = both ? `You and ${first(partner)} each see and change these.`
    : partner && added ? `You see and change ${first(partner)}'s. ${added} sees and changes yours.`
      : partner ? `You see and change ${first(partner)}'s. Add ${first(partner)} back to share yours too.`
        : added ? `${added} sees and changes yours.`
          : 'Your partner sees and changes these straight away.';

  // the ways out, kept apart from everything else at the bottom
  const removals = [];
  if (both) {
    removals.push(
      <Removal key="both" text={`Stop being partners with ${first(partner)}. Your things go private again, and you stop seeing theirs.`}
        label="Remove partner" confirm="Stop sharing both ways" asking={sure === 'both'} busy={busy}
        onAsk={() => setSure('both')} onCancel={() => setSure('')}
        onConfirm={() => run(() => removePartner(user, partner), 'No longer partners. Your things are private again.')} />,
    );
  } else {
    if (added) {
      removals.push(
        <Removal key="added" text={`Stop sharing your things with ${added}.`}
          label="Stop sharing" confirm="Yes, stop sharing" asking={sure === 'added'} busy={busy}
          onAsk={() => setSure('added')} onCancel={() => setSure('')}
          onConfirm={() => run(() => removePartner(user), `${added} no longer sees your things`)} />,
      );
    }
    if (partner) {
      removals.push(
        <Removal key="theirs" text={`Stop seeing ${first(partner)}'s things. ${first(partner)} can add you again later.`}
          label="Remove" busy={busy}
          onConfirm={() => run(() => stopSeeing(partner.uid), `You no longer see ${first(partner)}'s things`)} />,
      );
    }
  }

  // Once they've added me I can see theirs: the page opens on Together, with the setup under Settings
  const tabs = !loading && !!partner && !!live;
  const together = tabs && tab !== 'settings';
  return (
    <div className={tabs ? 'board-wrap partner-wrap has-tabs' : 'board-wrap partner-wrap'}>
      <header className="bar">
        <div className="bar-left">
          <h1>Partner</h1>
          <div className="meta">{tabs ? (both ? `You and ${first(partner)} share everything.` : `You can see ${first(partner)}'s things.`)
            : 'Share everything with one person, like sharing a list.'}</div>
        </div>
      </header>
      {tabs && (
        <nav className="ntx-tabs pd-tabs" role="tablist" aria-label="Partner">
          {[['together', 'Together'], ['settings', 'Settings']].map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={(k === 'settings') !== together} className={(k === 'settings') !== together ? 'on' : ''}
              onClick={() => onTab(k)}><em>{label}</em></button>
          ))}
        </nav>
      )}

      <div className="page-body partner-body">
        {together ? (
          <PartnerTogether {...live} user={user} me={mePerson} partner={partner} name={first(partner)} both={both} nick={nick} busy={busy}
            onAddBack={() => run(() => addPartner(user, partner.email), `You and ${first(partner)} are partners now`)} />
        ) : null}
        {/* Christmas cards we've opened (Workspace › christmas), kept here to open again */}
        {!loading && partner && (cards.length > 0 || onChristmas) && (
          <section className="bd-sec" aria-labelledby="bd-xmas">
            <h2 id="bd-xmas">{cards.some((c) => c.kind === 'newyear') ? 'Christmas and New Year cards' : 'Christmas cards'}</h2>
            <ul className="bd-rows">
              {cards.map((c) => (
                <li key={`${c.kind || 'christmas'}${c.id}`} className="bd-row">
                  <div className="bd-row-t"><b>{c.kind === 'newyear' ? 'New Year' : 'Christmas'} {c.year}</b><span>{c.id.endsWith(user.uid) ? `To ${c.toName || first(partner)}` : `From ${c.sign || c.fromName}`}</span></div>
                  <div className="bd-btns"><button type="button" className="btn small" onClick={() => onCard(c)}>Open</button></div>
                </li>
              ))}
              {onChristmas && (
                <li className="bd-row">
                  <div className="bd-row-t"><b>This Christmas</b><span>The countdown, the tree and carols</span></div>
                  <div className="bd-btns"><button type="button" className="btn small" onClick={onChristmas}>Open</button></div>
                </li>
              )}
            </ul>
          </section>
        )}
        {loading && !together && (
          <div className="bd" role="status" aria-busy="true" aria-label="Loading your partner settings">
            <div className="bd-bond bd-skel" aria-hidden="true" />
          </div>
        )}
        {loading || together ? null : (
          <div className="bd">
            <Bond me={mePerson} myName={displayName(mePerson)} partner={partner} added={added} nick={nick} busy={busy}
              first={partner ? first(partner) : ''} partnerName={partner ? name(partner) : ''}
              onShareBack={() => run(() => addPartner(user, partner.email), `You and ${first(partner)} are partners now`)}
              mail={added ? mailTo(added, nameOf(user)) : ''}
              addForm={(
                <form className="bd-add" onSubmit={add}>
                  <input type="email" inputMode="email" autoCapitalize="none" spellCheck={false} list="partner-contacts" value={email}
                    onChange={(e) => { setEmail(e.target.value); setErr(''); }} placeholder="Their email address" aria-label="Partner's email" autoComplete="off"
                    aria-invalid={!!err || undefined} aria-describedby={err ? 'bd-add-err' : undefined} />
                  <datalist id="partner-contacts">
                    {contacts.map((c) => <option key={c.email} value={c.email}>{displayName(c)}</option>)}
                  </datalist>
                  <button type="submit" className="btn primary" disabled={!email.trim() || busy}>Add</button>
                  {err && <p id="bd-add-err" className="bd-err" role="alert">{err}</p>}
                </form>
              )} />

            <section className="bd-shared" aria-labelledby="bd-shared-h">
              <h2 id="bd-shared-h">What sharing covers</h2>
              <ul>{SHARED.map((x) => <li key={x}>{x}</li>)}</ul>
              <p>{sharedNote} Only the owner of a list or letter can delete, rename or share it.</p>
            </section>

            {others.length > 0 && (
              <section className="bd-sec" aria-labelledby="bd-others">
                <h2 id="bd-others">Also added you <span className="count">{others.length}</span></h2>
                <ul className="bd-rows">
                  {others.map((r) => (
                    <li key={r.uid} className="bd-row">
                      <Avatar person={{ email: r.email, displayName: r.name }} size={36} />
                      <div className="bd-row-t"><b>{name(r)}</b><span>{r.email}</span></div>
                      <div className="bd-btns">
                        <button type="button" className="btn small" disabled={busy}
                          onClick={() => run(() => addPartner(user, r.email), `${first(r)} is your partner now`)}>Make my partner</button>
                        <button type="button" className="btn small" disabled={busy}
                          onClick={() => run(() => stopSeeing(r.uid), 'Removed')}>Remove</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {removals.length > 0 && (
              <section className="bd-sec bd-end" aria-labelledby="bd-end-h">
                <h2 id="bd-end-h">Stop sharing</h2>
                <p className="bd-sub">Lists and letters stay where they are. Only who can see them changes.</p>
                <ul className="bd-rows">{removals.map((r) => <li key={r.key}>{r}</li>)}</ul>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// One way out, at the bottom of the page. With `confirm` it asks once more before doing it.
function Removal({ text, label, confirm, asking, busy, onAsk, onCancel, onConfirm }) {
  return (
    <div className="bd-row bd-rm">
      <p className="bd-row-t">{text}</p>
      <div className="bd-btns">
        {asking ? (
          <>
            <button type="button" className="btn" onClick={onCancel}>Cancel</button>
            <button type="button" className="btn td-del on" disabled={busy} onClick={onConfirm}>{confirm}</button>
          </>
        ) : (
          <button type="button" className="btn bd-danger" disabled={busy} onClick={confirm ? onAsk : onConfirm}>{label}</button>
        )}
      </div>
    </div>
  );
}
