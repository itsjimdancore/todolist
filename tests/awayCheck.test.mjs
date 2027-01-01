// Checks when "My partner has been away" is sent (src/lib/awayCheck.js), with a pretend database and a fixed time:
// nothing real is read, and nobody is notified. Run with:  npm run test:away
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// Node doesn't know the app's short import names ("@/lib/x", "./x" without .js): find the files for it
const SRC = new URL('../src/', import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    let url = null;
    if (name.startsWith('@/')) url = new URL(name.slice(2), SRC);
    else if (name.startsWith('.') && context.parentURL?.startsWith(SRC)) url = new URL(name, context.parentURL);
    if (!url) return next(name, context);
    if (!existsSync(url) && existsSync(new URL(`${url.href}.js`))) url = new URL(`${url.href}.js`);
    return next(url.href, context);
  },
});
process.env.NEXT_PUBLIC_APP_URL = 'https://app.example';
const { runAwayCheck } = await import('../src/lib/awayCheck.js');

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2027, 0, 1, 12);

// Wanjiru watches Sam, who was last on the app `hours` ago. sent: the notifications that would have gone out
function pretend(hours, notify = {}) {
  const last = NOW - hours * HOUR;
  const sent = [];
  const data = {
    partners: { u1: { email: 'wanjiru@test.com', partnerEmail: 'sam@test.com' } },
    people: {
      'sam@test.com': { displayName: 'Sam Lee', online: false, lastSeen: { toMillis: () => last } },
      'wanjiru@test.com': { displayName: 'Wanjiru', online: false, lastSeen: { toMillis: () => NOW - HOUR } },
    },
    users: { u1: { notify } },
    pushTokens: { phone: { uid: 'u1', email: 'wanjiru@test.com' } },
    awayPush: {},
    activity: {},
  };
  const snap = (col, id) => ({ id, exists: !!data[col][id], data: () => data[col][id] });
  const query = (col, match = () => true) => ({
    get: async () => {
      const docs = Object.keys(data[col]).filter((id) => match(data[col][id])).map((id) => snap(col, id));
      return { docs, empty: !docs.length };
    },
    where: (key, _op, value) => query(col, (d) => match(d) && d[key] === value),
    limit: () => query(col, match),
    doc: (id) => ({
      col, id,
      get: async () => snap(col, id),
      create: async (d) => {
        if (data[col][id]) throw new Error('already-exists');
        data[col][id] = d;
      },
    }),
  });
  const a = {
    db: {
      collection: (col) => query(col),
      runTransaction: (work) => work({ get: (ref) => ref.get(), set: (ref, d) => { data[ref.col][ref.id] = d; } }),
    },
    FieldValue: { serverTimestamp: () => 0 },
    messaging: {
      sendEachForMulticast: async (m) => {
        sent.push(m.data);
        return { successCount: m.tokens.length, responses: m.tokens.map(() => ({ success: true })) };
      },
    },
  };
  return { a, sent, bell: () => Object.values(data.activity) };
}

test('away under 48 hours: nothing is sent', async () => {
  const { a, sent, bell } = pretend(47.9);
  const r = await runAwayCheck(a, NOW);
  assert.equal(r.pairs, 2);
  assert.equal(r.notYet, 2);
  assert.equal(sent.length, 0);
  assert.equal(bell().length, 0);
});

test('away just over 48 hours: one notice in the bell and one notification', async () => {
  const { a, sent, bell } = pretend(48.1);
  const r = await runAwayCheck(a, NOW);
  assert.deepEqual([r.away, r.saved, r.pushed], [1, 1, 1]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].title, "Sam hasn't been on the app in a while");
  assert.equal(sent[0].link, 'https://app.example/?view=chat');
  assert.equal(bell().length, 1);
  assert.equal(bell()[0].to, 'wanjiru@test.com');
  assert.equal(bell()[0].kind, 'partner-away');
});

test('checked again within the same 6 hours: no repeat', async () => {
  const { a, sent, bell } = pretend(48.1);
  await runAwayCheck(a, NOW);
  const r = await runAwayCheck(a, NOW + 5 * HOUR);
  assert.equal(r.alreadyDone, 1);
  assert.equal(sent.length, 1);
  assert.equal(bell().length, 1);
});

test('still away 6 hours later: told once more', async () => {
  const { a, sent, bell } = pretend(48.1);
  await runAwayCheck(a, NOW);
  await runAwayCheck(a, NOW + 6 * HOUR);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].title, "Sam still hasn't been on the app");
  assert.equal(bell().length, 2);
});

test('"My partner has been away" turned off: nothing is sent', async () => {
  const { a, sent, bell } = pretend(48.1, { partnerAway: false });
  const r = await runAwayCheck(a, NOW);
  assert.equal(r.turnedOff, 1);
  assert.equal(sent.length, 0);
  assert.equal(bell().length, 0);
});
