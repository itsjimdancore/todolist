'use client';
import { useEffect, useRef, useState } from 'react';
import { previousVisit, watchNotifyPrefs, watchPerson } from './data';
import { toDate } from './people';

// Two notices in the app:
//  · coming back after more than 48 hours: "It's been a minute, Alex!" and how long I was away (once per time away)
//  · my partner not having opened the app for more than 48 hours: "Sam hasn't been on the app in a while",
//    with a button to message them. Again every 6 hours while they stay away, as a toast and in the bell.
export const AWAY_MS = 48 * 60 * 60 * 1000;
export const AWAY_EVERY_MS = 6 * 60 * 60 * 1000;
const ACTIVE_MS = 6 * 60 * 1000; // the app checks in every 5 minutes while it's open (Workspace)
const CHECK_MS = 5 * 60 * 1000; // how often to look again while the app stays open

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
  useEffect(() => {
    setAway(null);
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
  return away;
}
