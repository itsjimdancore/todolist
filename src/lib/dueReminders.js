// "Due today" on the device, worked out on the server (src/app/api/due-check/route.js). Each person gets, in
// their own time zone:
//  · in the morning, one notification with everything due that day (tasks, and steps with their own date)
//  · shortly before it starts, one for each task with a start time
// Everything here is plain dates and words, no database, so it can be checked by itself.
import { time12 } from './dates';
import { currentWhen } from './rounds';
import { stepViews } from './steps';

export const MORNING = 8; // from 8 AM…
const TOO_LATE = 21; // …but not after 9 PM, if the check couldn't run all day
const AHEAD_MIN = 45; // the check runs every 30 minutes, up to 15 minutes late: this always lands before the start
export const FALLBACK_ZONE = 'Africa/Nairobi'; // until someone's app has told us theirs (/api/presence)

// A time zone this server knows, or null
export function validZone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 60) return null;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } catch { return null; }
}

// What the clock on their wall says: { day: 'YYYY-MM-DD', hour, wall } (wall: that time in minutes, to compare)
export function clockIn(tz, now = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), wall: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 60000 };
}
const wallOf = (day, start) => {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = start.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, min) / 60000;
};

// Open tasks (a re-done one at its latest round) and their dated steps: [{ id, text, of, due, start, listId, listTitle }]
export function datedItems(list, tasks) {
  return tasks.filter((t) => !t.done && !t.archived).flatMap((t) => {
    const w = currentWhen(t);
    return [{ ...t, due: w.due, start: w.start }, ...stepViews(t)]
      .filter((x) => x.due && !x.done)
      .map((x) => ({
        id: `${list.id}/${t.id}${x.step != null ? `/${x.stepKey}` : ''}:${x.due}${x.start ? `T${x.start}` : ''}`,
        text: x.text, of: x.of || '', due: x.due, start: x.start || '', listId: list.id, listTitle: list.title || '',
      }));
  });
}

// What to send now. state: what this person was already sent, { morning: 'YYYY-MM-DD', timed: [ids] }
export function pickDue(items, clock, state = {}) {
  const sent = new Set(state.timed || []);
  return {
    isMorning: state.morning !== clock.day && clock.hour >= MORNING && clock.hour < TOO_LATE,
    today: items.filter((x) => x.due === clock.day).sort((a, b) => (a.start || '').localeCompare(b.start || '')),
    soon: items.filter((x) => {
      if (!x.start || sent.has(x.id)) return false;
      const left = wallOf(x.due, x.start) - clock.wall;
      return left > -15 && left <= AHEAD_MIN;
    }),
  };
}

const fit = (s, max) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t; };
const where = (x) => (x.of ? `Step of “${fit(x.of, 40)}”` : x.listTitle);

export function morningCopy(items) {
  if (items.length === 1) {
    const [x] = items;
    return { title: fit(`Due today: ${x.text}`, 60), body: fit([x.start && `At ${time12(x.start)}`, where(x)].filter(Boolean).join(' · '), 120) };
  }
  const names = items.slice(0, 3).map((x) => fit(x.text, 32)).join(', ');
  return { title: `${items.length} things due today`, body: items.length > 3 ? `${names} and ${items.length - 3} more` : names };
}
export const soonCopy = (x) => ({ title: fit(x.text, 60), body: fit(`Today at ${time12(x.start)} · ${where(x)}`, 120) });
