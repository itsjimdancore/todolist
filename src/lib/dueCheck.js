// Server only: one round of "due today" notifications, for everyone with a device turned on (/api/due-check).
// What gets sent and when is in dueReminders.js.
import { createHash } from 'node:crypto';
import { FALLBACK_ZONE, clockIn, datedItems, morningCopy, pickDue, soonCopy, validZone } from './dueReminders';
import { sendTo } from './pushSend';

const MAX_TIMED = 100; // remembered start-time reminders, per person
const LIVE = process.env.NEXT_PUBLIC_BUILD_ID; // this version of the app (next.config.mjs)
const PARTS = 5; // people looked after at the same time

// The app's address, for the notification's link: a scheduled run isn't a visit, so it has none of its own
export const origin = () => {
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

// Christmas cards that can be opened and haven't been, by who they're for (only looked up around 25 December)
async function cardsWaiting(a, now) {
  const d = new Date(now);
  if (d.getUTCMonth() !== 11 || d.getUTCDate() < 24 || d.getUTCDate() > 27) return new Map();
  const s = await a.db.collection('christmas').where('year', '==', d.getUTCFullYear()).get();
  return new Map(s.docs.map((x) => x.data()).filter((c) => !c.openedAt && c.openAt.toMillis() <= now).map((c) => [c.to, c]));
}

// New Year cards that can be opened and haven't been, by who they're for (only looked up around 1 January)
async function newYearCards(a, now) {
  const d = new Date(now + 24 * 3600 * 1000); // the new year has begun somewhere from midday on 31 December, UTC
  if (d.getUTCMonth() !== 0 || d.getUTCDate() > 4) return new Map();
  const s = await a.db.collection('newyear').where('year', '==', d.getUTCFullYear()).get();
  return new Map(s.docs.map((x) => x.data()).filter((c) => !c.openedAt && c.openAt.toMillis() <= now).map((c) => [c.to, c]));
}

// a: admin() · now: the time to check for (ms)
export async function runDueCheck(a, now = Date.now()) {
  const tally = { people: 0, turnedOff: 0, failed: 0, morning: 0, soon: 0, christmas: 0, newYear: 0, updates: 0, pushed: 0 }; // counts only: this is logged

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

  // 25 and 26 December, from 7 in the morning: a card is waiting (lib/christmas.js). Never what it says, and not once it's been opened.
  const cards = await cardsWaiting(a, now);
  async function christmas({ uid, email, tokens }) {
    const card = cards.get(email);
    if (!card) return;
    const ref = a.db.collection('dueState').doc(uid);
    const send = await a.db.runTransaction(async (tx) => {
      const state = (await tx.get(ref)).data() || {};
      const clock = clockIn(validZone(state.tz) || FALLBACK_ZONE, now);
      if (state.christmas === card.year || ![`${card.year}-12-25`, `${card.year}-12-26`].includes(clock.day) || clock.hour < 7) return false;
      tx.set(ref, { christmas: card.year }, { merge: true });
      return true;
    });
    if (!send) return;
    tally.christmas += 1;
    tally.pushed += await sendTo(a, tokens, {
      title: 'Merry Christmas', body: 'Something is waiting for you under the tree.', link: `${origin()}/?view=christmas`,
      tag: 'christmas', renotify: '1', reply: '',
    }, 12 * 3600);
  }

  // 1 and 2 January, from midnight: a card is waiting (lib/newYear.js). Never what it says, and not once it's been opened.
  const newYears = await newYearCards(a, now);
  async function newYear({ uid, email, tokens }) {
    const card = newYears.get(email);
    if (!card) return;
    const ref = a.db.collection('dueState').doc(uid);
    const send = await a.db.runTransaction(async (tx) => {
      const state = (await tx.get(ref)).data() || {};
      const clock = clockIn(validZone(state.tz) || FALLBACK_ZONE, now);
      if (state.newYear === card.year || ![`${card.year}-01-01`, `${card.year}-01-02`].includes(clock.day)) return false;
      tx.set(ref, { newYear: card.year }, { merge: true });
      return true;
    });
    if (!send) return;
    tally.newYear += 1;
    tally.pushed += await sendTo(a, tokens, {
      title: 'Happy New Year', body: 'Something is waiting for you.', link: `${origin()}/?view=newyear`,
      tag: 'newyear', renotify: '1', reply: '',
    }, 12 * 3600);
  }

  // a new version of the app went live: told once per version, at any hour, and not if they've
  // already opened it (dueState.version, saved by /api/presence)
  async function updated({ uid, tokens }) {
    if (!LIVE) return;
    const prefs = (await a.db.collection('users').doc(uid).get()).data()?.notify || {};
    if (prefs.updates === false) return;
    const ref = a.db.collection('dueState').doc(uid);
    const send = await a.db.runTransaction(async (tx) => {
      const state = (await tx.get(ref)).data() || {};
      if (state.version === LIVE || state.versionTold === LIVE) return false;
      tx.set(ref, { versionTold: LIVE }, { merge: true });
      return true;
    });
    if (!send) return;
    tally.updates += 1;
    tally.pushed += await sendTo(a, tokens, {
      title: 'Shared To-Do updated', body: 'Tap to get the latest version.', link: `${origin()}/`,
      tag: 'app-update', renotify: '1', reply: '',
    }, 12 * 3600);
  }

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
    const some = everyone.slice(i, i + PARTS);
    const done = await Promise.allSettled([...some.map(remind), ...some.map(christmas), ...some.map(newYear), ...some.map(updated)]);
    for (const r of done) if (r.status === 'rejected') { tally.failed += 1; console.error('due-check:', r.reason?.code || r.reason?.message); }
  }
  return tally;
}
