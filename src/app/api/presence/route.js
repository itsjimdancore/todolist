// Coming and going, from Workspace:
//  · "I've left" (no body, or { state: 'left' }): sent the moment the app is minimized, switched away from, or
//    closed, as a keepalive request the browser finishes even after the page is gone. A Firestore write from the
//    page itself often never leaves a phone that's freezing the app, which left people "online", or last active
//    minutes too early. Marks the caller's own card offline, last active now (the server's time).
//  · "I'm back" ({ state: 'back', since, tz, version }): the app was opened, or came back on screen. After 30 minutes or more
//    away, my partner is told: "Sam is back" in their bell (an activity doc) and on their devices, unless they've
//    turned "My partner is back" off. since: when the app last saw me (the card can already say I'm here by now,
//    since the app saves that too).
import { createHash } from 'node:crypto';
import { admin, caller } from '@/lib/pushAdmin';
import { validZone } from '@/lib/dueReminders';
import { deliverPartner, partnersOf, prefsOfEmail } from '@/lib/pushSend';
import { sinceText } from '@/lib/activityText';

export const runtime = 'nodejs';

const BACK_MS = 30 * 60 * 1000; // away at least this long to count as "back"
const ACTIVE_MS = 6 * 60 * 1000; // a card saying "online" older than this is stale (the app checks in every 5 minutes)
const AGAIN_MS = 10 * 60 * 1000; // at most one "back" per person every 10 minutes

export async function POST(req) {
  const a = await admin();
  if (a.error) return Response.json({ error: a.error }, { status: 503 });
  const me = await caller(a, req);
  const email = (me?.email || '').toLowerCase();
  if (!email) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  let body = {};
  try { body = await req.json(); } catch { /* "I've left" has no body */ }
  const ref = a.db.collection('people').doc(email);
  const card = await ref.get().catch(() => null);

  if (body?.state !== 'back') {
    // only a card that's there already (the app makes it on opening): this never creates one
    if (card?.exists) await ref.update({ online: false, lastSeen: a.FieldValue.serverTimestamp() }).catch(() => {});
    return Response.json({ ok: true });
  }

  // where I am: due reminders arrive in my morning (/api/due-check; dueState/* is server-only)
  // version: the version of the app they have open, so they aren't told about an update they already have
  const tz = validZone(body.tz);
  const version = /^[\w-]{1,64}$/.test(body.version || '') ? String(body.version) : null;
  if (tz || version) {
    await a.db.collection('dueState').doc(me.uid).set({ ...(tz ? { tz } : {}), ...(version ? { version } : {}) }, { merge: true }).catch(() => {});
  }

  // how long was I away? The card, if it still says I'd left (or its "online" is stale); else what the app saw
  const now = Date.now();
  const d = card?.exists ? card.data() : null;
  const seen = d?.lastSeen?.toMillis?.() ?? 0;
  const since = Number(body.since) || 0;
  const away = seen && (d.online === false || now - seen > ACTIVE_MS) ? now - seen
    : since > 0 && since < now ? now - since : 0;
  if (away < BACK_MS) return Response.json({ ok: true, away });

  // once per 10 minutes, however many tabs and devices say so (pushRate/* is server-only)
  const rateRef = a.db.collection('pushRate').doc(createHash('sha1').update(`back|${email}`).digest('hex'));
  const fresh = await a.db.runTransaction(async (tx) => {
    const r = await tx.get(rateRef);
    if (r.exists && now - (r.data().at || 0) < AGAIN_MS) return false;
    tx.set(rateRef, { at: now });
    return true;
  }).catch(() => false);
  if (!fresh) return Response.json({ ok: true, away });

  const name = String(d?.displayName || me.name || email.split('@')[0]).slice(0, 120);
  const first = name.split(' ')[0] || name;
  const origin = new URL(req.url).origin;
  let told = 0;
  for (const to of await partnersOf(a, email)) {
    if ((await prefsOfEmail(a, to)).partnerBack === false) continue;
    // in their bell and on their Notifications page (and a pop-up, if they have the app open)
    await a.db.collection('activity').add({
      to, listId: '', listTitle: '', kind: 'partner-back', text: '', detail: String(away),
      fromName: name, fromEmail: email, seen: false, createdAt: a.FieldValue.serverTimestamp(),
    }).catch(() => {});
    told += await deliverPartner(a, to, 'partnerBack', {
      title: `${first} is back`, body: `Back on the app after ${sinceText(away)}. Say hi!`,
      link: `${origin}/?view=chat`, tag: `partner-${createHash('sha1').update(email).digest('hex').slice(0, 12)}`,
    });
  }
  return Response.json({ ok: true, away, told });
}
