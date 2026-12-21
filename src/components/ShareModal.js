'use client';
import { useEffect, useMemo, useState } from 'react';
import { friendlyError, inviteEmailsEnabled } from '@/lib/firebase';
import { changeAccess, clearLeft, emailOf, myPartnerEmail, queueInviteEmails, removeAccess, setPartnerOnList, shareList } from '@/lib/data';
import { appUrl } from '@/lib/appUrl';
import { EMAIL_RE, PERMISSIONS } from '@/lib/permissions';
import { Avatar, displayName } from '@/lib/people';
import Select, { inDropdown } from './Select';
import { useToast } from './Toast';
import SheetGrab from './SheetGrab';

// Opens the sharer's own email app with the invitation filled in
const mailtoFor = (to, title, link, what = 'the to-do list') =>
  `mailto:${to.join(',')}?subject=${encodeURIComponent(`I shared “${title}” with you`)}&body=${encodeURIComponent(
    `I shared ${what} “${title}” with you.\n\nOpen it here: ${link}\n\nSign in or create an account with this email address to see it.`,
  )}`;

export default function ShareModal({ list, members, contacts, user, onClose }) {
  const toast = useToast();
  const myEmail = emailOf(user);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(new Set());
  const [emails, setEmails] = useState([]);
  const [emailInput, setEmailInput] = useState('');
  const [emailErr, setEmailErr] = useState('');
  const [perm, setPerm] = useState('read');
  const [busy, setBusy] = useState(false);
  const [justShared, setJustShared] = useState([]);

  const memberEmails = useMemo(() => new Set(members.map((m) => m.email)), [members]);
  const left = useMemo(() => [...(list.leftEmails || [])].sort(), [list.leftEmails]);
  const nameByEmail = useMemo(() => Object.fromEntries(contacts.map((c) => [c.email, c])), [contacts]);
  const listLink = appUrl(`/?list=${list.id}`);
  // A love letter goes to one person: once someone has it, nobody else can be added
  const single = list.kind === 'letter';
  const full = single && members.length > 0;

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !inDropdown(e.target) && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // People who already have access are listed once, under "People with access", not again among the contacts
  const free = contacts.filter((c) => !memberEmails.has(c.email));
  const shown = free.filter((c) => `${c.displayName || ''} ${c.email}`.toLowerCase().includes(search.toLowerCase()));

  function togglePick(email) {
    if (single) {
      setEmails([]);
      return setPicked((s) => (s.has(email) ? new Set() : new Set([email])));
    }
    setPicked((s) => {
      const n = new Set(s);
      n.has(email) ? n.delete(email) : n.add(email);
      return n;
    });
  }

  // Returns the email that was added, or null (and shows why) if it wasn't
  function addEmail() {
    const v = emailInput.trim().toLowerCase();
    const fail = (msg) => { setEmailErr(msg); return null; };
    if (!v) return fail('Type an email address first.');
    if (!EMAIL_RE.test(v)) return fail(`“${v}” isn't a valid email address.`);
    if (v === myEmail) return fail("That's your own email.");
    if (memberEmails.has(v)) return fail('This person already has access. Change their access below.');
    if (emails.includes(v) || picked.has(v)) return fail('Already added.');
    if (single && (full || picked.size + emails.length >= 1)) return fail('A love letter can only go to one person.');
    if (members.length + picked.size + emails.length >= 100) return fail('A list can be shared with up to 100 people.');
    if (contacts.some((c) => c.email === v)) togglePick(v);
    else setEmails((es) => [...es, v]);
    setEmailInput('');
    setEmailErr('');
    return v;
  }

  const recipients = [...picked, ...emails];
  const pending = emailInput.trim() !== '';

  async function share() {
    // An email still sitting in the box (no + or Enter yet) counts too
    let to = recipients;
    if (pending) {
      const v = addEmail();
      if (!v) return;
      to = [...recipients, v];
    }
    if (!to.length) return;
    setBusy(true);
    try {
      await shareList(list, to, perm, user);
      let note = '';
      if (inviteEmailsEnabled) {
        await queueInviteEmails(list, to, user, listLink)
          .then(() => { note = ` · invitation email${to.length === 1 ? '' : 's'} sent`; })
          .catch(() => { note = ' · invitation emails failed, send them the link instead'; });
      }
      toast(single
        ? `Letter sent to ${to[0]} · ${PERMISSIONS[perm].label}${note}`
        : `Shared with ${to.length} ${to.length === 1 ? 'person' : 'people'} · ${PERMISSIONS[perm].label}${note}`);
      if (!inviteEmailsEnabled) setJustShared(to);
      setPicked(new Set());
      setEmails([]);
    } catch (err) {
      toast(friendlyError(err), 'err');
    }
    setBusy(false);
  }

  async function onAccessChange(m, value) {
    try {
      if (value === '__remove') {
        await removeAccess(list, user, m.email);
        toast(`${m.email} no longer has access`);
      } else {
        await changeAccess(list, user, m.email, value);
        toast(`${m.email} now has ${PERMISSIONS[value].label.toLowerCase()} access`);
      }
    } catch (err) {
      toast(friendlyError(err), 'err');
    }
  }

  // Uses the access level picked under "What can they do?"
  async function addAgain(email) {
    setBusy(true);
    try {
      await shareList(list, [email], perm, user);
      toast(`${email} has ${PERMISSIONS[perm].label.toLowerCase()} access again`);
      if (!inviteEmailsEnabled) setJustShared([email]);
    } catch (err) {
      toast(friendlyError(err), 'err');
    }
    setBusy(false);
  }

  // My partner sees every list of mine without being shared with. On this one list I can take them off (along
  // with any access I'd also given them here), and give it back later. They keep all my other lists.
  const partnerEmail = list.ownerId === user.uid ? myPartnerEmail() : null;
  const partnerP = partnerEmail ? nameByEmail[partnerEmail] || { email: partnerEmail } : null;
  const [partnerSure, setPartnerSure] = useState(false);
  async function partnerOnList(on) {
    setBusy(true);
    try {
      await setPartnerOnList(list, user, partnerEmail, on);
      const nm = displayName(partnerP);
      toast(on ? `${nm} is back on “${list.title}”` : { title: `${nm} is off “${list.title}”`, description: 'They still see your other lists.' });
      setPartnerSure(false);
    } catch (err) {
      toast(friendlyError(err), 'err');
    }
    setBusy(false);
  }

  async function onClearLeft(email) {
    try {
      await clearLeft(list.id, email);
    } catch (err) {
      toast(friendlyError(err), 'err');
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(listLink);
      toast('Link copied');
    } catch {
      toast(listLink);
    }
  }

  return (
    <div className="scrim share-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <SheetGrab onClose={onClose} media="(max-width: 640px)" label="share sheet" />
        <div className="m-h">
          <h2 id="share-title">Share “{list.title}”</h2>
          <button className="ic" type="button" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="m-b">
          {full && (
            <div className="hint">
              A love letter goes to one person. Remove {members[0].email} below to send it to someone else.
            </div>
          )}
          {!full && (<>
          {/* everyone in my contacts already has it: nothing to pick here, so no section */}
          {(free.length > 0 || contacts.length === 0) && (
          <div>
            <span className="sec-l">{single ? 'Who is it for?' : 'From your contacts'}</span>
            {free.length > 5 && (
              <input id="contact-search" className="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search contacts" />
            )}
            <div className="contacts">
              {shown.length === 0 && (
                <div className="empty">
                  {contacts.length ? 'No contacts match.' : 'People you share lists with become your contacts. Add an email below to start.'}
                </div>
              )}
              {shown.map((c) => (
                <label key={c.email} className={picked.has(c.email) ? 'contact on' : 'contact'}>
                  <input type="checkbox" checked={picked.has(c.email)} onChange={() => togglePick(c.email)} />
                  <Avatar person={c} size={26} />
                  <span className="c-txt">
                    <span>{displayName(c) === c.email ? c.email.split('@')[0] : displayName(c)}</span>
                    <span className="em">{left.includes(c.email) ? `${c.email} · left this list` : c.email}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          )}

          <div>
            <label className="sec-l" htmlFor="email-input">{single ? 'Or their email address' : 'Or add email addresses'}</label>
            <div className="email-row">
              <input
                id="email-input"
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addEmail(); } }}
                placeholder="name@example.com"
                autoComplete="off"
              />
              <button className="plus" type="button" onClick={addEmail} aria-label="Add email">+</button>
            </div>
            {emailErr && <div className="err">{emailErr}</div>}
            {emails.length > 0 && (
              <div className="chips">
                {emails.map((e) => (
                  <span className="chip" key={e}>
                    <span>{e}</span>
                    <button type="button" onClick={() => setEmails((es) => es.filter((x) => x !== e))} aria-label={`Remove ${e}`}>✕</button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <span className="sec-l">What can they do?</span>
            <div className="perms">
              {Object.entries(PERMISSIONS).map(([k, p]) => (
                <label key={k} className={perm === k ? 'perm on' : 'perm'}>
                  <input type="radio" name="perm" value={k} checked={perm === k} onChange={() => setPerm(k)} />
                  <span>
                    <b>{p.label}</b>
                    <small>{p.desc}</small>
                  </span>
                </label>
              ))}
            </div>
          </div>
          </>)}

          {members.length > 0 && (
            <div>
              <span className="sec-l">{single ? 'Who it’s for' : 'People with access'}</span>
              <div className="access">
                {members.map((m) => {
                  const p = nameByEmail[m.email] || { email: m.email };
                  // no name yet: the start of their email stands in for one, with the whole email under it
                  const nm = displayName(p) === m.email ? m.email.split('@')[0] : displayName(p);
                  return (
                    <div className="arow" key={m.email}>
                      <Avatar person={p} size={28} />
                      <span className="nm" title={m.email}>
                        {nm}
                        <span className="em">{m.email}</span>
                      </span>
                      <Select id={`access-${m.email}`} className="access-sel" value={m.permission} onChange={(v) => onAccessChange(m, v)}
                        label={`Access for ${m.email}`} placement="bottom end"
                        options={[
                          ...Object.entries(PERMISSIONS).map(([k, x]) => ({ value: k, label: x.label })),
                          { value: '__remove', label: 'Remove access', danger: true, divider: true },
                        ]} />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {partnerP && (
            <div>
              <span className="sec-l">Your partner</span>
              <div className="access">
                <div className={list.partnerOff ? 'arow gone' : 'arow'}>
                  <Avatar person={partnerP} size={28} />
                  <span className="nm" title={partnerEmail}>
                    {displayName(partnerP)}
                    <span className="em">{list.partnerOff ? 'Taken off this list · sees your other lists' : 'Sees this list as your partner · edit & comment'}</span>
                  </span>
                  {list.partnerOff ? (
                    <button className="btn" type="button" disabled={busy} onClick={() => partnerOnList(true)}>Add back</button>
                  ) : partnerSure ? (
                    <>
                      <button className="btn td-del on" type="button" disabled={busy} onClick={() => partnerOnList(false)}>Remove</button>
                      <button className="btn" type="button" disabled={busy} onClick={() => setPartnerSure(false)}>Cancel</button>
                    </>
                  ) : (
                    <button className="btn" type="button" disabled={busy} onClick={() => setPartnerSure(true)}
                      title={`Take ${displayName(partnerP)} off this list only`}>Remove<span className="share-long"> from this list</span></button>
                  )}
                </div>
              </div>
            </div>
          )}

          {left.length > 0 && (
            <div>
              <span className="sec-l">Left the list</span>
              <div className="access">
                {left.map((email) => {
                  const p = nameByEmail[email] || { email };
                  return (
                    <div className="arow gone" key={email}>
                      <Avatar person={p} size={28} />
                      <span className="nm" title={email}>
                        {displayName(p)}
                        <span className="em">Left on their own · no access</span>
                      </span>
                      <button className="btn" type="button" disabled={busy || full} onClick={() => addAgain(email)}
                        title={`Share again with ${PERMISSIONS[perm].label.toLowerCase()} access`}>
                        Add again
                      </button>
                      <button className="ic" type="button" onClick={() => onClearLeft(email)} aria-label={`Clear ${email} from this section`}>✕</button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="linkrow">
            <span className="sec-l share-link-h">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>
              Link to this list
            </span>
            <span className="muted small">
              People you share with get a notification in the app. You can also send them this link. It only opens for
              people you&apos;ve shared with, after they sign in with that email.
            </span>
            {justShared.length > 0 && (
              <a className="btn" href={mailtoFor(justShared, list.title, listLink, single ? 'a love letter' : undefined)}>
                ✉ Email {justShared.length === 1 ? justShared[0] : `${justShared.length} people`} the link
              </a>
            )}
            <div className="email-row">
              <input id="list-link" readOnly value={listLink} onFocus={(e) => e.target.select()} />
              <button className="btn" type="button" onClick={copyLink}>Copy</button>
            </div>
          </div>
        </div>

        <div className="m-f">
          <span className={recipients.length ? 'sum' : 'sum none'}>
            {recipients.length
              ? `${recipients.length} ${recipients.length === 1 ? 'person' : 'people'} will get ${PERMISSIONS[perm].label.toLowerCase()} access`
              : full ? '' : 'No one selected yet'}
          </span>
          <div className="row">
            <button className="btn" type="button" onClick={onClose}>Done</button>
            {!full && (
              <button className="btn primary" type="button" disabled={(!recipients.length && !pending) || busy} onClick={share}>
                {busy ? (single ? 'Sending…' : 'Sharing…') : single ? 'Send letter' : 'Share'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
