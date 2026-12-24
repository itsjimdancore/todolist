'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_REMINDER_IDS, addComment, dismissActivity, dismissInvite, dismissLog, markActivitySeen, markInviteSeen, markLogSeen, saveReminderState,
  watchNotifyPrefs, watchReminderState,
} from '@/lib/data';
import { addDays, dueLabel, fromKey, time12, timeRange, todayKey } from '@/lib/dates';
import { friendlyError } from '@/lib/firebase';
import { canComment, roleLabel } from '@/lib/permissions';
import { ACT, NOTE_ACT, didText, firstName, isComment, isFeedback, isTalk, notifyCopy, noteDid, who } from '@/lib/activityText';
import { AWAY_EVERY_MS, AWAY_MS, awayForExact, backShownRecently, lastActiveAt } from '@/lib/useAwayNotices';
import { Avatar, colorFor, displayName, shownName, toDate } from '@/lib/people';
import { stepViews } from '@/lib/steps';
import { useToast } from './Toast';
import { PushPrompt } from './DevicePush';
import NotifySettings from './NotifySettings';
import { UpdateCard, useUpdate } from './UpdateBanner';
import SheetGrab from './SheetGrab';

const PANEL_MAX = 8;
// which task (or which of its steps) at which date a reminder is about
const dueKey = (listId, t) => `${listId}/${t.id}${t.step != null ? `/${t.stepKey}` : ''}:${t.due}`;
// "Stop reminding" for one task at one date (saved with the read / cleared reminders)
const stopKey = (listId, t) => `stop:${dueKey(listId, t)}`;

// ---------------------------------------------------------------------------
// Everything that's a notification, newest first:
//  • share    — someone shared a list with me (stored in Firestore, read state syncs across devices)
//  • mine     — what I did myself ("You created …", "You added a song …"), from my own log; counts as new too
//  • partner-add — someone added me as their partner (lib/partner.js): read state kept like reminders'
//  • partner  — what my partner did (their own log), in its own tab: never new, never in the bell, so a change
//               they made to my list isn't shown twice
//  • activity — someone else did something on a list or letter I'm on: a comment, a task added / done /
//               changed / deleted, a rename, someone joining or leaving… (also stored in Firestore; see ACT)
//  • due      — one of my open tasks, or a step with its own date, is due today
//  • overdue  — an open task or step is past its date: comes back new every day until "Stop reminding"
//  • partner-away — my partner hasn't opened the app for 48 hours: one at 48 hours, then one every 6 hours while
//               they stay away (the latest 8 are kept), with Message to open the chat
//  • note     — the other person did something in our notebooks (a page written, added to, torn out, …)
// Reminders (and the last two) are worked out here; their read / cleared state is saved to my account, so every
// device agrees.
// ---------------------------------------------------------------------------
export function useNotifications({ invites, activity = [], log = [], me = null, user = null, lists, tasksByList, uid, openListId = null,
  partnerLog = [], partner = null, partnerAdded = null, partnerAway = null, partnerBacks = [], noteLog = [], onMessage = null }) {
  const toast = useToast();
  const [prefs, setPrefs] = useState(null);
  useEffect(() => watchNotifyPrefs(uid, setPrefs), [uid]);
  // notebook activity from before this device first looked counts as read, so it doesn't arrive as a pile of new ones
  const [noteSince] = useState(() => {
    try {
      const k = `notes-since:${uid}`;
      const v = Number(localStorage.getItem(k));
      if (v) return v;
      localStorage.setItem(k, String(Date.now()));
    } catch { /* not kept */ }
    return Date.now();
  });
  const startedAt = useRef(Date.now()); // only notebook activity from now on pops a toast
  const [local, setLocal] = useState({ read: [], gone: [] });
  useEffect(() => watchReminderState(uid, (saved) => {
    if (saved) return setLocal({ read: saved.read || [], gone: saved.gone || [] });
    // nothing on the account yet: bring over what this browser kept before reminders synced, once
    const oldKey = `notifications:${uid}`;
    let old = null;
    try { old = JSON.parse(localStorage.getItem(oldKey)); } catch {}
    if (old && (old.read?.length || old.gone?.length)) {
      const next = { read: (old.read || []).slice(-MAX_REMINDER_IDS), gone: (old.gone || []).slice(-MAX_REMINDER_IDS) };
      setLocal(next);
      saveReminderState(uid, next).then(() => { try { localStorage.removeItem(oldKey); } catch {} }).catch(() => {});
    } else {
      setLocal({ read: [], gone: [] });
    }
  }), [uid]);
  // shows straight away; the account copy (and every other device) follows a moment later
  const saveLocal = (fn) => {
    const next = fn(local);
    const capped = { read: next.read.slice(-MAX_REMINDER_IDS), gone: next.gone.slice(-MAX_REMINDER_IDS) };
    setLocal(capped);
    saveReminderState(uid, capped).catch(fail);
  };

  const today = todayKey();
  const items = useMemo(() => {
    const read = new Set(local.read);
    const gone = new Set(local.gone);
    const byId = new Map((lists || []).map((l) => [l.id, l]));
    const out = [];

    for (const inv of invites) {
      const list = byId.get(inv.listId);
      if (!list) continue; // deleted, or my access was removed
      out.push({
        id: `share:${inv.id}`, kind: 'share', inviteId: inv.id, read: !!inv.seen, at: toDate(inv.createdAt),
        listId: list.id, listTitle: list.title, role: list.role, letter: list.kind === 'letter',
        from: { email: inv.fromEmail, displayName: shownName(inv.fromName, inv.fromEmail) },
      });
    }

    // "hasn't been on the app": saved by the server's hourly check (api/away-check), one for each 6 hours
    const awaySaved = new Set();
    for (const a of activity) {
      if (a.kind !== 'partner-away') continue;
      awaySaved.add(`${(a.fromEmail || '').toLowerCase()}|${a.text}|${a.detail}`);
      if (prefs?.partnerAway === false) continue;
      const last = Number(a.text) || 0;
      const span = Number(a.detail) || AWAY_MS;
      out.push({
        id: `act:${a.id}`, kind: 'partner-away', activityId: a.id, read: !!a.seen, at: last ? new Date(last + span) : toDate(a.createdAt),
        away: span, listId: '', listTitle: '', from: { email: a.fromEmail, displayName: shownName(a.fromName, a.fromEmail) },
      });
    }

    for (const a of activity) {
      const act = ACT[a.kind];
      const list = byId.get(a.listId);
      // gone (deleted, or I'm no longer on it): only the notifications that say so still show
      // (not about a list: "back on the app", which also has its own setting)
      if (!act || (!list && !act.gone && !act.noList)) continue;
      if (a.kind === 'partner-back' && prefs?.partnerBack === false) continue;
      out.push({
        id: `act:${a.id}`, kind: a.kind, activityId: a.id, read: !!a.seen, at: toDate(a.createdAt),
        listId: a.listId, listTitle: list?.title || a.listTitle, role: list?.role, gone: !list && !act.noList,
        letter: list ? list.kind === 'letter' : !!a.letter, text: a.text || '', detail: a.detail || '',
        from: { email: a.fromEmail, displayName: shownName(a.fromName, a.fromEmail) },
      });
    }

    // my own activity: always shown (even when the list has gone since), music too
    for (const a of log) {
      const act = ACT[a.kind];
      if (!act) continue;
      const list = a.listId ? byId.get(a.listId) : null;
      out.push({
        id: `log:${a.id}`, kind: a.kind, logId: a.id, self: true, read: !!a.seen, at: toDate(a.createdAt),
        music: act.group === 'music', listId: a.listId || null, listTitle: list?.title || a.listTitle || '', role: list?.role,
        gone: !act.noList && !list, letter: list ? list.kind === 'letter' : !!a.letter,
        text: a.text || '', detail: a.detail || '', target: a.target || '',
        from: me || { email: '' },
      });
    }

    // someone added me as their partner: everything of theirs is mine to see now
    if (partnerAdded) {
      const id = `partner-add:${partnerAdded.uid}:${partnerAdded.at.getTime()}`;
      if (!gone.has(id)) {
        out.push({ id, kind: 'partner-add', read: read.has(id), at: partnerAdded.at, partnerPage: true, both: partnerAdded.both,
          from: { email: partnerAdded.email, displayName: partnerAdded.displayName } });
      }
    }

    // my partner hasn't been on the app, as this device saw it: at 48 hours, then every 6 hours (the latest 8 of each
    // time away), kept after they come back. Not when the server already saved the same one.
    if (partnerAway && prefs?.partnerAway !== false) {
      const { from } = partnerAway;
      const email = (partnerAway.email || '').toLowerCase();
      for (const { last, slot } of partnerAway.aways) {
        for (let k = Math.max(0, slot - 7); k <= slot; k += 1) {
          const id = `away:${partnerAway.email}:${last}:${k}`;
          const span = AWAY_MS + k * AWAY_EVERY_MS;
          if (gone.has(id) || awaySaved.has(`${email}|${last}|${span}`)) continue;
          out.push({ id, kind: 'partner-away', read: read.has(id), at: new Date(last + span), away: span, from });
        }
      }
    }

    // my partner came back, as this device saw it: only when the server's notice for it isn't here
    if (prefs?.partnerBack !== false) {
      const served = activity.filter((a) => a.kind === 'partner-back').map((a) => ({ email: (a.fromEmail || '').toLowerCase(), at: toDate(a.createdAt).getTime() }));
      for (const b of partnerBacks) {
        const email = (b.from.email || '').toLowerCase();
        const id = `back:${email}:${b.at}`;
        if (gone.has(id) || served.some((s) => s.email === email && Math.abs(s.at - b.at) < 15 * 60 * 1000)) continue;
        out.push({ id, kind: 'partner-back', read: read.has(id), at: new Date(b.at), listId: '', listTitle: '', gone: false,
          text: '', detail: String(b.gap), from: b.from });
      }
    }

    // what the other person did in our notebooks (my own goes in the notebooks' Recent activity, not here)
    if (prefs?.notebooks !== false) {
      const myEmail = (user?.email || '').toLowerCase();
      for (const l of noteLog || []) {
        if (!NOTE_ACT[l.kind] || !l.who || l.who === myEmail) continue;
        const id = `note:${l.id}`;
        if (gone.has(id)) continue;
        const at = l.at ? toDate(l.at) : new Date();
        out.push({
          id, kind: 'note', noteKind: l.kind, read: read.has(id) || at.getTime() <= noteSince, at,
          book: l.book || '', page: l.page || '', from: { email: l.who, displayName: shownName(l.whoName, l.who) },
        });
      }
    }

    for (const list of lists || []) {
      if (list.archived) continue;
      for (const t of (tasksByList[list.id] || []).flatMap((x) => [x, ...stepViews(x)])) {
        if (t.done || t.archived || !t.due || t.due > today) continue;
        if (t.due === today) {
          // due today: one reminder, arriving at the start of the day (or at its start time)
          const id = `due:${dueKey(list.id, t)}`;
          if (gone.has(id)) continue;
          const at = fromKey(t.due);
          if (t.start) at.setHours(...t.start.split(':').map(Number));
          out.push({ id, kind: 'due', read: read.has(id), at, listId: list.id, listTitle: list.title, role: list.role, task: t });
          continue;
        }
        // overdue: a fresh, unread reminder every day it stays overdue (removing or reading today's only lasts
        // for today), until I say "Stop reminding" for this task and date. A new date starts reminders again.
        const stop = stopKey(list.id, t);
        if (gone.has(stop)) continue;
        const id = `overdue:${dueKey(list.id, t)}@${today}`;
        if (gone.has(id)) continue;
        out.push({
          id, kind: 'overdue', stopId: stop, read: read.has(id), at: fromKey(today),
          listId: list.id, listTitle: list.title, role: list.role, task: t,
        });
      }
    }
    return out.sort((a, b) => b.at - a.at);
  }, [invites, activity, log, me, lists, tasksByList, local, today, partnerAdded, partnerAway, partnerBacks, noteLog, prefs, user, noteSince]);

  // my partner's activity, read-only (it's theirs to mark or remove)
  const partnerItems = useMemo(() => {
    if (!partner) return [];
    const byId = new Map((lists || []).map((l) => [l.id, l]));
    const out = [];
    for (const a of partnerLog) {
      const act = ACT[a.kind];
      if (!act) continue;
      const list = a.listId ? byId.get(a.listId) : null;
      out.push({
        id: `partner:${a.id}`, kind: a.kind, partner: true, read: true, at: toDate(a.createdAt),
        music: act.group === 'music', listId: a.listId || null, listTitle: list?.title || a.listTitle || '', role: list?.role,
        gone: !act.noList && !list, letter: list ? list.kind === 'letter' : !!a.letter,
        text: a.text || '', detail: a.detail || '', target: a.target || '',
        from: partner,
      });
    }
    return out.sort((a, b) => b.at - a.at);
  }, [partnerLog, partner, lists]);

  // A share or a comment that arrives while the app is open also pops a toast
  // (not for comments on the list I'm looking at: I can see those already)
  const known = useRef(null);
  useEffect(() => {
    if (!lists) return; // wait for the lists, or every notification would look new on load
    // (not my own: I just did it, and already got a "Comment sent" / "Task deleted" message)
    // (notebook activity: only what happens while the app is open, not what loads with it.
    //  "Partner away" has its own toast, from useAwayNotices.)
    //  "Partner is back" pops up the moment their card says so (useAwayNotices); this one only if that didn't.)
    const live = items.filter((n) => !n.self && (n.kind === 'share' || ACT[n.kind] || (n.kind === 'note' && n.at.getTime() >= startedAt.current - 60000)));
    if (known.current) {
      const fresh = live.filter((n) => !n.read && !known.current.has(n.id) && !(n.kind !== 'share' && !isFeedback(n) && n.listId && n.listId === openListId)
        && !(n.kind === 'partner-back' && backShownRecently(n.from?.email)));
      if (fresh.length === 1) {
        const c = copyOf(fresh[0]);
        const back = fresh[0].kind === 'partner-back';
        if (c) toast({ ...c, kind: 'info', ...(back ? { duration: 10000 } : {}), ...(back && onMessage ? { action: { label: 'Message', onClick: onMessage } } : {}) });
      } else if (fresh.length > 1) {
        toast({ title: `${fresh.length} new notifications`, description: 'Open the bell to see them.', kind: 'info' });
      }
    }
    known.current = new Set(live.map((n) => n.id));
  }, [items, lists, toast, openListId]);

  const fail = (err) => toast(`Couldn't update the notification: ${friendlyError(err)}`, 'err');
  const setRead = (n, on) => {
    if (n.read === on) return;
    if (n.kind === 'share') markInviteSeen(n.inviteId, on).catch(fail);
    else if (n.activityId) markActivitySeen(n.activityId, on).catch(fail);
    else if (n.logId) markLogSeen(uid, n.logId, on).catch(fail);
    else saveLocal((p) => ({ ...p, read: on ? [...new Set([...p.read, n.id])] : p.read.filter((x) => x !== n.id) }));
  };
  const dismiss = (n) => {
    if (n.kind === 'share') dismissInvite(n.inviteId).catch(fail);
    else if (n.activityId) dismissActivity(n.activityId).catch(fail);
    else if (n.logId) dismissLog(uid, n.logId).catch(fail);
    else saveLocal((p) => ({ read: p.read.filter((x) => x !== n.id), gone: [...new Set([...p.gone, n.id])] }));
  };
  // a comment notification: can I answer it from here? (someone else's comment, on a list I can still comment on)
  const canReply = (n) => !!user && !n.self && !n.partner && !n.gone && (n.kind === 'comment' || n.kind === 'comment-edit')
    && canComment((lists || []).find((l) => l.id === n.listId)?.role);
  // ...and answer it: posts a comment on that list (everyone on it is told, as usual) and marks this one read
  const reply = async (n, text) => {
    const list = (lists || []).find((l) => l.id === n.listId);
    if (!list || !canComment(list.role)) throw new Error("You can't comment on this list any more.");
    await addComment(list, user, text);
    setRead(n, true);
    toast(`Reply sent to “${list.title}”`);
  };

  // overdue: stop the daily reminder for this task (until its date changes), with Undo
  const stopReminding = (n) => {
    if (!n.stopId) return;
    saveLocal((p) => ({ read: p.read.filter((x) => x !== n.id), gone: [...new Set([...p.gone, n.stopId])] }));
    toast({
      title: 'Reminders stopped',
      description: `“${n.task.text}” won't be reminded again. Changing its date starts them again.`,
      action: { label: 'Undo', onClick: () => saveLocal((p) => ({ ...p, gone: p.gone.filter((x) => x !== n.stopId) })) },
    });
  };

  // opening the app with overdue tasks: say so once a day on this device, as well as in the bell
  const lateOnes = items.filter((n) => n.kind === 'overdue' && !n.read);
  const overdueNow = lateOnes.length;
  const lateSteps = lateOnes.filter((n) => n.task.step != null).length;
  useEffect(() => {
    if (!lists || !overdueNow) return;
    const key = `overdue-nudge:${uid}`;
    try {
      if (localStorage.getItem(key) === today) return;
      localStorage.setItem(key, today);
    } catch {}
    toast({
      title: `${overdueNow} ${lateSteps === overdueNow ? 'step' : lateSteps ? 'tasks and step' : 'task'}${overdueNow > 1 ? 's' : ''} not met`,
      description: lateSteps ? 'They are in the bell and on the Calendar. Tick one off once it is met.'
        : 'They are in Not met on My List, and in the bell. Tick one off once it is met.',
      kind: 'info',
    });
  }, [lists, overdueNow, lateSteps, uid, today, toast]);

  const markAllRead = () => {
    const unread = items.filter((n) => !n.read);
    const writes = [
      ...unread.filter((n) => n.kind === 'share').map((n) => markInviteSeen(n.inviteId, true)),
      ...unread.filter((n) => n.activityId).map((n) => markActivitySeen(n.activityId, true)),
      ...unread.filter((n) => n.logId).map((n) => markLogSeen(uid, n.logId, true)),
    ];
    // the ones kept with the reminders' read state (reminders, partner away, notebooks, partner added)
    const ids = unread.filter((n) => n.kind !== 'share' && !n.activityId && !n.logId).map((n) => n.id);
    if (ids.length) {
      const next = { ...local, read: [...new Set([...local.read, ...ids])].slice(-MAX_REMINDER_IDS) };
      setLocal(next);
      writes.push(saveReminderState(uid, next));
    }
    // one message however many didn't go through
    Promise.allSettled(writes).then((r) => {
      const failed = r.filter((x) => x.status === 'rejected');
      if (failed.length) toast(`Couldn't mark ${failed.length} notification${failed.length > 1 ? 's' : ''} as read: ${friendlyError(failed[0].reason)}`, 'err');
    });
  };

  return { items, unread: items.filter((n) => !n.read).length, setRead, dismiss, stopReminding, canReply, reply, markAllRead, partnerItems, partner };
}

// ---------------------------------------------------------------------------
// How one notification reads
// ---------------------------------------------------------------------------
const KIND = {
  share: { label: 'Shared with you', cta: 'Open list' },
  'partner-add': { label: 'Partner', cta: 'Open Partner' },
  'partner-away': { label: 'Partner away', cta: 'Message' },
  note: { label: 'Notebooks', cta: 'Open notebooks' },
  due: { label: 'Due today', cta: 'Open task' },
  overdue: { label: 'Not met', cta: 'Open task' },
};

const isUpdate = (n) => (!!ACT[n.kind] && !isTalk(n)) || n.kind === 'note';
// feedback and comments show their words (a rating's text is the task, already in the headline)
const quoted = (n) => isTalk(n) && n.kind !== 'rating';
const REMINDER = new Set(['due', 'overdue', 'partner-away']);
const labelOf = (n) => (n.kind === 'note' ? NOTE_ACT[n.noteKind]?.label || KIND.note.label : (ACT[n.kind] || KIND[n.kind]).label);
const noteText = (n) => noteDid({ kind: n.noteKind, book: n.book, page: n.page });
// the toast for a notification that arrives while the app is open
function copyOf(n) {
  if (n.kind === 'note') return { title: 'Notebooks', description: `${firstName(n.from)} ${noteText(n)}` };
  const c = notifyCopy(n);
  return c && { title: c.title, description: c.body };
}
// where a notification takes me: its list, or a page of its own
function openFor(n, onOpen) {
  if (n.partnerPage) onOpen(null, { partner: true });
  else if (n.kind === 'partner-away' || n.kind === 'partner-back') onOpen(null, { chat: true });
  else if (n.kind === 'note') onOpen(null, { notebooks: true });
  else if (n.music) onOpen(null);
  else if (!n.gone) onOpen(n.listId, { comments: isComment(n) });
}
const ctaOf = (n) =>
  n.kind === 'partner-back' ? 'Message' : n.music ? 'Open music' : n.gone ? null : isComment(n) ? 'Open comments' : ACT[n.kind] || n.kind === 'share' ? (n.letter ? 'Open letter' : 'Open list') : KIND[n.kind].cta;

const stepOf = (t) => (t.of ? `, a step of “${t.of}”,` : '');
export function Headline({ n }) {
  if (n.kind === 'partner-away') {
    return <><b>{n.from.displayName || n.from.email}</b> hasn&apos;t been on the app for {awayForExact(n.away)}. Last active {lastActiveAt(new Date(n.at.getTime() - n.away))}.</>;
  }
  if (n.kind === 'note') return <><b>{n.from.displayName || n.from.email}</b> {noteText(n)}</>;
  if (n.kind === 'partner-add') {
    return <><b>{n.from.displayName || n.from.email}</b> added you as their partner. You can see and change all their lists, letters and music{n.both ? '' : '. Add them back to share yours'}</>;
  }
  if (n.kind === 'share') {
    if (n.letter) return <><b>{n.from.displayName || n.from.email}</b> sent you a love letter, <b>“{n.listTitle}”</b></>;
    return <><b>{n.from.displayName || n.from.email}</b> shared <b>“{n.listTitle}”</b> with you</>;
  }
  if (ACT[n.kind]) {
    if (ACT[n.kind].noList) return <><b>{who(n)}</b> {didText(n)}</>;
    return <><b>{who(n)}</b> {didText(n)} {n.letter && n.kind !== 'list-create' ? 'the love letter ' : ''}<b>“{n.listTitle}”</b></>;
  }
  if (n.kind === 'due') {
    return <><b>“{n.task.text}”</b>{stepOf(n.task)} is due today{n.task.start ? ` at ${time12(n.task.start)}` : ''}</>;
  }
  const days = Math.round((fromKey(todayKey()) - fromKey(n.task.due)) / 86_400_000);
  return <><b>“{n.task.text}”</b>{stepOf(n.task)} wasn&apos;t met: it was due {days} day{days > 1 ? 's' : ''} ago</>;
}

export function KindIcon({ n, size = 36 }) {
  if (n.kind === 'share' || n.kind === 'partner-add' || n.kind === 'partner-away' || n.kind === 'note' || ACT[n.kind]) {
    const k = n.kind === 'share' ? 'share' : n.kind === 'note' ? 'note' : n.kind === 'partner-away' ? 'away' : n.kind === 'partner-back' ? 'back' : isComment(n) ? 'comment' : isFeedback(n) ? 'feedback' : n.music ? 'music' : 'update';
    return (
      <span className={`nt-ic k-${k}`} style={{ width: size, height: size }}>
        <Avatar person={n.from} size={size} />
        <span className="nt-ic-mini" aria-hidden="true">
          {n.kind === 'partner-back' ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="6" /></svg>
          ) : n.kind === 'partner-away' ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          ) : n.kind === 'note' ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg>
          ) : n.kind === 'share' || n.kind === 'partner-add' ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" /></svg>
          ) : isFeedback(n) ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" /></svg>
          ) : isComment(n) ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z" /></svg>
          ) : n.music ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
          ) : n.kind === 'task-done' ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
          )}
        </span>
      </span>
    );
  }
  return (
    <span className={`nt-ic k-${n.kind}`} style={{ width: size, height: size }} aria-hidden="true">
      {n.kind === 'due' ? (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3" /></svg>
      ) : (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01" /></svg>
      )}
    </span>
  );
}

export const ago = (d) => {
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 0) return 'later today';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
const fullTime = (d) => d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Today / Yesterday / This week / Earlier (exact: Today / Yesterday / Fri 12 Dec / Tue 3 Dec 2025)
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function groupByDay(items, exact = false) {
  const t = todayKey();
  const label = (d) => {
    const k = dayKey(d);
    if (k >= t) return 'Today';
    if (k === addDays(t, -1)) return 'Yesterday';
    if (exact) {
      return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
    }
    if (k > addDays(t, -7)) return 'This week';
    return 'Earlier';
  };
  const groups = [];
  for (const n of items) {
    const g = label(n.at);
    if (groups.at(-1)?.label !== g) groups.push({ label: g, items: [] });
    groups.at(-1).items.push(n);
  }
  return groups;
}

// Replying to a comment from its notification, the way a chat app's notification does it:
//  • under the notification, two quiet actions: "Reply" and "Mark as read"
//  • Reply quotes the comment (who wrote it, and what), with a rounded box under it and a round send button
//  • Enter sends (Shift+Enter is a new line); Esc, or clicking away with nothing typed, puts it back
//  • once sent, "You: …" shows under the quote with a tick, like a sent message
// Clicks and keys stay inside: the row itself opens the list.
function QuickReply({ n, api, compact }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(null); // what I replied, shown under the quote
  if (!api.canReply(n)) return null;
  const name = n.from.displayName || n.from.email;
  const stop = (e) => e.stopPropagation();
  const grow = (el) => { if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 110)}px`; } };
  const close = () => { setOpen(false); setText(''); setErr(''); };

  async function send(e) {
    e?.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true); setErr('');
    try {
      await api.reply(n, t);
      setSent(t); setText(''); setOpen(false);
    } catch (x) {
      setErr(friendlyError(x));
    }
    setBusy(false);
  }

  const cls = compact ? ' compact' : '';
  const replied = sent && (
    <p className={`nt-sent${cls}`}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12.5 6.5 17 15 8M9.5 17 18 8.5M14 17l8-8.5" /></svg>
      <span><b>You:</b> {sent}</span>
    </p>
  );

  if (!open) {
    return (
      <div className={`nt-qr${cls}`} onClick={stop} onKeyDown={stop}>
        {replied}
        <div className="nt-qr-acts">
          <button type="button" className="nt-qr-a" onClick={() => setOpen(true)}>{sent ? 'Reply again' : 'Reply'}</button>
          {!n.read && <button type="button" className="nt-qr-a" onClick={() => api.setRead(n, true)}>Mark as read</button>}
        </div>
      </div>
    );
  }
  return (
    <form className={`nt-qr open${cls}`} onSubmit={send} onClick={stop} onMouseDown={stop} onKeyDown={stop}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget) && !text.trim() && !busy) close(); }}>
      {/* the comment being answered */}
      <blockquote className="nt-quote">
        <b>{name}</b>
        <span>{n.text || 'Comment'}</span>
      </blockquote>
      {replied}
      <div className="nt-qr-in">
        <textarea autoFocus rows={1} maxLength={2000} value={text} placeholder="Reply" aria-label={`Reply to ${name}`}
          enterKeyHint="send" ref={grow}
          onChange={(e) => { setText(e.target.value); grow(e.target); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) send(e);
            if (e.key === 'Escape') { e.stopPropagation(); close(); }
          }} />
        <button type="submit" className="nt-qr-send" disabled={!text.trim() || busy} aria-label={busy ? 'Sending' : 'Send reply'} title="Send">
          {busy ? <span className="nt-qr-spin" aria-hidden="true" /> : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21.9 12 3.4 3.6 3.3 10l13 2-13 2z" /></svg>
          )}
        </button>
      </div>
      {err && <span className="nt-reply-err" role="alert">{err}</span>}
    </form>
  );
}

// small icon buttons that appear on a row
function RowActions({ n, api }) {
  if (n.partner) return null; // my partner's activity: theirs to mark or remove
  return (
    <div className="nt-acts">
      {n.stopId && (
        <button type="button" className="nt-act" onClick={(e) => { e.stopPropagation(); api.stopReminding(n); }}
          title="Stop reminding me" aria-label="Stop reminding me about this task">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8.7 3.6A6 6 0 0 1 18 8c0 3.2.8 5.4 1.6 6.8M17 17H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20" /></svg>
        </button>
      )}
      <button type="button" className="nt-act" onClick={(e) => { e.stopPropagation(); api.setRead(n, !n.read); }}
        title={n.read ? 'Mark as unread' : 'Mark as read'} aria-label={n.read ? 'Mark as unread' : 'Mark as read'}>
        {n.read ? (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /></svg>
        ) : (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
        )}
      </button>
      <button type="button" className="nt-act" onClick={(e) => { e.stopPropagation(); api.dismiss(n); }}
        title="Remove" aria-label="Remove notification">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The bell and its drop-down panel
// ---------------------------------------------------------------------------
export default function Notifications({ api, user, onOpen, onViewAll, onSettings = null }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const box = useRef(null);
  const { items } = api;
  const upd = useUpdate();
  const unread = api.unread + (upd.ready ? 1 : 0); // a waiting update counts as one more
  const shown = (tab === 'unread' ? items.filter((n) => !n.read) : items).slice(0, PANEL_MAX);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const go = (n) => { api.setRead(n, true); openFor(n, onOpen); setOpen(false); };

  return (
    <div className="notif" ref={box}>
      <button className={open ? 'bell on' : 'bell'} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="np" role="dialog" aria-label="Notifications">
          <div className="np-h">
            <div className="np-title">
              <h2>Notifications</h2>
              <p>{api.unread ? `${api.unread} unread` : "You're all caught up"}</p>
            </div>
            <div className="np-h-r">
              {onSettings && (
                <button type="button" className="np-ic" onClick={() => { setOpen(false); onSettings(); }} title="Notification settings" aria-label="Notification settings">
                  <IconSettings />
                </button>
              )}
              <button type="button" className="np-ic" onClick={api.markAllRead} disabled={!api.unread} title="Mark all as read" aria-label="Mark all as read">
                <IconReadAll />
              </button>
            </div>
          </div>
          <div className="np-tabs" role="tablist" aria-label="Filter notifications">
            {[['all', 'All', items.length], ['unread', 'Unread', api.unread]].map(([k, label, n]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {label}{n > 0 && <span>{n}</span>}
              </button>
            ))}
          </div>

          <div className="np-body">
            <UpdateCard compact />
            {shown.length === 0 ? (
              <Empty unreadOnly={tab === 'unread'} compact />
            ) : (
              groupByDay(shown).map((g) => (
                <section key={g.label} className="np-group" aria-label={g.label}>
                  <h3 className="np-g">{g.label}</h3>
                  {g.items.map((n) => (
                    <div key={n.id} className={n.read ? 'np-row' : 'np-row unread'} role="button" tabIndex={0}
                      onClick={() => go(n)} onKeyDown={(e) => e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go(n))}>
                      <KindIcon n={n} />
                      <div className="np-row-b">
                        <p className="np-row-t"><Headline n={n} /></p>
                        <p className="np-row-m">
                          <span className={`nt-kind k-${n.kind}`}>{labelOf(n)}</span>
                          {n.listId && !ACT[n.kind]?.noList && (
                            <span className="ntx-lname"><i style={{ background: n.gone ? 'var(--muted)' : colorFor(n.listId) }} />{n.listTitle}</span>
                          )}
                        </p>
                        <QuickReply n={n} api={api} compact />
                      </div>
                      <div className="np-row-r">
                        <time dateTime={n.at.toISOString()} title={fullTime(n.at)}>{ago(n.at)}</time>
                        {!n.read && <i className="ntx-dot" aria-label="Unread" />}
                      </div>
                      <RowActions n={n} api={api} />
                    </div>
                  ))}
                </section>
              ))
            )}
          </div>

          <PushPrompt user={user} ready={items.some((n) => !n.self && (n.kind === 'share' || isTalk(n)))} />
          <button type="button" className="np-f" onClick={() => { setOpen(false); onViewAll(); }}>
            View all notifications
          </button>
        </div>
      )}
    </div>
  );
}

function Empty({ unreadOnly, filtered, compact }) {
  return (
    <div className={compact ? 'nt-empty compact' : 'nt-empty'}>
      <span className="nt-empty-ic" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
      </span>
      <b>{unreadOnly ? "You're all caught up" : filtered ? 'Nothing here' : 'No notifications yet'}</b>
      <span>
        {unreadOnly
          ? 'There are no unread notifications.'
          : filtered
            ? 'Nothing matches this filter.'
            : 'When someone shares a list with you, changes something on one, or a task is due, it shows up here.'}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The full Notifications page
// ---------------------------------------------------------------------------
// short: the label on phones, where the tabs scroll sideways
const FILTERS = {
  all: { label: 'All', short: 'All', test: () => true },
  unread: { label: 'Unread', short: 'Unread', test: (n) => !n.read },
  share: { label: 'Shared with you', short: 'Shared', test: (n) => n.kind === 'share' || n.kind === 'partner-add' },
  updates: { label: 'Updates', short: 'Updates', test: isUpdate },
  comments: { label: 'Comments', short: 'Comments', test: isComment },
  feedback: { label: 'Feedback & ratings', short: 'Feedback', test: isFeedback },
  reminders: { label: 'Reminders', short: 'Reminders', test: (n) => REMINDER.has(n.kind) },
  mine: { label: 'My activity', short: 'Mine', test: (n) => !!n.self },
};

// ---- the date filter: a quick range, one day, or one month
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function inWhen(w, d) {
  if (!w) return true;
  const k = dayKey(d);
  const t = todayKey();
  if (w.kind === 'today') return k === t;
  if (w.kind === 'yesterday') return k === addDays(t, -1);
  if (w.kind === 'week') return k > addDays(t, -7);
  if (w.kind === 'day') return k === w.key;
  return d.getFullYear() === w.y && d.getMonth() === w.m;
}
function whenLabel(w) {
  if (w.kind === 'today') return 'Today';
  if (w.kind === 'yesterday') return 'Yesterday';
  if (w.kind === 'week') return 'Last 7 days';
  if (w.kind === 'day') return fromKey(w.key).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return `${MONTHS[w.m]} ${w.y}`;
}
const IconCalendar = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
);

// "Any date" ▾: Today / Yesterday / Last 7 days, a day from a calendar, or a month and year.
// A drop-down on wide screens, a sheet from the bottom on phones.
function DateFilter({ value, onChange, years }) {
  const [open, setOpen] = useState(false);
  const now = new Date();
  const [m, setM] = useState(value?.kind === 'month' ? value.m : now.getMonth());
  const [y, setY] = useState(value?.kind === 'month' ? value.y : now.getFullYear());
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const pick = (w) => { onChange(w); setOpen(false); };
  const same = (k) => value?.kind === k;
  return (
    <div className="ntx-date" ref={box}>
      <button type="button" className={value ? 'ntx-ic ntx-date-b on' : 'ntx-ic ntx-date-b'} onClick={() => setOpen((o) => !o)}
        aria-expanded={open} aria-haspopup="dialog" title="Filter by date" aria-label={value ? `Date: ${whenLabel(value)}` : 'Filter by date'}>
        <IconCalendar /><span>{value ? whenLabel(value) : 'Any date'}</span>
      </button>
      {open && (
        <>
          <div className="ntx-pop-scrim" aria-hidden="true" onClick={() => setOpen(false)} />
          <div className="ntx-pop" role="dialog" aria-label="Filter by date">
            <SheetGrab onClose={() => setOpen(false)} media="(max-width: 640px)" label="date filter" />
            <div className="ntx-pop-h">
              <b>Filter by date</b>
              {value && <button type="button" className="link small" onClick={() => pick(null)}>Clear</button>}
            </div>
            <div className="ntx-quick">
              {[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days']].map(([k, l]) => (
                <button key={k} type="button" className={same(k) ? 'on' : ''} aria-pressed={same(k)} onClick={() => pick({ kind: k })}>{l}</button>
              ))}
            </div>
            <label className="ntx-field">
              <span>On a day</span>
              <input type="date" max={todayKey()} value={same('day') ? value.key : ''}
                onChange={(e) => e.target.value && pick({ kind: 'day', key: e.target.value })} />
            </label>
            <div className="ntx-field">
              <span id="ntx-month-l">In a month</span>
              <div className="ntx-month" role="group" aria-labelledby="ntx-month-l">
                <select value={m} onChange={(e) => setM(Number(e.target.value))} aria-label="Month">
                  {MONTHS.map((name, i) => <option key={name} value={i}>{name}</option>)}
                </select>
                <select value={y} onChange={(e) => setY(Number(e.target.value))} aria-label="Year">
                  {years.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
                </select>
                <button type="button" className="btn primary" onClick={() => pick({ kind: 'month', y, m })}>Show</button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// An inbox with a reading pane, like a SaaS product's notifications:
//  · wide screens: the list on the left, the chosen notification in full on the right (its details, what to do
//    with it, and a reply box for comments). Up / Down (or j / k) move through the list.
//  · phones and narrow windows: the list full width; tapping one slides the same reading pane in over it,
//    and Back (the ‹ link, Esc, or the phone's Back) returns to the list.
// Choosing a notification marks it as read.
const WIDE = '(min-width: 1100px)';
function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

const IconSettings = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
);
const IconReadAll = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 7 17l-5-5M22 10l-7.5 7.5L13 16" /></svg>
);

export function NotificationsPage({ api, user, onOpen, onSettings = null, initialFilter = 'all' }) {
  const [filter, setFilter] = useState(initialFilter);
  const [query, setQuery] = useState('');
  const [settings, setSettings] = useState(false);
  const [picked, setPicked] = useState(null); // the chosen notification's id
  const [reading, setReading] = useState(false); // narrow screens: the reading pane is open over the list
  const [when, setWhen] = useState(null); // the date filter (null: any date)
  const wide = useWide();
  const tabsRef = useRef(null);
  const listRef = useRef(null);
  const { items, unread, partnerItems = [], partner } = api;
  const q = query.trim().toLowerCase();
  const text = (n) => `${n.listTitle || ''} ${n.task?.text || ''} ${n.task?.of || ''} ${n.text || ''} ${n.detail || ''} ${n.book || ''} ${n.page || ''} ${n.from?.displayName || ''} ${n.from?.email || ''}`.toLowerCase();
  // with a partner: a tab of everything they did (their own activity, read-only), by the name I saved them as
  const pName = partner ? partner.nick || displayName(partner).split(/[\s@]/)[0] : '';
  const filters = partner
    ? { ...FILTERS, partner: { label: `${pName}'s activity`, short: pName, test: () => true } }
    : FILTERS;
  const tab = filters[filter] ? filter : 'all';
  const dated = (list) => (when ? list.filter((n) => inWhen(when, n.at)) : list);
  const mineDated = dated(items);
  const theirsDated = dated(partnerItems);
  const source = tab === 'partner' ? theirsDated : mineDated;
  const shown = source.filter((n) => filters[tab].test(n) && (!q || text(n).includes(q)));
  const count = (k) => (k === 'partner' ? theirsDated.length : mineDated.filter(filters[k].test).length);
  // the years the date filter offers: from the oldest notification to this one
  const thisYear = new Date().getFullYear();
  const oldest = [...items, ...partnerItems].reduce((min, n) => Math.min(min, n.at.getFullYear()), thisYear);
  const years = Array.from({ length: thisYear - oldest + 1 }, (_, i) => thisYear - i);
  // phones: the chosen tab scrolls into view
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab]);
  const openSettings = () => (onSettings ? onSettings() : setSettings(true));

  // the one in the reading pane: the chosen one (even once it leaves "Unread" for being read), else the first
  const all = [...items, ...partnerItems];
  const current = (picked && all.find((n) => n.id === picked)) || (wide ? shown[0] : null) || null;

  const choose = (n, focus = false) => {
    setPicked(n.id);
    if (!n.read && !n.partner) api.setRead(n, true);
    if (!wide) {
      setReading(true);
      window.history.pushState({ ...(window.history.state || {}), ntpRead: true }, '');
    }
    if (focus) listRef.current?.querySelector(`[data-id="${CSS.escape(n.id)}"]`)?.focus();
  };
  // narrow screens: the phone's Back closes the reading pane
  useEffect(() => {
    if (!reading) return undefined;
    const onPop = () => setReading(false);
    const onKey = (e) => e.key === 'Escape' && window.history.back();
    window.addEventListener('popstate', onPop);
    document.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onPop); document.removeEventListener('keydown', onKey); };
  }, [reading]);
  useEffect(() => { if (wide && reading) setReading(false); }, [wide, reading]);
  const closeReading = () => (window.history.state?.ntpRead ? window.history.back() : setReading(false));

  // Up / Down, j / k: the next or previous notification
  const onListKey = (e) => {
    if (!wide || e.target.closest('textarea, input')) return;
    const dir = e.key === 'ArrowDown' || e.key === 'j' ? 1 : e.key === 'ArrowUp' || e.key === 'k' ? -1 : 0;
    if (!dir || !shown.length) return;
    e.preventDefault();
    const i = shown.findIndex((n) => n.id === current?.id);
    choose(shown[Math.max(0, Math.min(shown.length - 1, i + dir))], true);
  };
  const go = (n) => { if (!n.partner) api.setRead(n, true); openFor(n, onOpen); };

  return (
    <div className={reading ? 'ntp ntx reading' : 'ntp ntx'}>
      <header className="ntx-head">
        <div className="ntx-title">
          <h1>Notifications</h1>
          <p>{unread ? `${unread} unread` : "You're all caught up"}</p>
        </div>
        <div className="ntx-head-r">
          <label className="ntx-search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search notifications" />
          </label>
          <DateFilter value={when} onChange={(w) => { setWhen(w); setPicked(null); }} years={years} />
          <button className="ntx-ic ntx-set" type="button" onClick={openSettings} title="Notification settings" aria-label="Notification settings">
            <IconSettings /><span>Settings</span>
          </button>
          <button className="ntx-ic ntx-all" type="button" onClick={api.markAllRead} disabled={!unread} title="Mark all as read" aria-label="Mark all as read">
            <IconReadAll /><span>Mark all as read</span>
          </button>
        </div>
      </header>

      <nav className="ntx-tabs" role="tablist" aria-label="Filter notifications" ref={tabsRef}>
        {Object.entries(filters).map(([k, f]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setFilter(k); setPicked(null); }}>
            <em className="ntx-tl">{f.label}</em><em className="ntx-ts" aria-hidden="true">{f.short}</em>{count(k) > 0 && <span>{count(k)}</span>}
          </button>
        ))}
      </nav>
      {when && (
        <div className="ntx-when">
          <span>Showing <b>{whenLabel(when)}</b></span>
          <button type="button" onClick={() => setWhen(null)} aria-label="Clear the date filter">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
            Clear
          </button>
        </div>
      )}

      <div className="page-body ntx-body">
        <div className="ntx-panel">
          <div className="ntx-list" ref={listRef} onKeyDown={onListKey}>
            <UpdateCard />
            {shown.length === 0 ? (
              <Empty unreadOnly={tab === 'unread' && !q && !when} filtered={tab !== 'all' || !!q || !!when} />
            ) : (
              groupByDay(shown, true).map((g) => (
                <section key={g.label} className="ntx-group" aria-label={g.label}>
                  <h2 className="ntx-g">{g.label}</h2>
                  <ul>
                    {g.items.map((n) => (
                      <li key={n.id}>
                        <button type="button" data-id={n.id} className={`ntx-row${n.read ? '' : ' unread'}${current?.id === n.id && wide ? ' on' : ''}`}
                          aria-current={current?.id === n.id && wide ? 'true' : undefined} onClick={() => choose(n)}>
                          <KindIcon n={n} size={40} />
                          <span className="ntx-row-b">
                            <span className="ntx-row-t"><Headline n={n} /></span>
                            <span className="ntx-row-m">
                              <span className={`nt-kind k-${n.kind}`}>{labelOf(n)}</span>
                              {n.listId && !ACT[n.kind]?.noList && (
                                <span className="ntx-lname"><i style={{ background: n.gone ? 'var(--muted)' : colorFor(n.listId) }} />{n.listTitle}</span>
                              )}
                            </span>
                          </span>
                          <span className="ntx-row-r">
                            <time dateTime={n.at.toISOString()} title={fullTime(n.at)}>{ago(n.at)}</time>
                            {!n.read && <i className="ntx-dot" aria-label="Unread" />}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>

          <section className="ntx-read" aria-label="Notification" aria-hidden={!wide && !reading ? true : undefined}>
            {!wide && (
              <button type="button" className="back-link ntx-back" onClick={closeReading}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
                <span>Notifications</span>
              </button>
            )}
            {current ? <Reading key={current.id} n={current} api={api} onGo={() => go(current)} /> : (
              <div className="ntx-read-empty">
                <b>Nothing selected</b>
                <span>Choose a notification to read it here.</span>
              </div>
            )}
          </section>
        </div>
      </div>
      {settings && <NotifySettings user={user} onClose={() => setSettings(false)} />}
    </div>
  );
}

// The reading pane: who and what, when, the details, and what to do about it
function Reading({ n, api, onGo }) {
  const cta = ctaOf(n);
  return (
    <article className="ntx-art">
      <header className="ntx-art-h">
        <KindIcon n={n} size={52} />
        <div className="ntx-art-who">
          <b>{n.from?.displayName || n.from?.email || labelOf(n)}</b>
          <span><span className={`nt-kind k-${n.kind}`}>{labelOf(n)}</span><time dateTime={n.at.toISOString()}>{fullTime(n.at)}</time></span>
        </div>
      </header>
      <h2 className="ntx-art-t"><Headline n={n} /></h2>
      {quoted(n) && n.text && <blockquote className="ntx-quote">{n.text}</blockquote>}
      <Details n={n} noTime />
      {(cta || n.stopId || !n.partner) && (
        <div className="ntx-acts">
          {cta && <button type="button" className="btn primary" onClick={onGo}>{cta}</button>}
          {n.stopId && <button type="button" className="btn" onClick={() => api.stopReminding(n)}>Stop reminding</button>}
          {!n.partner && (
            <>
              <button type="button" className="btn ghost" onClick={() => api.setRead(n, !n.read)}>{n.read ? 'Mark as unread' : 'Mark as read'}</button>
              <button type="button" className="btn ghost ntx-rm" onClick={() => api.dismiss(n)}>Remove</button>
            </>
          )}
        </div>
      )}
      <QuickReply n={n} api={api} />
    </article>
  );
}

// The detail line under a notification on the page
function Details({ n, noTime = false }) {
  if (n.kind === 'note') {
    return (
      <div className="ntp-d">
        {n.book && <span className="ntp-list-chip"><i style={{ background: '#7fb8a4' }} />{n.book}</span>}
        {!noTime && <span className="ntp-d-extra">{fullTime(n.at)}</span>}
      </div>
    );
  }
  if (n.kind === 'partner-away') {
    return <div className="ntp-d"><span className="ntp-d-extra">last active {fullTime(new Date(n.at.getTime() - n.away))}</span></div>;
  }
  if (n.kind === 'partner-add') {
    return <div className="ntp-d"><span className="ntp-d-extra">from {n.from.email}</span>{!noTime && <span className="ntp-d-extra">{fullTime(n.at)}</span>}</div>;
  }
  const list = n.listId ? (
    <span className="ntp-list-chip"><i style={{ background: colorFor(n.listId) }} />{n.listTitle}</span>
  ) : null;
  if (n.kind === 'share') {
    return (
      <div className="ntp-d">
        {list}
        {n.role && <span className={`pill ${n.role}`}>{roleLabel(n.role)}</span>}
        <span className="ntp-d-extra">from {n.from.email}</span>
        {!noTime && <span className="ntp-d-extra">{fullTime(n.at)}</span>}
      </div>
    );
  }
  if (ACT[n.kind]) {
    return (
      <div className="ntp-d">
        {ACT[n.kind].noList ? null : n.gone ? <span className="ntp-list-chip nt-gone">{n.listTitle}</span> : list}
        {quoted(n) && n.text && <span className={n.kind === 'comment-delete' ? 'ntp-notes nt-gone' : 'ntp-notes'} title={n.text}>“{n.text}”</span>}
        {!noTime && <span className="ntp-d-extra">{fullTime(n.at)}</span>}
      </div>
    );
  }
  const t = n.task;
  return (
    <div className="ntp-d">
      {list}
      <span className={n.kind === 'overdue' ? 'late-txt' : ''}>Due {dueLabel(t.due).toLowerCase()}{t.start ? `, ${timeRange(t.start, t.mins)}` : ''}</span>
      {t.createdByName && <span className="ntp-d-extra">added by {shownName(t.createdByName, t.createdBy)}</span>}
      {t.notes && <span className="ntp-notes" title={t.notes}>{t.notes}</span>}
    </div>
  );
}
