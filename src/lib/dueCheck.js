// Server only: one round of "due today" notifications, for everyone with a device turned on (/api/due-check).
// What gets sent and when is in dueReminders.js.
import { createHash } from 'node:crypto';
import { FALLBACK_ZONE, clockIn, datedItems, morningCopy, pickDue, soonCopy, validZone } from './dueReminders';
import { sendTo } from './pushSend';

const MAX_TIMED = 100; // remembered start-time reminders, per person
const PARTS = 5; // people looked after at the same time

// The app's address, for the notification's link: a scheduled run isn't a visit, so it has none of its own
const origin = () => {
  const own = (/localhost|127\.0\.0\.1/.test(process.env.NEXT_PUBLIC_APP_URL || '') ? '' : process.env.NEXT_PUBLIC_APP_URL) || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '';
  return own ? (/^https?:/.test(own) ? own : `https://${own}`).replace(/\/+$/, '') : '';
};

// The lists someone sees in the app: their own, those shared with them, and their partner's (as in lib/partner.js)
async function listsOf(a, uid, email) {
  const col = a.db.collection('lists');
  const [own, shared, mine, incoming] = await Promise.all([
    col.where('ownerId', '==', uid).get(),
    col.where('memberEmails', 'array-contains', email).get(),
    a.db.collection('partners').doc(uid).get(),
    a.db.collection('partners').where('partnerEmail', '==', email).get(),
  ]);
  const by = incoming.docs.sort((x, y) => (y.data().createdAt?.toMillis?.() || 0) - (x.data().createdAt?.toMillis?.() || 0));
  const partner = by.find((d) => d.data().email === mine.data()?.partnerEmail) || by[0];
  const theirs = partner ? (await col.where('ownerId', '==', partner.id).get()).docs.filter((d) => !d.data().partnerOff) : [];
  const all = new Map([...own.docs, ...shared.docs, ...theirs].map((d) => [d.id, { id: d.id, ...d.data() }]));
  return [...all.values()].filter((l) => !l.archived && l.kind !== 'letter');
}

// a: admin() · now: the time to check for (ms)
export async function runDueCheck(a, now = Date.now()) {
  const tally = { people: 0, turnedOff: 0, failed: 0, morning: 0, soon: 0, pushed: 0 }; // counts only: this is logged

  // everyone with a device turned on
  const people = new Map();
  for (const d of (await a.db.collection('pushTokens').get()).docs) {
    const { uid, email } = d.data();
    if (!uid || !email) continue;
    if (!people.has(uid)) people.set(uid, { uid, email, tokens: [] });
    people.get(uid).tokens.push(d.id);
  }
  tally.people = people.size;

  // a list's open tasks, read once however many people are on it
  const cache = new Map();
  const itemsOf = (l) => {
    if (!cache.has(l.id)) {
      cache.set(l.id, a.db.collection('lists').doc(l.id).collection('tasks').where('done', '==', false).get()
        .then((s) => datedItems(l, s.docs.map((d) => ({ id: d.id, ...d.data() })))));
    }
    return cache.get(l.id);
  };

  async function remind({ uid, email, tokens }) {
    const prefs = (await a.db.collection('users').doc(uid).get()).data()?.notify || {};
    if (prefs.due === false) { tally.turnedOff += 1; return; }
    // dueState/* is server-only (the rules give the app no access): their time zone, and what they've been sent
    const ref = a.db.collection('dueState').doc(uid);
    const items = (await Promise.all((await listsOf(a, uid, email)).map(itemsOf))).flat();
    // say it's sent before sending, so two runs at once can't both send it
    const send = await a.db.runTransaction(async (tx) => {
      const state = (await tx.get(ref)).data() || {};
      const clock = clockIn(validZone(state.tz) || FALLBACK_ZONE, now);
      const pick = pickDue(items, clock, state);
      if (!pick.isMorning && !pick.soon.length) return null;
      tx.set(ref, {
        ...(pick.isMorning ? { morning: clock.day } : {}),
        timed: [...(state.timed || []), ...pick.soon.map((x) => x.id)].slice(-MAX_TIMED),
      }, { merge: true });
      return pick;
    });
    if (!send) return;
    const base = origin();
    if (send.isMorning && send.today.length) {
      const only = send.today.length === 1 ? send.today[0] : null;
      tally.morning += 1;
      tally.pushed += await sendTo(a, tokens, {
        ...morningCopy(send.today), link: only ? `${base}/?list=${only.listId}` : `${base}/?view=calendar`,
        tag: 'due-today', renotify: '1', reply: '',
      }, 12 * 3600);
    }
    for (const x of send.soon) {
      tally.soon += 1;
      tally.pushed += await sendTo(a, tokens, {
        ...soonCopy(x), link: `${base}/?list=${x.listId}`,
        tag: `due-${createHash('sha1').update(x.id).digest('hex').slice(0, 12)}`, renotify: '1', reply: '',
      }, 3600);
    }
  }

  const everyone = [...people.values()];
  for (let i = 0; i < everyone.length; i += PARTS) {
    // one person's trouble never stops the others' reminders
    const done = await Promise.allSettled(everyone.slice(i, i + PARTS).map(remind));
    for (const r of done) if (r.status === 'rejected') { tally.failed += 1; console.error('due-check:', r.reason?.code || r.reason?.message); }
  }
  return tally;
}
