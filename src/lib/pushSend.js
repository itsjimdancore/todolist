// Server only: sends device notifications for notification docs that have just been created and claimed
// (activity/{id} or invites/{id}). Used by /api/push (after a change in the app) and /api/reply (after a reply
// typed into a notification). Each person's Notification settings, rate limit and dead-device clean-up apply.
import { createHash } from 'node:crypto';
import { notifyGroup, pushMessage, wantsPush } from '@/lib/activityText';
import { DEAD_TOKEN } from '@/lib/pushAdmin';
import { makeReplyToken } from '@/lib/replyToken';

const RATE_MS = 10 * 1000; // at most one device notification per sender, per list, per person every 10 seconds

// A chat message: to the other person's devices (if they want chat notifications), with a reply box where the
// system has one. msg: { chatId, to, fromName, text }
export async function deliverChat(a, msg, origin) {
  const tokens = await a.db.collection('pushTokens').where('email', '==', msg.to).get();
  if (tokens.empty) return 0;
  const prefs = new Map();
  const wanted = [];
  for (const t of tokens.docs) {
    const uid = t.data().uid;
    if (!prefs.has(uid)) prefs.set(uid, await a.db.collection('users').doc(uid).get().then((s) => s.data()?.notify || {}).catch(() => ({})));
    if (wantsPush(prefs.get(uid), 'chat')) wanted.push(t.id);
  }
  if (!wanted.length) return 0;
  const name = (msg.fromName || 'Someone').slice(0, 60);
  const text = String(msg.text || '').replace(/\s+/g, ' ').trim();
  const replyToken = makeReplyToken({ email: msg.to, chatId: msg.chatId });
  const res = await a.messaging.sendEachForMulticast({
    tokens: wanted,
    data: {
      title: name, body: text.length > 180 ? `${text.slice(0, 179)}…` : text, link: `${origin}/?chat=1`,
      tag: `chat-${createHash('sha1').update(msg.chatId).digest('hex').slice(0, 12)}`, renotify: '1', reply: '1',
      ...(replyToken ? { replyToken, replyUrl: `${origin}/api/reply`, replyTo: name } : {}),
    },
    webpush: { headers: { Urgency: 'high', TTL: String(24 * 3600) } },
  }).catch(() => null);
  if (!res) return 0;
  await Promise.all(res.responses.map((r, i) =>
    !r.success && DEAD_TOKEN.has(r.error?.code) ? a.db.collection('pushTokens').doc(wanted[i]).delete().catch(() => {}) : null));
  return res.successCount;
}

// the devices of `to` that want chat notifications (calls follow the chat setting)
async function chatDevices(a, to) {
  const tokens = await a.db.collection('pushTokens').where('email', '==', to).get();
  const prefs = new Map();
  const wanted = [];
  for (const t of tokens.docs) {
    const uid = t.data().uid;
    if (!prefs.has(uid)) prefs.set(uid, await a.db.collection('users').doc(uid).get().then((s) => s.data()?.notify || {}).catch(() => ({})));
    if (wantsPush(prefs.get(uid), 'chat')) wanted.push(t.id);
  }
  return wanted;
}
export async function sendTo(a, tokens, data, ttl) {
  if (!tokens.length) return 0;
  const res = await a.messaging.sendEachForMulticast({ tokens, data, webpush: { headers: { Urgency: 'high', TTL: String(ttl) } } }).catch(() => null);
  if (!res) return 0;
  await Promise.all(res.responses.map((r, i) =>
    !r.success && DEAD_TOKEN.has(r.error?.code) ? a.db.collection('pushTokens').doc(tokens[i]).delete().catch(() => {}) : null));
  return res.successCount;
}
const callTag = (callId) => `call-${String(callId).slice(0, 60)}`;

// Someone is calling: ring the other person's devices. It stays on screen until they answer or decline (where the
// system allows), with Answer and Decline buttons. It's only worth delivering while it rings, so it expires
// after 45 seconds. call: { chatId, callId, to, fromName, kind }
export async function deliverCall(a, call, origin) {
  const wanted = await chatDevices(a, call.to);
  const name = (call.fromName || 'Someone').slice(0, 60);
  const declineToken = makeReplyToken({ email: call.to, chatId: call.chatId });
  return sendTo(a, wanted, {
    type: 'call', title: name, body: call.kind === 'video' ? 'Incoming video call' : 'Incoming voice call',
    tag: callTag(call.callId), callId: call.callId, kind: call.kind,
    link: `${origin}/?chat=1&call=${encodeURIComponent(call.callId)}`,
    ...(declineToken ? { declineToken, declineUrl: `${origin}/api/call-decline` } : {}),
  }, 45);
}

// The call stopped ringing (answered, declined, or the caller gave up): take the ringing notification away from
// the called person's devices. missed: put "Missed voice call" in its place.
export async function deliverCallEnd(a, call, origin) {
  const wanted = await chatDevices(a, call.to);
  const name = (call.fromName || 'Someone').slice(0, 60);
  return sendTo(a, wanted, {
    type: 'call-end', tag: callTag(call.callId), title: name, missed: call.missed ? '1' : '',
    body: call.missed ? (call.kind === 'video' ? 'Missed video call' : 'Missed voice call') : '',
    link: `${origin}/?chat=1`,
  }, 120);
}

// a: admin(); items: [{ col, id, doc }]; origin: where the links should open; senderEmail: who caused them
export async function deliver(a, items, origin, senderEmail) {
  let sent = 0;
  // each person's Notification settings (users/{uid}.notify), read once
  const prefs = new Map();
  const prefsOf = async (uid) => {
    if (!prefs.has(uid)) prefs.set(uid, await a.db.collection('users').doc(uid).get().then((s) => s.data()?.notify || {}).catch(() => ({})));
    return prefs.get(uid);
  };
  for (const { col, id, doc } of items) {
    const kind = col === 'invites' ? 'share' : doc.kind;
    const msg = pushMessage(doc, kind);
    if (!msg) continue;
    const tokens = await a.db.collection('pushTokens').where('email', '==', doc.to).get();
    if (tokens.empty) continue;
    // only the devices of people who still want this kind of notification
    const wanted = [];
    for (const t of tokens.docs) if (wantsPush(await prefsOf(t.data().uid), kind)) wanted.push(t.id);
    if (!wanted.length) continue;
    // rate limit (pushRate/* is only used here: the rules give the app no access to it)
    const rateRef = a.db.collection('pushRate').doc(createHash('sha1').update(`${senderEmail}|${doc.listId}|${doc.to}`).digest('hex'));
    const allowed = await a.db.runTransaction(async (tx) => {
      const r = await tx.get(rateRef);
      if (r.exists && Date.now() - (r.data().at || 0) < RATE_MS) return false;
      tx.set(rateRef, { at: Date.now() });
      return true;
    }).catch(() => true);
    if (!allowed) continue;
    const group = notifyGroup(kind);
    // a new or edited comment can be answered: a Reply button (with a text box where the system has one), and
    // tapping it opens the list on its comments with the box ready. The pass lets a reply typed into the
    // notification itself be posted by /api/reply.
    const canReply = kind === 'comment' || kind === 'comment-edit';
    const replyToken = canReply ? makeReplyToken({ email: doc.to, listId: doc.listId, activityId: id }) : null;
    const res = await a.messaging.sendEachForMulticast({
      tokens: wanted,
      // repeated ones of the same type on one list replace each other; only comments alert again
      data: {
        title: msg.title, body: msg.body, link: `${origin}/?list=${doc.listId}${canReply ? '&reply=1' : ''}`,
        tag: `list-${doc.listId}-${group}`, renotify: group === 'comments' || group === 'feedback' ? '1' : '', reply: canReply ? '1' : '',
        ...(replyToken ? { replyToken, replyUrl: `${origin}/api/reply`, replyTo: (doc.fromName || doc.fromEmail || '').slice(0, 60) } : {}),
      },
      webpush: { headers: { Urgency: 'high', TTL: String(24 * 3600) } },
    }).catch(() => null);
    if (!res) continue;
    sent += res.successCount;
    // forget devices that have gone away (app uninstalled, permission withdrawn…)
    await Promise.all(res.responses.map((r, i) =>
      !r.success && DEAD_TOKEN.has(r.error?.code) ? a.db.collection('pushTokens').doc(wanted[i]).delete().catch(() => {}) : null));
  }
  return sent;
}

// ---- my partner: "back on the app" (/api/presence) and "hasn't been on the app" (/api/away-check) ----
// Everyone linked to `email` as partners, either way round: the one they added, and anyone who added them.
export async function partnersOf(a, email) {
  const out = new Set();
  const [mine, theirs] = await Promise.all([
    a.db.collection('partners').where('email', '==', email).get().catch(() => null),
    a.db.collection('partners').where('partnerEmail', '==', email).get().catch(() => null),
  ]);
  mine?.docs.forEach((d) => d.data().partnerEmail && out.add(d.data().partnerEmail));
  theirs?.docs.forEach((d) => d.data().email && out.add(d.data().email));
  out.delete(email);
  return [...out];
}
// Their Notification settings (users/{uid}.notify), found through any of their accounts' docs; {} if none
export async function prefsOfEmail(a, email) {
  const p = await a.db.collection('partners').where('email', '==', email).limit(1).get().catch(() => null);
  let uid = p?.docs[0]?.id;
  if (!uid) {
    const t = await a.db.collection('pushTokens').where('email', '==', email).limit(1).get().catch(() => null);
    uid = t?.docs[0]?.data().uid;
  }
  if (!uid) return {};
  return a.db.collection('users').doc(uid).get().then((s) => s.data()?.notify || {}).catch(() => ({}));
}
// To `to`'s devices, if their setting `key` (partnerBack, partnerAway) is on. data: { title, body, link, tag }
export async function deliverPartner(a, to, key, data) {
  const tokens = await a.db.collection('pushTokens').where('email', '==', to).get().catch(() => null);
  if (!tokens || tokens.empty) return 0;
  const prefs = new Map();
  const wanted = [];
  for (const t of tokens.docs) {
    const uid = t.data().uid;
    if (!prefs.has(uid)) prefs.set(uid, await a.db.collection('users').doc(uid).get().then((s) => s.data()?.notify || {}).catch(() => ({})));
    if (prefs.get(uid)[key] !== false) wanted.push(t.id);
  }
  return sendTo(a, wanted, { renotify: '', reply: '', ...data }, 12 * 3600);
}
