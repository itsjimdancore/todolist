// Server only: one round of "My partner has been away" notifications (/api/away-check). For every pair of partners,
// when one hasn't opened the app for more than 48 hours, the other's devices get "Sam hasn't been on the app in a
// while": at 48 hours, then every 6 hours while they stay away (each once), unless "My partner has been away" is off.
// The app shows the same in its bell.
import { createHash } from 'node:crypto';
import { sinceText } from './activityText';
import { origin } from './dueCheck';
import { deliverPartner, prefsOfEmail } from './pushSend';

const AWAY_MS = 48 * 60 * 60 * 1000;
const EVERY_MS = 6 * 60 * 60 * 1000;
const ACTIVE_MS = 6 * 60 * 1000;

// a: admin() · now: the time to check for (ms)
export async function runAwayCheck(a, now = Date.now()) {
  // who watches whom: both ways round for every partners doc
  const docs = await a.db.collection('partners').get();
  const pairs = new Set();
  for (const d of docs.docs) {
    const { email, partnerEmail } = d.data();
    if (!email || !partnerEmail || email === partnerEmail) continue;
    pairs.add(`${email}|${partnerEmail}`);
    pairs.add(`${partnerEmail}|${email}`);
  }

  const cards = new Map();
  // what happened, in counts only (this is logged, so no names or emails)
  const tally = { here: 0, notYet: 0, never: 0, away: 0, saved: 0, pushed: 0, alreadyDone: 0, turnedOff: 0 };
  for (const pair of pairs) {
    const [watcher, away] = pair.split('|');
    if (!cards.has(away)) cards.set(away, await a.db.collection('people').doc(away).get().then((s) => (s.exists ? s.data() : null)).catch(() => null));
    const card = cards.get(away);
    const last = card?.lastSeen?.toMillis?.() ?? 0;
    if (!last) { tally.never += 1; continue; } // never opened the app
    const gap = now - last;
    if (card.online !== false && gap < ACTIVE_MS) { tally.here += 1; continue; }
    if (gap <= AWAY_MS) { tally.notYet += 1; continue; }
    tally.away += 1;
    const slot = Math.floor((gap - AWAY_MS) / EVERY_MS);
    // each 6 hours once (awayPush/* is server-only: the rules give the app no access)
    const ref = a.db.collection('awayPush').doc(createHash('sha1').update(pair).digest('hex'));
    const due = await a.db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const p = s.exists ? s.data() : null;
      if (p && p.last === last && p.slot >= slot) return false;
      tx.set(ref, { last, slot, at: now });
      return true;
    }).catch(() => false);
    if (!due) { tally.alreadyDone += 1; continue; }
    const name = String(card.displayName || away.split('@')[0]).slice(0, 120);
    const first = name.split(' ')[0];
    if ((await prefsOfEmail(a, watcher)).partnerAway === false) { tally.turnedOff += 1; continue; }
    // kept in their bell and on their Notifications page (a fixed id: the same 6 hours can't be saved twice)
    const span = AWAY_MS + slot * EVERY_MS;
    const id = `away-${createHash('sha1').update(`${pair}|${last}|${slot}`).digest('hex')}`;
    const saved = await a.db.collection('activity').doc(id).create({
      to: watcher, listId: '', listTitle: '', kind: 'partner-away', text: String(last), detail: String(span),
      fromName: name, fromEmail: away, seen: false, createdAt: a.FieldValue.serverTimestamp(),
    }).then(() => true).catch(() => false);
    if (saved) tally.saved += 1;
    tally.pushed += await deliverPartner(a, watcher, 'partnerAway', {
      title: slot ? `${first} still hasn't been on the app` : `${first} hasn't been on the app in a while`,
      body: `Last active ${sinceText(gap)} ago. Why not send them a message?`,
      link: `${origin()}/?view=chat`, tag: `away-${createHash('sha1').update(away).digest('hex').slice(0, 12)}`,
    });
  }
  return { pairs: pairs.size, ...tally };
}
