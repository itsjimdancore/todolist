'use client';
import { useEffect, useRef } from 'react';
import { previousVisit, watchNotifyPrefs, watchPerson } from './data';
import { toDate } from './people';

// Two notices in the app, each shown once per time away:
//  · coming back after more than 48 hours: "It's been a minute, Alex!" and how long I was away
//  · my partner not having opened the app for more than 48 hours: "Sam hasn't been on the app in a while",
//    with a button to message them
export const AWAY_MS = 48 * 60 * 60 * 1000;
const ACTIVE_MS = 6 * 60 * 1000; // the app checks in every 5 minutes while it's open (Workspace)
const CHECK_MS = 30 * 60 * 1000; // how often to look again while the app stays open

// "2 days", "6 days", "a week", "3 weeks", "a month", "5 months", "over a year"
export function awayFor(ms) {
  const days = Math.floor(ms / 86400000);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'}`;
  if (days < 14) return 'a week';
  if (days < 30) return `${Math.floor(days / 7)} weeks`;
  if (days < 365) { const m = Math.floor(days / 30); return m === 1 ? 'a month' : `${m} months`; }
  return 'over a year';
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

  // ---- my partner hasn't been on the app for more than 48 hours (looked at now, and again while the app is open)
  useEffect(() => {
    if (!partnerEmail) return undefined;
    let person = null;
    let prefs = null; // Notification settings › In the app › My partner has been away (on unless turned off)
    const check = () => {
      if (!prefs || prefs.partnerAway === false) return;
      if (!person?.lastSeen) return; // never opened the app: nothing to say yet
      const last = toDate(person.lastSeen);
      const gap = Date.now() - last.getTime();
      const activeNow = person.online && gap < ACTIVE_MS;
      if (activeNow || gap <= AWAY_MS || shownAlready(`partner:${partnerEmail}`, last.getTime())) return;
      markShown(`partner:${partnerEmail}`, last.getTime());
      const { partnerName: name, onMessage: message } = names.current;
      const who = name || partnerEmail.split('@')[0];
      toast({
        title: `${who} hasn't been on the app in a while`,
        description: `It's been ${awayFor(gap)} since ${who} was last here. Why not send them a message?`,
        kind: 'info', duration: 14000,
        ...(message ? { action: { label: 'Message', onClick: message } } : {}),
      });
    };
    const stop = watchPerson(partnerEmail, (p) => { person = p; check(); });
    const stopPrefs = watchNotifyPrefs(user.uid, (p) => { prefs = p; check(); });
    const every = setInterval(check, CHECK_MS);
    return () => { stop(); stopPrefs(); clearInterval(every); };
  }, [partnerEmail, toast, user.uid]);
}
