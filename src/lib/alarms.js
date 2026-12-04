// Task alarms: when a task's date and start time arrive, it rings like an alarm clock (only while the app is open,
// in a tab or installed on the home screen). Each person turns alarms on for themselves, so they're kept on the
// person, not the task: users/{uid}/alarms/{listId}__{taskId} = { listId, taskId, stopped, snooze, updatedAt }.
//   stopped: the time it last rang for and was stopped or snoozed, as 'YYYY-MM-DDTHH:MM' (it doesn't ring for
//            that time again, but does when the task moves to another time or gets a new round)
//   snooze:  when to ring again (ms), only while `stopped` is still the task's time
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { fb } from './firebase';
import { currentWhen } from './rounds';

const alarmsCol = (uid) => collection(fb().db, 'users', uid, 'alarms');
export const alarmKey = (listId, taskId) => `${listId}__${taskId}`;

// Ringing with nobody there: it stops by itself after this, like an alarm clock does. An alarm missed by more
// than this (the app was closed at the time) stays quiet.
export const RING_MS = 5 * 60 * 1000;

// When a task is due to ring: its latest round's (or its own) date and start time, as 'YYYY-MM-DDTHH:MM'.
// No time (all day), no date, or done: nothing to ring for.
export function ringWhen(t) {
  if (!t || t.done || t.archived) return null;
  const w = currentWhen(t);
  return w?.due && w.start ? `${w.due}T${w.start}` : null;
}
// that, as ms in this device's time zone
export function whenMs(when) {
  const [d, hm] = when.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [h, min] = hm.split(':').map(Number);
  return new Date(y, m - 1, day, h, min).getTime();
}

// When this alarm should ring next (ms), or null. a: the alarm doc, t: its task
export function nextRing(a, t) {
  const when = ringWhen(t);
  if (!a || !when) return null;
  if (a.stopped === when) return typeof a.snooze === 'number' ? a.snooze : null;
  return whenMs(when);
}

export function watchAlarms(uid, onData) {
  return onSnapshot(alarmsCol(uid), (s) => {
    const m = {};
    s.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; });
    onData(m);
  }, () => onData({}));
}

// Turn on (rings at the task's time; a time that has already passed waits for the task's next one), or off
export function setAlarm(uid, l, t, on) {
  const ref = doc(alarmsCol(uid), alarmKey(l.id, t.id));
  if (!on) return deleteDoc(ref);
  const when = ringWhen(t);
  const past = !!when && whenMs(when) <= Date.now();
  return setDoc(ref, { listId: l.id, taskId: t.id, stopped: past ? when : '', snooze: null, updatedAt: serverTimestamp() });
}

// Snooze until `at` (ms), or stop (at = null): either way it won't ring again for this time
export const settleAlarm = (uid, a, when, at = null) =>
  setDoc(doc(alarmsCol(uid), a.id), {
    listId: a.listId, taskId: a.taskId, stopped: when || '', ...(at ? { snooze: at } : { snooze: null }), updatedAt: serverTimestamp(),
  });
