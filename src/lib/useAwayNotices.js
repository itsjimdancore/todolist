'use client';
import { useEffect, useRef, useState } from 'react';
import { previousVisit, watchNotifyPrefs, watchPerson } from './data';
import { toDate } from './people';
import { sinceText } from './activityText';

// Two notices in the app:
//  · coming back after more than 48 hours: "It's been a minute, Alex!" and how long I was away (once per time away)
//  · my partner not having opened the app for more than 48 hours: "Sam hasn't been on the app in a while",
//    with a button to message them. Again every 6 hours while they stay away, as a toast and in the bell.
export const AWAY_MS = 48 * 60 * 60 * 1000;
export const AWAY_EVERY_MS = 6 * 60 * 60 * 1000;
const ACTIVE_MS = 6 * 60 * 1000; // the app checks in every 5 minutes while it's open (Workspace)
const CHECK_MS = 5 * 60 * 1000; // how often to look again while the app stays open
export const BACK_MS = 30 * 60 * 1000; // away at least this long, then opening the app counts as "back"

// "Sam is back" shows here the moment their card says they've opened the app; the server's notice for the bell
// (api/presence) can arrive a moment later and should then not pop up a second time.
const backKey = (email) => `away-notice:back-at:${email}`;
// the returns this device saw, newest first (for the bell and the Notifications page): [{ at, gap }]
const backsKey = (email) => `away-notice:backs:${email}`;
// each time away this device saw, so the bell keeps them after they come back: [{ last, slot }] (one per time
// away, with the furthest 6 hours reached; newest 16)
const awaysKey = (email) => `away-notice:aways:${email}`;
function readAways(email) {
  try { const v = JSON.parse(localStorage.getItem(awaysKey(email))); return Array.isArray(v) ? v : []; } catch { return []; }
}
function keepAway(email, last, slot) {
  const list = readAways(email);
  const had = list.find((x) => x.last === last);
  if (had && had.slot >= slot) return list;
  const next = [{ last, slot }, ...list.filter((x) => x.last !== last)].sort((a, b) => b.last - a.last).slice(0, 16);
  try { localStorage.setItem(awaysKey(email), JSON.stringify(next)); } catch { /* not kept */ }
  return next;
}
function readBacks(email) {
  try { const v = JSON.parse(localStorage.getItem(backsKey(email))); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function backShownRecently(email) {
  try { return Date.now() - Number(localStorage.getItem(backKey(email)) || 0) < 15 * 60 * 1000; } catch { return false; }
}

// the same tag as the server's push (api/presence), so the two replace each other instead of stacking
async function partnerTag(email) {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(email));
  return `partner-${[...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12)}`;
}
// the app is open but not on screen (another tab, minimized): the system's own notification instead
async function deviceNotice(email, title, body) {
  try {
    if (document.visibilityState === 'visible' || !('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration('/');
    if (!reg) return;
    await reg.showNotification(title, {
      body, icon: '/icons/emblem-192.png', badge: '/icons/badge-72.png', tag: await partnerTag(email),
      data: { link: `${location.origin}/?view=chat` },
    });
  } catch { /* the toast is there when they look */ }
}

// "2 days", "2 days and 6 hours", "a week" … (hours only while it's under a week)
export function awayForExact(ms) {
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  if (days >= 7 || !hours) return awayFor(ms);
  return `${awayFor(ms)} and ${hours} hour${hours === 1 ? '' : 's'}`;
}

// "2 days", "6 days", "a week", "3 weeks", "a month", "5 months", "over a year"
export function awayFor(ms) {
  const days = Math.floor(ms / 86400000);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'}`;
  if (days < 14) return 'a week';
  if (days < 30) return `${Math.floor(days / 7)} weeks`;
  if (days < 365) { const m = Math.floor(days / 30); return m === 1 ? 'a month' : `${m} months`; }
  return 'over a year';
}

// "today at 15:42", "yesterday at 09:10", "Fri 12 Dec at 15:42": when they were last active
export function lastActiveAt(d) {
  const t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  if (diff === 0) return `today at ${t}`;
  if (diff === 1) return `yesterday at ${t}`;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} at ${t}`;
}

const seenKey = (k) => `away-notice:${k}`;
const shownAlready = (k, v) => { try { return localStorage.getItem(seenKey(k)) === String(v); } catch { return false; } };
const markShown = (k, v) => { try { localStorage.setItem(seenKey(k), String(v)); } catch { /* not kept */ } };

export default function useAwayNotices({ user, toast, myFirst, partnerEmail, partnerName, onMessage }) {
  const names = useRef({});
  names.current = { myFirst, partnerName, onMessage };

  // ---- welcome back: when the app opens, or comes back on screen, after more than 48 hours away
  useEffect(() => {
    let alive = true;
    const welcome = (since) => {
      const gap = Date.now() - since.getTime();
      if (gap <= AWAY_MS || shownAlready(`me:${user.uid}`, since.getTime())) return;
      markShown(`me:${user.uid}`, since.getTime());
      const who = names.current.myFirst;
      toast({
        title: `It's been a minute${who ? `, ${who}` : ''}!`,
        description: `Welcome back. You were last here ${awayFor(gap)} ago.`,
        kind: 'info', duration: 10000,
      });
    };
    previousVisit(user).then((at) => { if (alive && at) welcome(at); });
    // the app left open in the background (a tab, a phone's app switcher) for days counts too
    let hiddenAt = document.visibilityState === 'hidden' ? new Date() : null;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = new Date();
      else if (hiddenAt) { welcome(hiddenAt); hiddenAt = null; }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVis); };
  }, [user, toast]);

  // ---- my partner hasn't been on the app for more than 48 hours (looked at now, and again while the app is open):
  //      a toast at 48 hours, then one every 6 hours after, while they stay away. The current state goes to the
  //      bell, which keeps a notification for each of those times.
  const [away, setAway] = useState(null); // { email, last (ms), slot } — slot 0 at 48 hours, 1 at 54 hours, …
  const [aways, setAways] = useState([]); // every time away seen here, kept: [{ last, slot }]
  useEffect(() => {
    setAway(null);
    setAways(partnerEmail ? readAways(partnerEmail) : []);
    if (!partnerEmail) return undefined;
    let person = null;
    let prefs = null; // Notification settings › In the app › My partner has been away (on unless turned off)
    const check = () => {
      const off = () => setAway((a) => (a ? null : a));
      if (!prefs || prefs.partnerAway === false) return off();
      if (!person?.lastSeen) return off(); // never opened the app: nothing to say yet
      const last = toDate(person.lastSeen);
      const gap = Date.now() - last.getTime();
      const activeNow = person.online && gap < ACTIVE_MS;
      if (activeNow || gap <= AWAY_MS) return off();
      const slot = Math.floor((gap - AWAY_MS) / AWAY_EVERY_MS);
      const at = last.getTime();
      setAway((a) => (a && a.email === partnerEmail && a.last === at && a.slot === slot ? a : { email: partnerEmail, last: at, slot }));
      const kept = keepAway(partnerEmail, at, slot);
      setAways((prev) => (prev.length === kept.length && prev.every((x, i) => x.last === kept[i].last && x.slot === kept[i].slot) ? prev : kept));
      // one toast per 6 hours (opening the app after several have passed shows just the latest)
      if (shownAlready(`partner:${partnerEmail}`, `${at}:${slot}`)) return undefined;
      markShown(`partner:${partnerEmail}`, `${at}:${slot}`);
      const { partnerName: name, onMessage: message } = names.current;
      const who = name || partnerEmail.split('@')[0];
      toast({
        title: slot ? `${who} still hasn't been on the app` : `${who} hasn't been on the app in a while`,
        description: `Last active ${lastActiveAt(last)}, ${awayForExact(gap)} ago. Why not send them a message?`,
        kind: 'info', duration: 14000,
        ...(message ? { action: { label: 'Message', onClick: message } } : {}),
      });
      return undefined;
    };
    const stop = watchPerson(partnerEmail, (p) => { person = p; check(); });
    const stopPrefs = watchNotifyPrefs(user.uid, (p) => { prefs = p; check(); });
    const every = setInterval(check, CHECK_MS);
    // a phone or a tab coming back on screen looks again straight away
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop(); stopPrefs(); clearInterval(every); document.removeEventListener('visibilitychange', onVis); };
  }, [partnerEmail, toast, user.uid]);

  // ---- my partner is back: their card goes from away (left, or not heard from) to here, after 30 minutes or more.
  //      A pop-up straight away, with a button to message them (Notification settings › My partner is back).
  const [backs, setBacks] = useState([]);
  useEffect(() => {
    setBacks(partnerEmail ? readBacks(partnerEmail) : []);
    if (!partnerEmail) return undefined;
    let prev = null; // { here, last } from the card before
    let prefs = null;
    const stopPrefs = watchNotifyPrefs(user.uid, (p) => { prefs = p; });
    const stop = watchPerson(partnerEmail, (p) => {
      const last = p?.lastSeen ? toDate(p.lastSeen).getTime() : 0;
      const now = Date.now();
      const here = !!p?.online && now - last < ACTIVE_MS;
      const before = prev;
      prev = { here, last };
      if (!before || before.here || !here || !before.last) return; // first look, or no change
      const gap = now - before.last;
      if (gap < BACK_MS || prefs?.partnerBack === false) return;
      if (shownAlready(`back:${partnerEmail}`, before.last)) return;
      markShown(`back:${partnerEmail}`, before.last);
      try { localStorage.setItem(backKey(partnerEmail), String(now)); } catch { /* not kept */ }
      const list = [{ at: now, gap }, ...readBacks(partnerEmail)].slice(0, 10);
      try { localStorage.setItem(backsKey(partnerEmail), JSON.stringify(list)); } catch { /* not kept */ }
      setBacks(list);
      const { partnerName: name, onMessage: message } = names.current;
      const who = (name || partnerEmail.split('@')[0]).split(' ')[0];
      const title = `${who} is back`;
      const body = `Back on the app after ${sinceText(gap)}. Say hi!`;
      toast({
        title, description: body, kind: 'info', duration: 10000,
        ...(message ? { action: { label: 'Message', onClick: message } } : {}),
      });
      deviceNotice(partnerEmail, title, body);
    });
    return () => { stop(); stopPrefs(); };
  }, [partnerEmail, toast, user.uid]);
  return { away, aways, backs };
}
