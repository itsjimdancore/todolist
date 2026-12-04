'use client';
// Task alarms, for the whole app (like useCall): runs on every page, so an alarm rings wherever you are.
// While it rings: the full-screen alarm (AlarmScreen) and, when the app isn't in front, a notification with
// Snooze and Stop that stays until it's answered. Stopping or snoozing on one device stops it on the others.
import { useCallback, useEffect, useRef, useState } from 'react';
import { RING_MS, alarmKey, nextRing, ringWhen, settleAlarm, setAlarm, watchAlarms } from './alarms';
import { time12 } from './dates';

export const SNOOZE_MINS = 10; // the notification's Snooze button

// "Alarm sound" (Notification settings → This device): on, an alarm rings with an alarm-clock sound and vibration;
// off, it still shows (the full-screen alarm and its notification), silently. Per device, on unless turned off.
const SOUND_KEY = 'todo-alarm-sound';
export const alarmSoundOn = () => { try { return localStorage.getItem(SOUND_KEY) !== '0'; } catch { return true; } };
export function setAlarmSound(on) {
  try { localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch {}
  window.dispatchEvent(new Event('alarm-sound'));
}
export function useAlarmSound() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => setOn(alarmSoundOn());
    read();
    window.addEventListener('alarm-sound', read);
    window.addEventListener('storage', read); // changed in another tab
    return () => { window.removeEventListener('alarm-sound', read); window.removeEventListener('storage', read); };
  }, []);
  return on;
}

const swReg = () => (typeof navigator !== 'undefined' && navigator.serviceWorker ? navigator.serviceWorker.getRegistration('/') : Promise.resolve(null));
const canNotify = () => typeof Notification !== 'undefined' && Notification.permission === 'granted';

// entries: [{ t, l }] for every task I can see
export function useAlarms(user, entries) {
  const [alarms, setAlarms] = useState(null);
  useEffect(() => watchAlarms(user.uid, setAlarms), [user.uid]);

  // every alarm that's on, with its task and when it rings next (worked out on every render: it's cheap, and
  // the lists change identity often; the effects below only follow what actually matters)
  const byKey = new Map();
  for (const e of entries) byKey.set(alarmKey(e.l.id, e.t.id), e);
  const items = Object.values(alarms || {}).flatMap((a) => {
    const e = byKey.get(a.id);
    return e ? [{ key: a.id, a, t: e.t, l: e.l, when: ringWhen(e.t), at: nextRing(a, e.t) }] : [];
  });
  const atsSig = items.map((i) => `${i.key}@${i.at}`).join('|');

  // the clock: wakes at the next alarm (and every 15 s anyway; a background tab may be woken less often)
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const soonest = Math.min(...items.map((i) => (i.at && i.at > now ? i.at : Infinity)));
    const wait = Math.max(250, Math.min(soonest - Date.now() + 50, 15000));
    const id = setTimeout(tick, wait);
    document.addEventListener('visibilitychange', tick);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', tick); };
  }, [atsSig, now]); // eslint-disable-line react-hooks/exhaustive-deps

  // what rings now: its time has come, and it hasn't been ringing for RING_MS yet (then it gives up by itself)
  const ringing = items.filter((i) => i.at && i.at <= now && now < i.at + RING_MS).sort((x, y) => x.at - y.at);

  const settle = useCallback((item, at) => settleAlarm(user.uid, item.a, item.when, at).catch(() => {}), [user.uid]);
  const stop = useCallback((item) => settle(item, null), [settle]);
  const snooze = useCallback((item, at) => settle(item, at), [settle]);
  const toggle = useCallback((l, t, on) => setAlarm(user.uid, l, t, on), [user.uid]);
  const isOn = useCallback((l, t) => !!alarms?.[alarmKey(l.id, t.id)], [alarms]);

  // a notification while it rings (where notifications are allowed), taken away once it's answered anywhere
  const shown = useRef(new Map()); // `${key}@${at}` → key
  const ringKeys = ringing.map((i) => `${i.key}@${i.at}`).join('|');
  useEffect(() => {
    const live = new Set(ringing.map((i) => i.key));
    // answered (here or on another device) or given up: take its notification away. (Ringing again after a
    // snooze, the new one just takes the old one's place.)
    for (const [id, key] of [...shown.current]) {
      if (ringKeys.split('|').includes(id)) continue;
      shown.current.delete(id);
      if (live.has(key)) continue;
      swReg().then((reg) => reg?.getNotifications({ tag: `alarm-${key}` })).then((ns) => ns?.forEach((n) => n.close())).catch(() => {});
    }
    for (const i of ringing) {
      const id = `${i.key}@${i.at}`;
      if (shown.current.has(id) || !canNotify()) continue;
      shown.current.set(id, i.key);
      swReg().then((reg) => reg?.showNotification(`⏰ ${i.t.text.slice(0, 120)}`, {
        body: `${i.l.title} · ${time12(i.when.slice(11))}`,
        icon: '/icons/emblem-192.png',
        badge: '/icons/badge-72.png',
        tag: `alarm-${i.key}`,
        renotify: true,
        requireInteraction: true,
        // with Alarm sound off: no sound or vibration, just the notification
        silent: !alarmSoundOn(),
        ...(alarmSoundOn() ? { vibrate: [800, 400, 800, 400, 800, 400, 800] } : {}),
        actions: [{ action: 'snooze', title: `Snooze ${SNOOZE_MINS} min` }, { action: 'stop', title: 'Stop' }],
        data: { type: 'alarm', key: i.key, link: `/?alarm=${encodeURIComponent(i.key)}` },
      })).catch(() => {});
    }
  }, [ringKeys]); // eslint-disable-line react-hooks/exhaustive-deps

  // Snooze or Stop pressed on the notification: the service worker passes it on (or opens the app with it)
  const latest = useRef({ items, stop, snooze });
  latest.current = { items, stop, snooze };
  const act = useCallback((key, action) => {
    const item = latest.current.items.find((i) => i.key === key);
    if (!item || !item.at) return false;
    if (action === 'stop') latest.current.stop(item);
    if (action === 'snooze') latest.current.snooze(item, Date.now() + SNOOZE_MINS * 60000);
    return true;
  }, []);
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return undefined;
    const onMsg = (e) => { if (e.data?.type === 'alarm') act(e.data.key, e.data.action); };
    sw.addEventListener('message', onMsg);
    return () => sw.removeEventListener('message', onMsg);
  }, [act]);
  const [pending, setPending] = useState(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search);
    return p.get('alarm') ? { key: p.get('alarm'), action: p.get('alarmDo') || '' } : null;
  });
  // (from the link: once the alarm and its task are in, or forget it after 20 s)
  useEffect(() => {
    if (!pending) return undefined;
    if (!pending.action || act(pending.key, pending.action)) { setPending(null); return undefined; }
    const id = setTimeout(() => setPending(null), 20000);
    return () => clearTimeout(id);
  }, [pending, atsSig, act]);

  return { ringing: ringing[0] || null, more: Math.max(0, ringing.length - 1), isOn, toggle, stop, snooze, ready: alarms !== null };
}
