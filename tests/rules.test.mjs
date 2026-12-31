// Checks every access level against firestore.rules using the Firebase emulator.
// Run with:  npm run test:rules   (needs Java 21+ installed)
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  FieldPath, addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, getDocs,
  Timestamp, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';

let env;
const LIST = 'list1';
const people = {
  owner: { uid: 'owner', email: 'owner@test.com' },
  reader: { uid: 'reader', email: 'reader@test.com' },
  commenter: { uid: 'commenter', email: 'commenter@test.com' },
  writer: { uid: 'writer', email: 'writer@test.com' },
  rw: { uid: 'rw', email: 'rw@test.com' },
  stranger: { uid: 'stranger', email: 'stranger@test.com' },
};
const as = (who, verified = true) =>
  env.authenticatedContext(people[who].uid, { email: people[who].email, email_verified: verified }).firestore();

const task = (uid, extra = {}) => ({
  text: 'A task', done: false, archived: false, createdBy: uid, createdByName: uid,
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid, updatedByName: uid, ...extra,
});
const invite = (to) => ({
  to, listId: LIST, listTitle: 'Moving house', fromName: 'Owner', fromEmail: 'owner@test.com',
  permission: 'read', seen: false, createdAt: serverTimestamp(),
});
const stamp = (uid) => ({ updatedAt: serverTimestamp(), updatedBy: uid, updatedByName: uid });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-todo',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'lists', LIST), {
      title: 'Moving house', ownerId: 'owner', ownerEmail: 'owner@test.com', ownerName: 'Owner',
      roles: { 'reader@test.com': 'read', 'commenter@test.com': 'comment', 'writer@test.com': 'write', 'rw@test.com': 'readwrite' },
      memberEmails: ['reader@test.com', 'commenter@test.com', 'writer@test.com', 'rw@test.com'],
      partnerOff: false,
      createdAt: new Date(), updatedAt: new Date(),
    });
    await setDoc(doc(db, 'lists', LIST, 'tasks', 't1'), { ...task('owner'), createdAt: new Date(), updatedAt: new Date() });
    await setDoc(doc(db, 'lists', LIST, 'comments', 'c1'), {
      text: 'hello', userId: 'owner', userName: 'Owner', userEmail: 'owner@test.com', createdAt: new Date(),
    });
  });
});

describe('lists', () => {
  test('anyone signed in can create their own list', async () => {
    await assertSucceeds(addDoc(collection(as('stranger'), 'lists'), {
      title: 'Mine', ownerId: 'stranger', ownerEmail: 'stranger@test.com', ownerName: 'S',
      roles: {}, memberEmails: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });
  test('cannot create a list owned by someone else', async () => {
    await assertFails(addDoc(collection(as('stranger'), 'lists'), {
      title: 'Fake', ownerId: 'owner', ownerEmail: 'owner@test.com', roles: {}, memberEmails: [],
    }));
  });
  for (const who of ['owner', 'reader', 'commenter', 'writer', 'rw']) {
    test(`${who} can open the list`, () => assertSucceeds(getDoc(doc(as(who), 'lists', LIST))));
  }
  test('stranger cannot open the list', () => assertFails(getDoc(doc(as('stranger'), 'lists', LIST))));
  test('member with an unverified email can open the list', () => assertSucceeds(getDoc(doc(as('reader', false), 'lists', LIST))));
  test('unverified member can leave', () =>
    assertSucceeds(updateDoc(doc(as('reader', false), 'lists', LIST), new FieldPath('roles', 'reader@test.com'), deleteField(),
      'memberEmails', arrayRemove('reader@test.com'), 'leftEmails', arrayUnion('reader@test.com'))));
  test('"shared with me" query works', () =>
    assertSucceeds(getDocs(query(collection(as('reader'), 'lists'), where('memberEmails', 'array-contains', 'reader@test.com')))));
  test('"my lists" query works', () =>
    assertSucceeds(getDocs(query(collection(as('owner'), 'lists'), where('ownerId', '==', 'owner')))));
  test('owner shares with more people', () =>
    assertSucceeds(updateDoc(doc(as('owner'), 'lists', LIST), new FieldPath('roles', 'new@test.com'), 'comment',
      'memberEmails', arrayUnion('new@test.com'))));
  test('roles and memberEmails must match', () =>
    assertFails(updateDoc(doc(as('owner'), 'lists', LIST), new FieldPath('roles', 'new@test.com'), 'comment')));
  test('unknown permission rejected', () =>
    assertFails(updateDoc(doc(as('owner'), 'lists', LIST), new FieldPath('roles', 'new@test.com'), 'admin',
      'memberEmails', arrayUnion('new@test.com'))));
  test('owner changes access', () =>
    assertSucceeds(updateDoc(doc(as('owner'), 'lists', LIST), new FieldPath('roles', 'reader@test.com'), 'readwrite')));
  test('member cannot raise their own access', () =>
    assertFails(updateDoc(doc(as('reader'), 'lists', LIST), new FieldPath('roles', 'reader@test.com'), 'readwrite')));
  test('member cannot share with others', () =>
    assertFails(updateDoc(doc(as('rw'), 'lists', LIST), new FieldPath('roles', 'x@test.com'), 'read', 'memberEmails', arrayUnion('x@test.com'))));
  test('member cannot rename', () => assertFails(updateDoc(doc(as('rw'), 'lists', LIST), { title: 'Hacked' })));
  test('member can leave', () =>
    assertSucceeds(updateDoc(doc(as('reader'), 'lists', LIST), new FieldPath('roles', 'reader@test.com'), deleteField(),
      'memberEmails', arrayRemove('reader@test.com'), 'leftEmails', arrayUnion('reader@test.com'))));
  test('member cannot remove someone else', () =>
    assertFails(updateDoc(doc(as('reader'), 'lists', LIST), new FieldPath('roles', 'rw@test.com'), deleteField(),
      'memberEmails', arrayRemove('rw@test.com'))));
  test('leaving must record that you left', () =>
    assertFails(updateDoc(doc(as('reader'), 'lists', LIST), new FieldPath('roles', 'reader@test.com'), deleteField(),
      'memberEmails', arrayRemove('reader@test.com'))));
  test('cannot mark someone else as having left', () =>
    assertFails(updateDoc(doc(as('reader'), 'lists', LIST), new FieldPath('roles', 'reader@test.com'), deleteField(),
      'memberEmails', arrayRemove('reader@test.com'), 'leftEmails', arrayUnion('reader@test.com', 'rw@test.com'))));
  test('owner shares again with someone who left, or clears them', async () => {
    await assertSucceeds(updateDoc(doc(as('reader'), 'lists', LIST), new FieldPath('roles', 'reader@test.com'), deleteField(),
      'memberEmails', arrayRemove('reader@test.com'), 'leftEmails', arrayUnion('reader@test.com')));
    // still listed as left while having access again is rejected
    await assertFails(updateDoc(doc(as('owner'), 'lists', LIST), new FieldPath('roles', 'reader@test.com'), 'read',
      'memberEmails', arrayUnion('reader@test.com')));
    await assertSucceeds(updateDoc(doc(as('owner'), 'lists', LIST), 'leftEmails', arrayRemove('reader@test.com')));
  });
  test('owner can archive and unarchive', async () => {
    await assertSucceeds(updateDoc(doc(as('owner'), 'lists', LIST), { archived: true }));
    await assertSucceeds(updateDoc(doc(as('owner'), 'lists', LIST), { archived: false }));
  });
  test('members cannot archive', () => assertFails(updateDoc(doc(as('rw'), 'lists', LIST), { archived: true })));
  test('archived must be true or false', () => assertFails(updateDoc(doc(as('owner'), 'lists', LIST), { archived: 'yes' })));
  test('only owner can delete the list', async () => {
    await assertFails(deleteDoc(doc(as('rw'), 'lists', LIST)));
    await assertSucceeds(deleteDoc(doc(as('owner'), 'lists', LIST)));
  });
});

describe('tasks', () => {
  for (const who of ['owner', 'reader', 'commenter', 'writer', 'rw']) {
    test(`${who} can read tasks`, () => assertSucceeds(getDocs(collection(as(who), 'lists', LIST, 'tasks'))));
  }
  test('stranger cannot read tasks', () => assertFails(getDocs(collection(as('stranger'), 'lists', LIST, 'tasks'))));

  for (const who of ['reader', 'commenter', 'stranger']) {
    test(`${who} cannot add, edit, complete, archive or delete`, async () => {
      const db = as(who);
      await assertFails(addDoc(collection(db, 'lists', LIST, 'tasks'), task(people[who].uid)));
      await assertFails(updateDoc(doc(db, 'lists', LIST, 'tasks', 't1'), { text: 'x', ...stamp(people[who].uid) }));
      await assertFails(updateDoc(doc(db, 'lists', LIST, 'tasks', 't1'), { done: true, ...stamp(people[who].uid) }));
      await assertFails(updateDoc(doc(db, 'lists', LIST, 'tasks', 't1'), { archived: true, ...stamp(people[who].uid) }));
      await assertFails(deleteDoc(doc(db, 'lists', LIST, 'tasks', 't1')));
    });
  }
  for (const who of ['owner', 'writer', 'rw']) {
    test(`${who} can add (with list timestamp), edit, complete, archive and delete`, async () => {
      const db = as(who);
      const uid = people[who].uid;
      const b = writeBatch(db);
      const ref = doc(collection(db, 'lists', LIST, 'tasks'));
      b.set(ref, task(uid));
      b.update(doc(db, 'lists', LIST), { updatedAt: serverTimestamp() });
      await assertSucceeds(b.commit());
      await assertSucceeds(updateDoc(doc(db, 'lists', LIST, 'tasks', 't1'), { text: 'edited', ...stamp(uid) }));
      await assertSucceeds(updateDoc(doc(db, 'lists', LIST, 'tasks', 't1'), { done: true, ...stamp(uid) }));
      await assertSucceeds(updateDoc(doc(db, 'lists', LIST, 'tasks', 't1'), { archived: true, ...stamp(uid) }));
      await assertSucceeds(deleteDoc(ref));
    });
  }
  test('cannot fake who created a task', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('owner'))));
  test('cannot add unexpected fields', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { hacked: true }))));
  test('can give a task a due date', () =>
    assertSucceeds(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { due: '2026-10-27' }))));
  test('can clear a due date', () =>
    assertSucceeds(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { due: null }))));
  test('can give a task a time', () =>
    assertSucceeds(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { due: '2026-10-27', start: '10:00', mins: 90 }))));
  test('time must be HH:MM', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { due: '2026-10-27', start: '25:00', mins: 60 }))));
  test('length must be 5 minutes to a day', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { due: '2026-10-27', start: '10:00', mins: 5000 }))));
  test('can add notes to a task', () =>
    assertSucceeds(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { notes: 'Call ahead first' }))));
  test('notes must be text of at most 2000 characters', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { notes: 'x'.repeat(2001) }))));
  test('can add a location to a task', () =>
    assertSucceeds(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { location: 'Westlands, Nairobi' }))));
  test('can set the location of an existing task', () =>
    assertSucceeds(updateDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1'), { location: 'Karura Forest', ...stamp('rw') })));
  test('location must be text of at most 200 characters', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { location: 'x'.repeat(201) }))));
  test('can set the steps of what is going to be done', () =>
    assertSucceeds(updateDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1'), { steps: [{ text: 'E bike riding', location: 'Tigoni', url: '' }], ...stamp('rw') })));
  test('steps can be ticked off, dated and rated', () =>
    assertSucceeds(updateDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1'), { steps: [{ text: 'Coffee', location: 'Kaffe Brix', url: '', due: '2026-12-05', done: true, rating: 8 }], ...stamp('rw') })));
  test('a task can happen during a month (and not on a day)', () =>
    assertSucceeds(updateDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1'), { month: '2026-12', due: null, start: null, mins: null, ...stamp('rw') })));
  test('a task can be rated overall out of 10', () =>
    assertSucceeds(updateDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1'), { rating: 9, ...stamp('rw') })));
  test('the overall rating is at most 10', () =>
    assertFails(updateDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1'), { rating: 11, ...stamp('rw') })));
  test('the month must be YYYY-MM', () =>
    assertFails(updateDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1'), { month: '2026-13', ...stamp('rw') })));
  test('at most 20 steps', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { steps: Array.from({ length: 21 }, () => ({ text: 'x', location: '', url: '' })) }))));
  test('reader cannot set a location', () =>
    assertFails(updateDoc(doc(as('reader'), 'lists', LIST, 'tasks', 't1'), { location: 'Somewhere', ...stamp('reader') })));
  test('can add links to a task', () =>
    assertSucceeds(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { links: [{ url: 'https://example.com', title: 'Example' }] }))));
  test('can add a link to an existing task', () =>
    assertSucceeds(updateDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1'), { links: arrayUnion({ url: 'https://example.com', title: '' }), ...stamp('rw') })));
  test('reader cannot add a link', () =>
    assertFails(updateDoc(doc(as('reader'), 'lists', LIST, 'tasks', 't1'), { links: arrayUnion({ url: 'https://example.com', title: '' }), ...stamp('reader') })));
  test('at most 10 links', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'),
      task('writer', { links: Array.from({ length: 11 }, (_, i) => ({ url: `https://example.com/${i}`, title: '' })) }))));
  test('links must be a list', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { links: 'https://example.com' }))));
  test('due date must be YYYY-MM-DD', () =>
    assertFails(addDoc(collection(as('writer'), 'lists', LIST, 'tasks'), task('writer', { due: 'next tuesday' }))));
});

describe('comments', () => {
  const c = (who) => ({ text: 'hi', userId: people[who].uid, userName: who, userEmail: people[who].email, createdAt: serverTimestamp() });
  for (const who of ['owner', 'commenter', 'rw']) {
    test(`${who} can read and post comments`, async () => {
      await assertSucceeds(getDocs(collection(as(who), 'lists', LIST, 'comments')));
      await assertSucceeds(addDoc(collection(as(who), 'lists', LIST, 'comments'), c(who)));
    });
  }
  for (const who of ['reader', 'writer', 'stranger']) {
    test(`${who} cannot read or post comments`, async () => {
      await assertFails(getDocs(collection(as(who), 'lists', LIST, 'comments')));
      await assertFails(addDoc(collection(as(who), 'lists', LIST, 'comments'), c(who)));
    });
  }
  test('cannot post as someone else', () =>
    assertFails(addDoc(collection(as('commenter'), 'lists', LIST, 'comments'), { ...c('commenter'), userId: 'owner' })));
  test('cannot delete someone else\'s comment', () => assertFails(deleteDoc(doc(as('rw'), 'lists', LIST, 'comments', 'c1'))));
  test('owner can delete any comment', () => assertSucceeds(deleteDoc(doc(as('owner'), 'lists', LIST, 'comments', 'c1'))));

  // c1 is the owner's; c2 the commenter's; c3 one the reader wrote back when they could comment
  const seed = (id, who) => env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), 'lists', LIST, 'comments', id), { ...c(who), createdAt: new Date() }));
  const edit = (who, id, extra = {}) =>
    updateDoc(doc(as(who), 'lists', LIST, 'comments', id), { text: 'fixed', editedAt: serverTimestamp(), ...extra });
  test('author can edit their comment', async () => {
    await seed('c2', 'commenter');
    await assertSucceeds(edit('commenter', 'c2'));
  });
  test('owner can edit their own comment', () => assertSucceeds(edit('owner', 'c1')));
  test('cannot edit someone else\'s comment, not even the owner', async () => {
    await seed('c2', 'commenter');
    await assertFails(edit('owner', 'c2'));
    await assertFails(edit('rw', 'c2'));
  });
  test('editing cannot change who wrote it or when', async () => {
    await seed('c2', 'commenter');
    await assertFails(edit('commenter', 'c2', { userId: 'owner' }));
    await assertFails(edit('commenter', 'c2', { createdAt: new Date(0) }));
  });
  test('edited comment must be 1 to 2000 characters', async () => {
    await seed('c2', 'commenter');
    await assertFails(edit('commenter', 'c2', { text: '' }));
    await assertFails(edit('commenter', 'c2', { text: 'x'.repeat(2001) }));
  });
  // ♥ likes: a list of uids; each person adds or removes only themselves
  const like = (who, id, on = true) =>
    updateDoc(doc(as(who), 'lists', LIST, 'comments', id), { likes: on ? arrayUnion(people[who].uid) : arrayRemove(people[who].uid) });
  test('anyone who can comment can like and unlike any comment', async () => {
    await seed('c2', 'commenter');
    await assertSucceeds(like('owner', 'c2'));
    await assertSucceeds(like('rw', 'c2'));
    await assertSucceeds(like('commenter', 'c2')); // your own too
    await assertSucceeds(like('rw', 'c2', false));
  });
  test('people without comment access cannot like', async () => {
    await seed('c2', 'commenter');
    for (const who of ['reader', 'writer', 'stranger']) await assertFails(like(who, 'c2'));
  });
  test('cannot like for someone else, or take away their like', async () => {
    await seed('c2', 'commenter');
    await assertFails(updateDoc(doc(as('rw'), 'lists', LIST, 'comments', 'c2'), { likes: ['owner'] }));
    await assertSucceeds(like('owner', 'c2'));
    await assertFails(updateDoc(doc(as('rw'), 'lists', LIST, 'comments', 'c2'), { likes: arrayRemove('owner') }));
    await assertFails(updateDoc(doc(as('rw'), 'lists', LIST, 'comments', 'c2'), { likes: [] }));
  });
  test('a like cannot be counted twice or carry other changes', async () => {
    await seed('c2', 'commenter');
    await assertSucceeds(like('rw', 'c2'));
    await assertFails(updateDoc(doc(as('rw'), 'lists', LIST, 'comments', 'c2'), { likes: ['rw', 'rw'] }));
    await assertFails(updateDoc(doc(as('owner'), 'lists', LIST, 'comments', 'c2'), { likes: arrayUnion('owner'), text: 'sneaky' }));
  });

  test('edit must be stamped with the time', async () => {
    await seed('c2', 'commenter');
    await assertFails(updateDoc(doc(as('commenter'), 'lists', LIST, 'comments', 'c2'), { text: 'fixed' }));
  });
  test('cannot edit after losing comment access', async () => {
    await seed('c3', 'reader');
    await assertFails(edit('reader', 'c3'));
  });
});

describe('profiles and invitations', () => {
  test('save your own last opened list', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { lastListId: LIST, updatedAt: serverTimestamp() }, { merge: true })));
  test('save your own favourites', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { favorites: arrayUnion(LIST), updatedAt: serverTimestamp() }, { merge: true })));
  test('save your own list order', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { listOrder: [LIST, 'other'], updatedAt: serverTimestamp() }, { merge: true })));
  test('choose your own name', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { name: 'R'.repeat(60), updatedAt: serverTimestamp() }, { merge: true })));
  test('go back to your account name', async () => {
    await assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { name: 'Rae' }, { merge: true }));
    await assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { name: deleteField() }, { merge: true }));
  });
  test('a chosen name is at most 60 characters', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { name: 'R'.repeat(61) }, { merge: true })));
  test('a chosen name must be text', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { name: 42 }, { merge: true })));
  test("cannot choose someone else's name", () =>
    assertFails(setDoc(doc(as('stranger'), 'users', 'reader'), { name: 'Hacked' }, { merge: true })));
  test('save a nickname for your partner', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { nick: { email: 'rw@test.com', name: 'Sunshine' } }, { merge: true })));
  test('a nickname is at most 60 characters', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { nick: { email: 'rw@test.com', name: 'S'.repeat(61) } }, { merge: true })));
  test('a nickname has only an email and a name', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { nick: { email: 'rw@test.com', name: 'Sun', extra: 1 } }, { merge: true })));
  test('list order must be a list', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { listOrder: 'nope' }, { merge: true })));
  test('save your own Spotify player link', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'),
      { spotify: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', updatedAt: serverTimestamp() }, { merge: true })));
  test('Spotify link has a length limit', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { spotify: 'x'.repeat(201) }, { merge: true })));
  test('save your own music', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'),
      { music: [{ type: 'track', id: '11dFghVXANMlKmJXsNCbNl', title: 'A song', image: '', addedAt: 1 }], updatedAt: serverTimestamp() }, { merge: true })));
  test('music must be a list', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { music: 'nope' }, { merge: true })));
  test('music keeps at most 100', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { music: Array.from({ length: 101 }, (_, i) => ({ id: String(i) })) }, { merge: true })));
  test('save your own reminder read state', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { reminders: { read: ['due:l1/t1:2026-10-31'], gone: [] }, updatedAt: serverTimestamp() }, { merge: true })));
  test('reminder state only takes read and gone', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { reminders: { read: [], other: [] } }, { merge: true })));
  test('reminder state keeps at most 300', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { reminders: { read: Array.from({ length: 301 }, (_, i) => String(i)), gone: [] } }, { merge: true })));
  test("cannot change someone else's reminder state", () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'writer'), { reminders: { read: [], gone: [] } }, { merge: true })));
  test('save your own notification settings', () =>
    assertSucceeds(setDoc(doc(as('reader'), 'users', 'reader'), { notify: { due: false, updates: false, feedback: false, comments: false, tasks: true, partnerAway: false, notebooks: false, partnerBack: false }, updatedAt: serverTimestamp() }, { merge: true })));
  test('notification settings only take the known kinds', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { notify: { spam: true } }, { merge: true })));
  test('notification settings are on/off only', () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'reader'), { notify: { tasks: 'yes' } }, { merge: true })));
  test("cannot change someone else's notification settings", () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'writer'), { notify: { tasks: false } }, { merge: true })));
  test("cannot change someone else's music", () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'owner'), { music: [] }, { merge: true })));
  test("cannot change someone else's Spotify link", () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'owner'), { spotify: 'https://open.spotify.com/album/x' }, { merge: true })));
  test("cannot change someone else's favourites", () =>
    assertFails(setDoc(doc(as('reader'), 'users', 'owner'), { favorites: [LIST] }, { merge: true })));
  test('cannot read someone else\'s profile', () => assertFails(getDoc(doc(as('reader'), 'users', 'owner'))));
  test('owner can queue an invite to a member', () =>
    assertSucceeds(addDoc(collection(as('owner'), 'mail'), {
      to: 'reader@test.com', listId: LIST, createdBy: 'owner', message: { subject: 's', html: '<p>h</p>', text: 't' },
    })));
  test('cannot email someone who is not on the list', () =>
    assertFails(addDoc(collection(as('owner'), 'mail'), {
      to: 'stranger@test.com', listId: LIST, createdBy: 'owner', message: { subject: 's', html: 'h', text: 't' },
    })));
  test('owner shares and leaves a notification in one batch', () => {
    const db = as('owner');
    const b = writeBatch(db);
    b.update(doc(db, 'lists', LIST), new FieldPath('roles', 'new@test.com'), 'read', 'memberEmails', arrayUnion('new@test.com'));
    b.set(doc(db, 'invites', `${LIST}_new@test.com`), invite('new@test.com'));
    return assertSucceeds(b.commit());
  });
  test('cannot notify someone the list is not shared with', () =>
    assertFails(setDoc(doc(as('owner'), 'invites', `${LIST}_stranger@test.com`), invite('stranger@test.com'))));
  test('members cannot send notifications', () =>
    assertFails(setDoc(doc(as('rw'), 'invites', `${LIST}_reader@test.com`), { ...invite('reader@test.com'), fromEmail: 'rw@test.com' })));
  test('recipient reads, marks seen and dismisses their notification', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'invites', 'i1'), invite('reader@test.com')));
    const db = as('reader', false);
    await assertSucceeds(getDocs(query(collection(db, 'invites'), where('to', '==', 'reader@test.com'))));
    await assertSucceeds(updateDoc(doc(db, 'invites', 'i1'), { seen: true }));
    await assertSucceeds(updateDoc(doc(db, 'invites', 'i1'), { seen: false })); // mark as unread
    await assertFails(updateDoc(doc(db, 'invites', 'i1'), { seen: 'yes' }));
    await assertFails(updateDoc(doc(db, 'invites', 'i1'), { listTitle: 'Changed' }));
    await assertSucceeds(deleteDoc(doc(db, 'invites', 'i1')));
  });
  test("cannot read someone else's notifications", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'invites', 'i1'), invite('reader@test.com')));
    await assertFails(getDoc(doc(as('rw'), 'invites', 'i1')));
  });
  test('leaving clears your notification in the same batch', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'invites', 'i1'), invite('reader@test.com')));
    const db = as('reader');
    const b = writeBatch(db);
    b.update(doc(db, 'lists', LIST), new FieldPath('roles', 'reader@test.com'), deleteField(), 'memberEmails', arrayRemove('reader@test.com'), 'leftEmails', arrayUnion('reader@test.com'));
    b.delete(doc(db, 'invites', 'i1'));
    await assertSucceeds(b.commit());
  });
  test('members cannot send invitation emails', () =>
    assertFails(addDoc(collection(as('rw'), 'mail'), {
      to: 'reader@test.com', listId: LIST, createdBy: 'rw', message: { subject: 's', html: 'h', text: 't' },
    })));
});

describe('love letters', () => {
  const LETTER = 'letter1';
  const letter = (extra = {}) => ({
    title: 'For you', kind: 'letter', body: 'Dear you', ownerId: 'owner', ownerEmail: 'owner@test.com', ownerName: 'Owner',
    roles: {}, memberEmails: [], leftEmails: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
  });
  // one letter per recipient role, each shared with just that person
  const shareTo = async (who) => env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), 'lists', LETTER), {
      ...letter({ roles: { [people[who].email]: who === 'rw' ? 'readwrite' : who === 'writer' ? 'write' : who === 'commenter' ? 'comment' : 'read' },
        memberEmails: [people[who].email] }),
      createdAt: new Date(), updatedAt: new Date(),
    }));

  test('owner can write a letter', () => assertSucceeds(setDoc(doc(as('owner'), 'lists', 'new'), letter())));
  test('a letter goes to one person only', async () => {
    await shareTo('reader');
    await assertFails(updateDoc(doc(as('owner'), 'lists', LETTER), new FieldPath('roles', 'writer@test.com'), 'write',
      'memberEmails', arrayUnion('writer@test.com')));
  });
  test('owner can share a letter with one person', async () => {
    await setDoc(doc(as('owner'), 'lists', 'new'), letter());
    await assertSucceeds(updateDoc(doc(as('owner'), 'lists', 'new'), new FieldPath('roles', 'reader@test.com'), 'read',
      'memberEmails', arrayUnion('reader@test.com')));
  });
  test('a letter cannot become a list', async () => {
    await shareTo('reader');
    await assertFails(updateDoc(doc(as('owner'), 'lists', LETTER), { kind: 'list' }));
  });
  test('a list cannot become a letter', () => assertFails(updateDoc(doc(as('owner'), 'lists', LIST), { kind: 'letter' })));
  for (const who of ['writer', 'rw']) {
    test(`${who} recipient can edit the letter`, async () => {
      await shareTo(who);
      await assertSucceeds(updateDoc(doc(as(who), 'lists', LETTER), { body: 'Dear you, always', updatedAt: serverTimestamp() }));
    });
  }
  for (const who of ['reader', 'commenter']) {
    test(`${who} recipient can read but not edit the letter`, async () => {
      await shareTo(who);
      await assertSucceeds(getDoc(doc(as(who), 'lists', LETTER)));
      await assertFails(updateDoc(doc(as(who), 'lists', LETTER), { body: 'Changed', updatedAt: serverTimestamp() }));
    });
  }
  test('nobody else can read the letter', async () => {
    await shareTo('reader');
    await assertFails(getDoc(doc(as('writer'), 'lists', LETTER)));
    await assertFails(getDoc(doc(as('stranger'), 'lists', LETTER)));
  });
  test('writers on a to-do list cannot give it a body', () =>
    assertFails(updateDoc(doc(as('writer'), 'lists', LIST), { body: 'hi', updatedAt: serverTimestamp() })));
  test('the letter body has a size limit', async () => {
    await shareTo('rw');
    await assertFails(updateDoc(doc(as('rw'), 'lists', LETTER), { body: 'x'.repeat(20001), updatedAt: serverTimestamp() }));
  });
  test('comment recipient can comment on the letter', async () => {
    await shareTo('commenter');
    await assertSucceeds(addDoc(collection(as('commenter'), 'lists', LETTER, 'comments'),
      { text: 'Aww', userId: 'commenter', userName: 'c', userEmail: 'commenter@test.com', createdAt: serverTimestamp() }));
  });
});

describe('comment notifications', () => {
  const note = (from, to, extra = {}) => ({
    to: people[to].email, listId: LIST, listTitle: 'Moving house', kind: 'comment', text: 'hi',
    fromName: from, fromEmail: people[from].email, seen: false, createdAt: serverTimestamp(), ...extra,
  });
  const send = (from, to, extra) => addDoc(collection(as(from), 'activity'), note(from, to, extra));

  test('commenter can notify the owner and others who see comments', async () => {
    await assertSucceeds(send('commenter', 'owner'));
    await assertSucceeds(send('commenter', 'rw'));
    await assertSucceeds(send('owner', 'commenter', { kind: 'comment-delete' }));
  });
  test('cannot notify people who cannot see the comments', async () => {
    await assertFails(send('commenter', 'reader'));
    await assertFails(send('commenter', 'writer'));
    await assertFails(send('commenter', 'stranger'));
  });
  test('people who cannot comment cannot send them', () => assertFails(send('writer', 'owner')));
  test('feedback, replies and ratings notify the people who see the feedback', async () => {
    await assertSucceeds(send('commenter', 'owner', { kind: 'feedback', detail: 'Pack boxes' }));
    await assertSucceeds(send('owner', 'rw', { kind: 'feedback-reply', detail: 'Pack boxes' }));
    await assertSucceeds(send('commenter', 'owner', { kind: 'rating', text: 'Pack boxes', detail: '8' }));
    await assertFails(send('commenter', 'reader', { kind: 'feedback' }));
    await assertFails(send('writer', 'owner', { kind: 'rating', detail: '8' }));
  });
  test('cannot pretend to be someone else', () =>
    assertFails(addDoc(collection(as('commenter'), 'activity'), { ...note('commenter', 'owner'), fromEmail: 'rw@test.com' })));
  test('cannot notify yourself', () => assertFails(send('commenter', 'commenter')));
  test('unknown kinds are refused', () => assertFails(send('commenter', 'owner', { kind: 'share' })));
  test('only the person it is for can read, mark or remove it', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'activity', 'a1'), { ...note('commenter', 'owner'), createdAt: new Date() });
    });
    await assertSucceeds(getDoc(doc(as('owner'), 'activity', 'a1')));
    await assertFails(getDoc(doc(as('rw'), 'activity', 'a1')));
    await assertFails(updateDoc(doc(as('rw'), 'activity', 'a1'), { seen: true }));
    await assertFails(updateDoc(doc(as('owner'), 'activity', 'a1'), { text: 'changed' }));
    await assertSucceeds(updateDoc(doc(as('owner'), 'activity', 'a1'), { seen: true }));
    await assertFails(deleteDoc(doc(as('commenter'), 'activity', 'a1')));
    await assertSucceeds(deleteDoc(doc(as('owner'), 'activity', 'a1')));
  });
  test('"my notifications" query works', () =>
    assertSucceeds(getDocs(query(collection(as('owner'), 'activity'), where('to', '==', 'owner@test.com')))));
  test('partner away / back notices: made by the server only, then mine to mark or remove', async () => {
    const away = { to: 'owner@test.com', listId: '', listTitle: '', kind: 'partner-away', text: '1700000000000', detail: '172800000',
      fromName: 'Partner', fromEmail: 'rw@test.com', seen: false };
    await assertFails(addDoc(collection(as('rw'), 'activity'), { ...away, createdAt: new Date() }));
    await assertFails(addDoc(collection(as('rw'), 'activity'), { ...away, kind: 'partner-back', createdAt: new Date() }));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'activity', 'away-1'), { ...away, createdAt: new Date() });
    });
    await assertFails(getDoc(doc(as('rw'), 'activity', 'away-1')));
    await assertSucceeds(updateDoc(doc(as('owner'), 'activity', 'away-1'), { seen: true }));
    await assertFails(updateDoc(doc(as('owner'), 'activity', 'away-1'), { detail: '1' }));
    await assertSucceeds(deleteDoc(doc(as('owner'), 'activity', 'away-1')));
  });
});

describe('activity notifications', () => {
  const note = (from, to, kind, extra = {}) => ({
    to: people[to].email, listId: LIST, listTitle: 'Moving house', kind, text: 'Pack boxes', detail: '',
    fromName: from, fromEmail: people[from].email, seen: false, createdAt: serverTimestamp(), ...extra,
  });
  const send = (from, to, kind, extra) => addDoc(collection(as(from), 'activity'), note(from, to, kind, extra));

  test('writers tell everyone on the list about task changes, read-only people too', async () => {
    await assertSucceeds(send('writer', 'reader', 'task-done'));
    await assertSucceeds(send('rw', 'owner', 'task-add', { detail: '2026-11-02' }));
    await assertSucceeds(send('owner', 'commenter', 'task-delete'));
  });
  test('people who cannot write cannot send task notifications', async () => {
    await assertFails(send('reader', 'owner', 'task-done'));
    await assertFails(send('commenter', 'owner', 'task-edit'));
  });
  test('task notifications only go to people on the list', () => assertFails(send('writer', 'stranger', 'task-add')));
  test('only the owner sends list notifications', async () => {
    await assertSucceeds(send('owner', 'reader', 'list-rename', { detail: 'Old name' }));
    await assertSucceeds(send('owner', 'writer', 'access-changed', { detail: 'read' }));
    await assertFails(send('rw', 'reader', 'list-rename'));
    await assertFails(send('writer', 'owner', 'list-delete'));
  });
  test('a member tells the others they left; the owner cannot "leave"', async () => {
    await assertSucceeds(send('reader', 'owner', 'member-left'));
    await assertFails(send('owner', 'reader', 'member-left'));
  });
  test('notification fields are checked', async () => {
    await assertFails(send('writer', 'owner', 'task-add', { detail: 'x'.repeat(201) }));
    await assertFails(send('writer', 'owner', 'task-add', { extra: true }));
    await assertFails(send('writer', 'owner', 'task-add', { letter: 'yes' }));
  });
  test('leaving tells the owner in the same batch', async () => {
    const db = as('reader');
    const b = writeBatch(db);
    b.update(doc(db, 'lists', LIST), new FieldPath('roles', 'reader@test.com'), deleteField(),
      'memberEmails', arrayRemove('reader@test.com'), 'leftEmails', arrayUnion('reader@test.com'));
    b.set(doc(collection(db, 'activity')), note('reader', 'owner', 'member-left'));
    await assertSucceeds(b.commit());
  });
});

describe('device notification tokens', () => {
  const tok = (who, extra = {}) => ({
    uid: people[who].uid, email: people[who].email, device: 'Chrome on Windows',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
  });
  test('you can save and remove this device\'s token', async () => {
    await assertSucceeds(setDoc(doc(as('reader'), 'pushTokens', 'tokenA'), tok('reader')));
    await assertSucceeds(deleteDoc(doc(as('reader'), 'pushTokens', 'tokenA')));
  });
  test('you cannot save a token in someone else\'s name', async () => {
    await assertFails(setDoc(doc(as('reader'), 'pushTokens', 'tokenB'), tok('reader', { email: 'owner@test.com' })));
    await assertFails(setDoc(doc(as('reader'), 'pushTokens', 'tokenB'), tok('reader', { uid: 'owner' })));
    await assertFails(setDoc(doc(as('reader'), 'pushTokens', 'tokenB'), tok('reader', { extra: 1 })));
  });
  test('nobody can read tokens from the app, not even their own', async () => {
    await setDoc(doc(as('reader'), 'pushTokens', 'tokenC'), tok('reader'));
    await assertFails(getDoc(doc(as('reader'), 'pushTokens', 'tokenC')));
    await assertFails(getDocs(collection(as('owner'), 'pushTokens')));
  });
  test('you cannot remove someone else\'s token', async () => {
    await setDoc(doc(as('reader'), 'pushTokens', 'tokenD'), tok('reader'));
    await assertFails(deleteDoc(doc(as('owner'), 'pushTokens', 'tokenD')));
  });
});

describe('my own activity log', () => {
  const entry = (extra = {}) => ({ kind: 'music-add', text: 'Blinding Lights · The Weeknd', detail: '', target: '',
    seen: false, createdAt: serverTimestamp(), ...extra });
  const logOf = (who, uid = people[who].uid) => collection(as(who), 'users', uid, 'log');

  test('I can note, read, mark and remove my own activity', async () => {
    const ref = await addDoc(logOf('reader'), entry());
    await assertSucceeds(getDocs(logOf('reader')));
    await assertSucceeds(updateDoc(ref, { seen: true }));
    await assertSucceeds(deleteDoc(ref));
  });
  test('with a list it is about', () =>
    assertSucceeds(addDoc(logOf('owner'), entry({ kind: 'list-create', listId: LIST, listTitle: 'Moving house', letter: false }))));
  test('nobody else can read or write my activity', async () => {
    await assertFails(getDocs(logOf('owner', 'reader')));
    await assertFails(addDoc(logOf('owner', 'reader'), entry()));
  });
  test('entries are checked', async () => {
    await assertFails(addDoc(logOf('reader'), entry({ text: 'x'.repeat(201) })));
    await assertFails(addDoc(logOf('reader'), entry({ seen: true })));
    await assertFails(addDoc(logOf('reader'), entry({ hacked: 1 })));
    await assertFails(addDoc(logOf('reader'), entry({ kind: '' })));
  });
  test('only "seen" can change afterwards', async () => {
    const ref = await addDoc(logOf('reader'), entry());
    await assertFails(updateDoc(ref, { text: 'changed' }));
  });
});

describe('chat messages', () => {
  const CHAT = 'chat1';
  const msg = (id) => doc(as('writer'), 'chats', CHAT, 'messages', id);
  const seed = (id, hoursAgo, from = 'writer') => env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'chats', CHAT), { members: [people.writer.email, people.reader.email] });
    await setDoc(doc(db, 'chats', CHAT, 'messages', id),
      { from: people[from].email, text: 'hi', createdAt: Timestamp.fromMillis(Date.now() - hoursAgo * 3600000) });
  });
  const edit = (ref) => updateDoc(ref, { text: 'fixed', editedAt: serverTimestamp() });

  test('can edit my message within 3 hours, even once it has been read', async () => {
    await seed('m1', 2.5);
    await assertSucceeds(edit(msg('m1')));
  });
  test('cannot edit my message after 3 hours', async () => {
    await seed('m2', 3.1);
    await assertFails(edit(msg('m2')));
  });
  test('can still delete my message for everyone after 3 hours', async () => {
    await seed('m3', 5);
    await assertSucceeds(updateDoc(msg('m3'), { text: '', deleted: true }));
  });
  test('cannot edit their message', async () => {
    await seed('m4', 0, 'reader');
    await assertFails(edit(msg('m4')));
  });

  describe('voice notes', () => {
    const audio = (over = {}) => ({ data: 'AAAA', mime: 'audio/webm', duration: 3, ...over });
    const voice = (over = {}, audioOver = {}) => ({
      from: people.writer.email, text: '', audio: audio(audioOver), createdAt: serverTimestamp(), ...over,
    });
    const seedVoice = (id) => env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'chats', CHAT), { members: [people.writer.email, people.reader.email] });
      await setDoc(doc(db, 'chats', CHAT, 'messages', id),
        { from: people.writer.email, text: '', audio: audio(), createdAt: Timestamp.fromMillis(Date.now() - 60000) });
    });

    test('can send a voice note (no text, a valid audio map)', async () => {
      await seed('seed', 1);
      await assertSucceeds(setDoc(msg('v1'), voice()));
    });
    test('can answer a message with a voice note', async () => {
      await seed('seed', 1);
      await assertSucceeds(setDoc(msg('v2'), voice({ reply: { id: 'seed', text: 'hi', from: people.reader.email } })));
    });
    test('a message with neither text nor audio is refused', async () => {
      await seed('seed', 1);
      await assertFails(setDoc(msg('v3'), { from: people.writer.email, text: '', createdAt: serverTimestamp() }));
    });
    test('the audio is checked', async () => {
      await seed('seed', 1);
      await assertFails(setDoc(msg('v4'), voice({}, { url: 'https://example.com/a.webm' }))); // an extra key
      await assertFails(setDoc(msg('v5'), voice({}, { duration: 999 })));
      await assertFails(setDoc(msg('v6'), voice({}, { duration: 0 })));
      await assertFails(setDoc(msg('v7'), voice({}, { duration: '3' })));
      await assertFails(setDoc(msg('v8'), voice({}, { data: '' })));
      await assertFails(setDoc(msg('v9'), voice({}, { data: 'a'.repeat(700001) })));
      await assertFails(setDoc(msg('v10'), voice({}, { mime: 'x'.repeat(81) })));
      await assertFails(setDoc(msg('v11'), voice({ audio: 'AAAA' })));
    });
    test('the biggest allowed note still fits', async () => {
      await seed('seed', 1);
      await assertSucceeds(setDoc(msg('v12'), voice({}, { data: 'a'.repeat(700000), duration: 91 })));
    });
    test('cannot send one as someone else', async () => {
      await seed('seed', 1);
      await assertFails(setDoc(msg('v13'), voice({ from: people.reader.email })));
    });
    test('a voice note cannot be edited into text', async () => {
      await seedVoice('v14');
      await assertFails(edit(msg('v14')));
    });
    test('delete for everyone must remove the audio', async () => {
      await seedVoice('v15');
      await assertFails(updateDoc(msg('v15'), { text: '', deleted: true }));
      await assertSucceeds(updateDoc(msg('v15'), { text: '', deleted: true, audio: deleteField() }));
    });
    test('a text message still deletes the way it did', async () => {
      await seed('v16', 1);
      await assertSucceeds(updateDoc(msg('v16'), { text: '', deleted: true, audio: deleteField() }));
    });
  });

  describe('stickers', () => {
    const HASH = 'a'.repeat(64);
    const made = (over = {}) => ({ data: 'UklGRg==', mime: 'image/webp', hash: HASH, ...over });
    const sticker = (s, over = {}) => ({ from: people.writer.email, text: '', sticker: s, createdAt: serverTimestamp(), ...over });
    const seedSticker = (id) => env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'chats', CHAT), { members: [people.writer.email, people.reader.email] });
      await setDoc(doc(db, 'chats', CHAT, 'messages', id),
        { from: people.writer.email, text: '', sticker: made(), createdAt: Timestamp.fromMillis(Date.now() - 60000) });
    });

    test('can send a built-in sticker', async () => {
      await seed('seed', 1);
      await assertSucceeds(setDoc(msg('s1'), sticker({ pack: 'us', id: 'good-morning' })));
    });
    test('can send a made sticker, and answer with one', async () => {
      await seed('seed', 1);
      await assertSucceeds(setDoc(msg('s2'), sticker(made())));
      await assertSucceeds(setDoc(msg('s3'), sticker(made({ mime: 'image/png' }), { reply: { id: 'seed', text: 'hi', from: people.reader.email } })));
    });
    test('the biggest allowed image still fits', async () => {
      await seed('seed', 1);
      await assertSucceeds(setDoc(msg('s4'), sticker(made({ data: 'a'.repeat(80000) }))));
    });
    test('the sticker is checked', async () => {
      await seed('seed', 1);
      await assertFails(setDoc(msg('s5'), sticker(made({ data: 'a'.repeat(80001) })))); // too big
      await assertFails(setDoc(msg('s6'), sticker(made({ mime: 'image/svg+xml' })))); // wrong type
      await assertFails(setDoc(msg('s7'), sticker(made({ mime: 'image/gif' }))));
      await assertFails(setDoc(msg('s8'), sticker(made({ hash: 'nothex' }))));
      await assertFails(setDoc(msg('s9'), sticker(made({ data: '' }))));
      await assertFails(setDoc(msg('s10'), sticker({ pack: 'us', id: 'good-morning', data: 'AAAA' }))); // both shapes
      await assertFails(setDoc(msg('s11'), sticker({ pack: 'us' }))); // half of one
      await assertFails(setDoc(msg('s12'), sticker({ pack: '../x', id: 'a' })));
      await assertFails(setDoc(msg('s13'), sticker('good-morning')));
    });
    test('a sticker comes alone: no text or audio with it', async () => {
      await seed('seed', 1);
      await assertFails(setDoc(msg('s14'), sticker(made(), { text: 'hi' })));
      await assertFails(setDoc(msg('s15'), sticker(made(), { audio: { data: 'AAAA', mime: 'audio/webm', duration: 3 } })));
    });
    test('cannot send one as someone else', async () => {
      await seed('seed', 1);
      await assertFails(setDoc(msg('s16'), sticker(made(), { from: people.reader.email })));
    });
    test('a stranger cannot send one', async () => {
      await seed('seed', 1);
      await assertFails(setDoc(doc(as('stranger'), 'chats', CHAT, 'messages', 's17'),
        { from: people.stranger.email, text: '', sticker: made(), createdAt: serverTimestamp() }));
    });
    test('a sticker cannot be edited into text', async () => {
      await seedSticker('s18');
      await assertFails(edit(msg('s18')));
    });
    test('delete for everyone must remove the image', async () => {
      await seedSticker('s19');
      await assertFails(updateDoc(msg('s19'), { text: '', deleted: true }));
      await assertSucceeds(updateDoc(msg('s19'), { text: '', deleted: true, sticker: deleteField() }));
    });
  });

  describe('the shared notebook', () => {
    const note = (who, id) => doc(as(who), 'chats', CHAT, 'notes', id);
    const page = (who, over = {}) => ({
      title: 'Brunch plan', pages: ['☐ book a table'], ink: 'blue',
      createdBy: people[who].email, createdByName: 'W', createdAt: serverTimestamp(),
      updatedBy: people[who].email, updatedByName: 'W', updatedAt: serverTimestamp(), ...over,
    });
    const seedChat = () => env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'chats', CHAT), { members: [people.writer.email, people.reader.email] }));

    test('either of the two can write a page, read it and keep writing in it', async () => {
      await seedChat();
      await assertSucceeds(setDoc(note('writer', 'n1'), page('writer')));
      await assertSucceeds(getDoc(note('reader', 'n1')));
      await assertSucceeds(updateDoc(note('reader', 'n1'), { pages: ['☑ book a table', 'p2'], ink: 'red',
        updatedBy: people.reader.email, updatedByName: 'R', updatedAt: serverTimestamp() }));
      await assertSucceeds(updateDoc(note('writer', 'n1'), { task: { listId: 'l1', id: 't1' },
        updatedBy: people.writer.email, updatedByName: 'J', updatedAt: serverTimestamp() }));
    });
    test('a stranger cannot read or write in it', async () => {
      await seedChat();
      await assertSucceeds(setDoc(note('writer', 'n2'), page('writer')));
      await assertFails(getDoc(note('stranger', 'n2')));
      await assertFails(setDoc(note('stranger', 'n3'), page('stranger')));
      await assertFails(deleteDoc(note('stranger', 'n2')));
    });
    test('the page is checked', async () => {
      await seedChat();
      await assertFails(setDoc(note('writer', 'n4'), page('writer', { createdBy: people.reader.email }))); // as someone else
      await assertFails(setDoc(note('writer', 'n5'), page('writer', { updatedBy: people.reader.email })));
      await assertFails(setDoc(note('writer', 'n6'), page('writer', { ink: 'green' })));
      await assertFails(setDoc(note('writer', 'n7'), page('writer', { pages: [] })));
      await assertFails(setDoc(note('writer', 'n8'), page('writer', { pages: Array(31).fill('x') })));
      await assertFails(setDoc(note('writer', 'n9'), page('writer', { title: 'a'.repeat(301) })));
      await assertFails(setDoc(note('writer', 'n10'), page('writer', { extra: 1 })));
      await assertFails(setDoc(note('writer', 'n11'), page('writer', { task: { listId: 'l1' } })));
    });
    test('a page can have blocks, a cover and an icon', async () => {
      await seedChat();
      const blocks = [{ id: 'b1', type: 'h2', text: 'Overview' }, { id: 'b2', type: 'todo', text: 'Book it', done: false }];
      await assertSucceeds(setDoc(note('writer', 'nb1'), page('writer', { blocks, cover: 2, icon: 0 })));
      await assertSucceeds(updateDoc(note('reader', 'nb1'), { blocks: deleteField(), cover: deleteField(), icon: deleteField(),
        updatedBy: people.reader.email, updatedByName: 'R', updatedAt: serverTimestamp() }));
      await assertFails(setDoc(note('writer', 'nb2'), page('writer', { blocks: Array(201).fill({ id: 'x', type: 'text', text: '' }) })));
      await assertFails(setDoc(note('writer', 'nb3'), page('writer', { cover: 9 })));
      await assertFails(setDoc(note('writer', 'nb4'), page('writer', { icon: -1 })));
      await assertFails(setDoc(note('writer', 'nb5'), page('writer', { blocks: 'not a list' })));
    });
    test('my own record of pages I opened, starred or took out of Recents is only mine', async () => {
      const visit = (who, as2 = who) => doc(as(as2), 'users', people[who].uid, 'noteVisits', 'n1');
      await assertSucceeds(setDoc(visit('writer'), { chatId: CHAT, at: serverTimestamp(), hidden: false }));
      await assertSucceeds(setDoc(visit('writer'), { chatId: CHAT, fav: true }, { merge: true }));
      await assertSucceeds(getDoc(visit('writer')));
      await assertFails(getDoc(visit('writer', 'reader')));
      await assertFails(setDoc(visit('writer', 'reader'), { chatId: CHAT, fav: true }));
      await assertFails(setDoc(visit('writer'), { chatId: CHAT, fav: 'yes' }));
      await assertFails(setDoc(visit('writer'), { chatId: CHAT, extra: 1 }));
      await assertSucceeds(deleteDoc(visit('writer')));
    });
    test('either of the two can rename a page, move it or change its icon', async () => {
      await seedChat();
      await assertSucceeds(setDoc(note('writer', 'nr1'), page('writer')));
      const stamp2 = { updatedBy: people.reader.email, updatedByName: 'R', updatedAt: serverTimestamp() };
      await assertSucceeds(updateDoc(note('reader', 'nr1'), { title: 'Brunch', ...stamp2 }));
      await assertSucceeds(updateDoc(note('reader', 'nr1'), { book: 'b1', icon: 3, ...stamp2 }));
      await assertSucceeds(updateDoc(note('reader', 'nr1'), { book: deleteField(), icon: deleteField(), ...stamp2 }));
    });
    test('who started it and when stay as they were', async () => {
      await seedChat();
      await assertSucceeds(setDoc(note('writer', 'n12'), page('writer')));
      await assertFails(updateDoc(note('reader', 'n12'), { createdBy: people.reader.email,
        updatedBy: people.reader.email, updatedByName: 'R', updatedAt: serverTimestamp() }));
    });
    test('either can tear a page out', async () => {
      await seedChat();
      await assertSucceeds(setDoc(note('writer', 'n13'), page('writer')));
      await assertSucceeds(deleteDoc(note('reader', 'n13')));
    });
    test('a page can go in a notebook', async () => {
      await seedChat();
      await assertSucceeds(setDoc(note('writer', 'n14'), page('writer', { book: 'b1' })));
      await assertFails(setDoc(note('writer', 'n15'), page('writer', { book: '../x' })));
    });

    const bookRef = (who, id) => doc(as(who), 'chats', CHAT, 'notebooks', id);
    const bookData = (who, over = {}) => ({ title: 'Wedding plans', color: 'rose', createdBy: people[who].email, createdByName: 'W',
      createdAt: serverTimestamp(), updatedBy: people[who].email, updatedByName: 'W', updatedAt: serverTimestamp(), ...over });
    test('either of the two can start a notebook, and throw it away', async () => {
      await seedChat();
      await assertSucceeds(setDoc(bookRef('writer', 'b1'), bookData('writer')));
      await assertSucceeds(getDoc(bookRef('reader', 'b1')));
      await assertSucceeds(deleteDoc(bookRef('reader', 'b1')));
    });
    test('a notebook is checked, and a stranger cannot see or start one', async () => {
      await seedChat();
      await assertFails(setDoc(bookRef('writer', 'b2'), bookData('writer', { title: '' })));
      await assertFails(setDoc(bookRef('writer', 'b3'), bookData('writer', { color: 'black' })));
      await assertFails(setDoc(bookRef('writer', 'main'), bookData('writer'))); // "Our notebook" has no document
      await assertFails(setDoc(bookRef('writer', 'b4'), bookData('writer', { createdBy: people.reader.email })));
      await assertFails(setDoc(bookRef('stranger', 'b5'), bookData('stranger')));
      await assertSucceeds(setDoc(bookRef('writer', 'b6'), bookData('writer')));
      await assertFails(getDoc(bookRef('stranger', 'b6')));
    });

    const logRef = (who, id) => doc(as(who), 'chats', CHAT, 'noteLog', id);
    const entry = (who, over = {}) => ({ kind: 'page-new', book: 'Our notebook', page: 'Brunch plan', who: people[who].email, whoName: 'W', at: serverTimestamp(), ...over });
    test('what each of us did: both can read it, each writes only their own, and nobody changes it', async () => {
      await seedChat();
      await assertSucceeds(setDoc(logRef('writer', 'g1'), entry('writer')));
      await assertSucceeds(getDoc(logRef('reader', 'g1')));
      await assertFails(setDoc(logRef('writer', 'g2'), entry('writer', { who: people.reader.email })));
      await assertFails(setDoc(logRef('writer', 'g3'), entry('writer', { kind: 'hack' })));
      await assertFails(setDoc(logRef('stranger', 'g4'), entry('stranger')));
      await assertFails(getDoc(logRef('stranger', 'g1')));
      await assertFails(updateDoc(logRef('writer', 'g1'), { page: 'changed' }));
      await assertFails(deleteDoc(logRef('reader', 'g1')));
    });
  });

  describe('shared task cards', () => {
    const card = (over = {}) => ({ listId: 'tl1', id: 'tt1', text: 'Book the brunch spot', ...over });
    const taskMsg = (c, over = {}) => ({ from: people.writer.email, text: '', task: c, createdAt: serverTimestamp(), ...over });
    const seedTask = () => env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'chats', CHAT), { members: [people.writer.email, people.reader.email] });
      await setDoc(doc(db, 'lists', 'tl1', 'tasks', 'tt1'), { text: 'Book the brunch spot', done: false });
    });
    const seedCardMsg = (id) => env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'chats', CHAT, 'messages', id),
        { from: people.writer.email, text: '', task: card(), createdAt: Timestamp.fromMillis(Date.now() - 60000) });
    });

    test('can send a card for a task that exists', async () => {
      await seedTask();
      await assertSucceeds(setDoc(msg('k1'), taskMsg(card())));
    });
    test('can answer a message with one', async () => {
      await seed('seed', 1);
      await seedTask();
      await assertSucceeds(setDoc(msg('k2'), taskMsg(card(), { reply: { id: 'seed', text: 'hi', from: people.reader.email } })));
    });
    test('the task has to exist', async () => {
      await seedTask();
      await assertFails(setDoc(msg('k3'), taskMsg(card({ id: 'nope' }))));
      await assertFails(setDoc(msg('k4'), taskMsg(card({ listId: 'other' }))));
    });
    test('the card is checked', async () => {
      await seedTask();
      await assertFails(setDoc(msg('k5'), taskMsg(card({ text: '' }))));
      await assertFails(setDoc(msg('k6'), taskMsg(card({ text: 'a'.repeat(301) }))));
      await assertFails(setDoc(msg('k7'), taskMsg(card({ listId: '../x' }))));
      await assertFails(setDoc(msg('k8'), taskMsg(card({ done: true })))); // an extra key
      await assertFails(setDoc(msg('k9'), taskMsg({ listId: 'tl1', id: 'tt1' }))); // no text
      await assertFails(setDoc(msg('k10'), taskMsg('tt1')));
    });
    test('a card comes alone: no text, sticker or audio with it', async () => {
      await seedTask();
      await assertFails(setDoc(msg('k11'), taskMsg(card(), { text: 'hi' })));
      await assertFails(setDoc(msg('k12'), taskMsg(card(), { sticker: { pack: 'us', id: 'hug' } })));
      await assertFails(setDoc(msg('k13'), taskMsg(card(), { audio: { data: 'AAAA', mime: 'audio/webm', duration: 3 } })));
    });
    test('cannot send one as someone else, and a stranger cannot send one', async () => {
      await seedTask();
      await assertFails(setDoc(msg('k14'), taskMsg(card(), { from: people.reader.email })));
      await assertFails(setDoc(doc(as('stranger'), 'chats', CHAT, 'messages', 'k15'), taskMsg(card(), { from: people.stranger.email })));
    });
    test('a card cannot be edited into text', async () => {
      await seedTask();
      await seedCardMsg('k16');
      await assertFails(edit(msg('k16')));
    });
    test('delete for everyone must remove the card', async () => {
      await seedTask();
      await seedCardMsg('k17');
      await assertFails(updateDoc(msg('k17'), { text: '', deleted: true }));
      await assertSucceeds(updateDoc(msg('k17'), { text: '', deleted: true, task: deleteField() }));
    });
  });
});

describe('calls', () => {
  const CHAT = 'chat1';
  const CALLER = 'writer'; // writer calls reader
  const CALLEE = 'reader';
  const offer = { type: 'offer', sdp: 'v=0 offer' };
  const answer = { type: 'answer', sdp: 'v=0 answer' };
  const call = (who, id = 'c1') => doc(as(who), 'chats', CHAT, 'calls', id);
  const newCall = (over = {}) => ({
    from: people[CALLER].email, to: people[CALLEE].email, kind: 'voice', status: 'ringing', offer, createdAt: serverTimestamp(), ...over,
  });
  const end = (status, who) => ({ status, endedAt: serverTimestamp(), endedBy: people[who].email });
  const cand = (over = {}) => ({ candidate: 'candidate:1 1 udp 2122260223 192.0.2.1 54321 typ host', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'abcd', createdAt: serverTimestamp(), ...over });
  // the chat, and optionally a call already in some state (secsAgo: when it started ringing)
  const seed = (callState = null, secsAgo = 5) => env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'chats', CHAT), { members: [people.reader.email, people.writer.email] });
    if (callState) {
      await setDoc(doc(db, 'chats', CHAT, 'calls', 'c1'), {
        from: people[CALLER].email, to: people[CALLEE].email, kind: 'video', offer,
        createdAt: Timestamp.fromMillis(Date.now() - secsAgo * 1000), ...callState,
      });
    }
  });

  test('a member can start a call to the other member', async () => {
    await seed();
    await assertSucceeds(setDoc(call(CALLER), newCall()));
    await assertSucceeds(setDoc(call(CALLER, 'c2'), newCall({ kind: 'video' })));
  });
  test('a call is checked when it starts', async () => {
    await seed();
    await assertFails(setDoc(call(CALLER), newCall({ from: people[CALLEE].email }))); // as someone else
    await assertFails(setDoc(call(CALLER), newCall({ to: people.stranger.email }))); // not in the chat
    await assertFails(setDoc(call(CALLER), newCall({ to: people[CALLER].email }))); // myself
    await assertFails(setDoc(call(CALLER), newCall({ status: 'accepted' })));
    await assertFails(setDoc(call(CALLER), newCall({ kind: 'screen' })));
    await assertFails(setDoc(call(CALLER), newCall({ offer: { type: 'answer', sdp: 'x' } })));
    await assertFails(setDoc(call(CALLER), newCall({ offer: { type: 'offer', sdp: 'x'.repeat(30001) } })));
    await assertFails(setDoc(call(CALLER), newCall({ answer })));
  });
  test('nobody outside the chat can start, read or answer one', async () => {
    await seed({ status: 'ringing' });
    await assertFails(getDoc(call('stranger')));
    await assertFails(setDoc(call('stranger', 'c9'), newCall({ from: people.stranger.email })));
    await assertFails(updateDoc(call('stranger'), { status: 'accepted', answer, answeredAt: serverTimestamp() }));
  });
  test('both members can read it', async () => {
    await seed({ status: 'ringing' });
    await assertSucceeds(getDoc(call(CALLER)));
    await assertSucceeds(getDoc(call(CALLEE)));
  });
  test('only the person called answers it, within a minute', async () => {
    await seed({ status: 'ringing' });
    await assertFails(updateDoc(call(CALLER), { status: 'accepted', answer, answeredAt: serverTimestamp() }));
    await assertFails(updateDoc(call(CALLEE), { status: 'accepted', answer: offer, answeredAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(call(CALLEE), { status: 'accepted', answer, answeredAt: serverTimestamp() }));
  });
  test('a call that rang over a minute ago can no longer be answered', async () => {
    await seed({ status: 'ringing' }, 70);
    await assertFails(updateDoc(call(CALLEE), { status: 'accepted', answer, answeredAt: serverTimestamp() }));
  });
  test('the person called can decline, or be busy; the caller cannot do that for them', async () => {
    await seed({ status: 'ringing' });
    await assertFails(updateDoc(call(CALLER), end('declined', CALLER)));
    await assertFails(updateDoc(call(CALLEE), end('declined', CALLER))); // endedBy must be me
    await assertSucceeds(updateDoc(call(CALLEE), end('busy', CALLEE)));
  });
  test('the caller can give up while it rings (missed)', async () => {
    await seed({ status: 'ringing' });
    await assertSucceeds(updateDoc(call(CALLER), end('missed', CALLER)));
  });
  test('the person called can mark it missed only after 45 seconds', async () => {
    await seed({ status: 'ringing' }, 10);
    await assertFails(updateDoc(call(CALLEE), end('missed', CALLEE)));
    await seed({ status: 'ringing' }, 50);
    await assertSucceeds(updateDoc(call(CALLEE), end('missed', CALLEE)));
  });
  test('either can hang up an answered call, but not reopen it', async () => {
    await seed({ status: 'accepted', answer });
    await assertFails(updateDoc(call(CALLER), end('missed', CALLER)));
    await assertSucceeds(updateDoc(call(CALLEE), end('ended', CALLEE)));
    await assertFails(updateDoc(call(CALLER), { status: 'accepted' }));
    await assertFails(updateDoc(call(CALLER), end('ended', CALLER)));
  });
  test('reconnecting: the caller sends a new offer, the person called a new answer', async () => {
    await seed({ status: 'accepted', answer });
    await assertSucceeds(updateDoc(call(CALLER), { offer: { type: 'offer', sdp: 'v=0 restart' } }));
    await assertSucceeds(updateDoc(call(CALLEE), { answer: { type: 'answer', sdp: 'v=0 restart' } }));
    await assertFails(updateDoc(call(CALLEE), { offer: { type: 'offer', sdp: 'v=0 x' } }));
    await assertFails(updateDoc(call(CALLER), { answer: { type: 'answer', sdp: 'v=0 x' } }));
  });
  test('only the caller marks it logged, once it is over', async () => {
    await seed({ status: 'accepted', answer });
    await assertFails(updateDoc(call(CALLER), { logged: true }));
    await seed({ status: 'ended', answer });
    await assertFails(updateDoc(call(CALLEE), { logged: true }));
    await assertSucceeds(updateDoc(call(CALLER), { logged: true }));
  });
  test('calls are never deleted', async () => {
    await seed({ status: 'ended' });
    await assertFails(deleteDoc(call(CALLER)));
  });

  describe('network routes', () => {
    const route = (who, side, id = 'r1') => doc(as(who), 'chats', CHAT, 'calls', 'c1', side, id);
    test('each side writes only its own, and both read them', async () => {
      await seed({ status: 'ringing' });
      await assertSucceeds(setDoc(route(CALLER, 'callerCandidates'), cand()));
      await assertSucceeds(setDoc(route(CALLEE, 'calleeCandidates'), cand({ sdpMid: null, sdpMLineIndex: null })));
      await assertFails(setDoc(route(CALLEE, 'callerCandidates', 'r2'), cand()));
      await assertFails(setDoc(route(CALLER, 'calleeCandidates', 'r2'), cand()));
      await assertSucceeds(getDocs(collection(as(CALLEE), 'chats', CHAT, 'calls', 'c1', 'callerCandidates')));
      await assertFails(getDocs(collection(as('stranger'), 'chats', CHAT, 'calls', 'c1', 'callerCandidates')));
    });
    test('a route is checked', async () => {
      await seed({ status: 'ringing' });
      await assertFails(setDoc(route(CALLER, 'callerCandidates'), cand({ candidate: 'x'.repeat(1001) })));
      await assertFails(setDoc(route(CALLER, 'callerCandidates'), cand({ extra: 1 })));
      await assertFails(setDoc(route(CALLER, 'callerCandidates'), cand({ sdpMLineIndex: 'zero' })));
    });
    test('none are added once the call is over, and either side clears them', async () => {
      await seed({ status: 'ended' });
      await assertFails(setDoc(route(CALLER, 'callerCandidates', 'r3'), cand()));
      await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'chats', CHAT, 'calls', 'c1', 'callerCandidates', 'r4'), { candidate: 'c' }));
      await assertSucceeds(deleteDoc(route(CALLEE, 'callerCandidates', 'r4')));
    });
  });

  describe('the call in the chat', () => {
    const msg = (who, id) => doc(as(who), 'chats', CHAT, 'messages', id);
    const log = (who, over = {}, callOver = {}) => ({
      from: people[who].email, text: '', createdAt: serverTimestamp(),
      call: { callId: 'c1', kind: 'video', status: 'ended', duration: 252, ...callOver }, ...over,
    });
    test('the caller puts it in the chat', async () => {
      await seed({ status: 'ended' });
      await assertSucceeds(setDoc(msg(CALLER, 'l1'), log(CALLER)));
      await assertSucceeds(setDoc(msg(CALLER, 'l2'), log(CALLER, {}, { status: 'missed', duration: 0 })));
      await assertSucceeds(setDoc(msg(CALLER, 'l2b'), log(CALLER, {}, { status: 'failed', duration: 0 })));
    });
    test('the person called cannot, nor for a call that does not exist', async () => {
      await seed({ status: 'ended' });
      await assertFails(setDoc(msg(CALLEE, 'l3'), log(CALLEE)));
      await assertFails(setDoc(msg(CALLER, 'l4'), log(CALLER, {}, { callId: 'nope' })));
    });
    test('the line is checked', async () => {
      await seed({ status: 'ended' });
      await assertFails(setDoc(msg(CALLER, 'l5'), log(CALLER, {}, { duration: 21601 })));
      await assertFails(setDoc(msg(CALLER, 'l6'), log(CALLER, {}, { status: 'ringing' })));
      await assertFails(setDoc(msg(CALLER, 'l7'), log(CALLER, { text: 'hi' })));
      await assertFails(setDoc(msg(CALLER, 'l8'), log(CALLER, {}, { extra: 1 })));
    });
    test('it cannot be edited, and deleting it for everyone removes it', async () => {
      await seed({ status: 'ended' });
      await setDoc(msg(CALLER, 'l9'), log(CALLER));
      await assertFails(updateDoc(msg(CALLER, 'l9'), { text: 'changed', editedAt: serverTimestamp() }));
      await assertFails(updateDoc(msg(CALLER, 'l9'), { text: '', deleted: true }));
      await assertSucceeds(updateDoc(msg(CALLER, 'l9'), { text: '', deleted: true, call: deleteField() }));
    });
  });
});

describe('saved stickers', () => {
  const HASH = 'b'.repeat(64);
  const mine = (who, key) => doc(as(who), 'users', people[who].uid, 'stickers', key);

  test('I can save, read, star and remove my own', async () => {
    await assertSucceeds(setDoc(mine('reader', HASH), { data: 'UklGRg==', mime: 'image/webp', lastUsedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(mine('reader', 'us-good-morning'), { pack: 'us', id: 'good-morning', lastUsedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(mine('reader', HASH), { fav: true, favAt: serverTimestamp() }));
    await assertSucceeds(getDoc(mine('reader', HASH)));
    await assertSucceeds(getDocs(collection(as('reader'), 'users', people.reader.uid, 'stickers')));
    await assertSucceeds(deleteDoc(mine('reader', HASH)));
  });
  test('saving the way the app does: merged, and unstarring drops favAt', async () => {
    const s = { pack: 'us', id: 'hug' };
    await assertSucceeds(setDoc(mine('reader', 'us-hug'), { ...s, lastUsedAt: serverTimestamp() }, { merge: true }));
    await assertSucceeds(setDoc(mine('reader', 'us-hug'), { ...s, fav: true, favAt: serverTimestamp() }, { merge: true }));
    await assertSucceeds(setDoc(mine('reader', 'us-hug'), { ...s, fav: false, favAt: deleteField() }, { merge: true }));
    await assertFails(setDoc(mine('reader', 'us-hug'), { data: 'AAAA', mime: 'image/webp' }, { merge: true })); // both shapes
  });
  test('nobody else can read or write mine', async () => {
    await setDoc(mine('reader', HASH), { data: 'UklGRg==', mime: 'image/webp' });
    await assertFails(getDoc(doc(as('writer'), 'users', people.reader.uid, 'stickers', HASH)));
    await assertFails(getDocs(collection(as('writer'), 'users', people.reader.uid, 'stickers')));
    await assertFails(setDoc(doc(as('writer'), 'users', people.reader.uid, 'stickers', 'c'.repeat(64)), { data: 'AAAA', mime: 'image/webp' }));
    await assertFails(deleteDoc(doc(as('writer'), 'users', people.reader.uid, 'stickers', HASH)));
  });
  test('a saved sticker is checked', async () => {
    await assertFails(setDoc(mine('reader', 'us-other'), { pack: 'us', id: 'good-morning' })); // key must be pack-id
    await assertFails(setDoc(mine('reader', 'not-a-hash'), { data: 'AAAA', mime: 'image/webp' })); // key must be the hash
    await assertFails(setDoc(mine('reader', HASH), { data: 'a'.repeat(80001), mime: 'image/webp' }));
    await assertFails(setDoc(mine('reader', HASH), { data: 'AAAA', mime: 'image/svg+xml' }));
    await assertFails(setDoc(mine('reader', HASH), { data: 'AAAA', mime: 'image/webp', fav: 'yes' }));
    await assertFails(setDoc(mine('reader', HASH), { data: 'AAAA', mime: 'image/webp', note: 'extra' }));
  });
});

describe('partners', () => {
  const LETTER = 'letter1';
  const me = (who) => people[who];
  const name = (who, partner) => ({ email: me(who).email, name: who, partnerEmail: me(partner).email, createdAt: serverTimestamp() });
  // who adds partner (as they would in the app)
  const add = (who, partner) => setDoc(doc(as(who), 'partners', me(who).uid), name(who, partner));
  const seedLetter = () => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'lists', LETTER), {
    title: 'To you', kind: 'letter', body: 'Dear', ownerId: 'owner', ownerEmail: 'owner@test.com', ownerName: 'Owner',
    roles: {}, memberEmails: [], partnerOff: false, createdAt: new Date(), updatedAt: new Date(),
  }));
  const seedTheirs = () => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'lists', 'theirs'), {
    title: 'Garden', ownerId: 'stranger', ownerEmail: 'stranger@test.com', ownerName: 'S',
    roles: {}, memberEmails: [], partnerOff: false, createdAt: new Date(), updatedAt: new Date(),
  }));
  const ownersLists = (who) => getDocs(query(collection(as(who), 'lists'), where('ownerId', '==', 'owner')));

  test('before being added, nothing is shared', async () => {
    await assertFails(ownersLists('stranger'));
    await assertFails(getDoc(doc(as('stranger'), 'lists', LIST, 'tasks', 't1')));
  });
  test('adding a partner shares every list and letter with them at once', async () => {
    await seedLetter();
    await assertSucceeds(add('owner', 'stranger'));
    const s = await assertSucceeds(ownersLists('stranger'));
    assert.equal(s.size, 2);
    await assertSucceeds(getDocs(collection(as('stranger'), 'lists', LIST, 'tasks')));
    await assertSucceeds(getDocs(collection(as('stranger'), 'lists', LIST, 'comments')));
  });
  test('the person added can see who added them', async () => {
    await add('owner', 'stranger');
    const s = await assertSucceeds(getDocs(query(collection(as('stranger'), 'partners'), where('partnerEmail', '==', 'stranger@test.com'))));
    assert.equal(s.size, 1);
  });
  test('nobody else can see it', async () => {
    await add('owner', 'stranger');
    await assertFails(getDoc(doc(as('reader'), 'partners', 'owner')));
  });
  test('cannot add a partner for someone else', () =>
    assertFails(setDoc(doc(as('stranger'), 'partners', 'owner'), name('stranger', 'owner'))));
  test('cannot add yourself', () =>
    assertFails(setDoc(doc(as('owner'), 'partners', 'owner'), { ...name('owner', 'stranger'), partnerEmail: 'owner@test.com' })));

  test('a partner can add, change and delete tasks, comment, and write in letters', async () => {
    await seedLetter();
    await add('owner', 'stranger');
    const db = as('stranger');
    await assertSucceeds(addDoc(collection(db, 'lists', LIST, 'tasks'), task('stranger')));
    await assertSucceeds(updateDoc(doc(db, 'lists', LIST, 'tasks', 't1'), { done: true, ...stamp('stranger') }));
    await assertSucceeds(addDoc(collection(db, 'lists', LIST, 'comments'),
      { text: 'Me too', userId: 'stranger', userName: 's', userEmail: 'stranger@test.com', createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, 'lists', LETTER), { body: 'Dear you', updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(db, 'lists', LIST, 'tasks', 't1')));
  });
  test('a partner cannot delete, rename or archive the list', async () => {
    await add('owner', 'stranger');
    const db = as('stranger');
    await assertFails(deleteDoc(doc(db, 'lists', LIST)));
    await assertFails(updateDoc(doc(db, 'lists', LIST), { title: 'Mine now', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'lists', LIST), { archived: true, updatedAt: serverTimestamp() }));
  });
  test('a partner sees the music and activity of whoever added them', async () => {
    await add('owner', 'stranger');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'owner'), { music: [] });
      await setDoc(doc(ctx.firestore(), 'users', 'owner', 'log', 'l1'), { kind: 'task-done', seen: false, createdAt: new Date() });
    });
    await assertSucceeds(getDoc(doc(as('stranger'), 'users', 'owner')));
    await assertSucceeds(getDocs(collection(as('stranger'), 'users', 'owner', 'log')));
    await assertFails(updateDoc(doc(as('stranger'), 'users', 'owner', 'log', 'l1'), { seen: true }));
  });
  test('a new list tells my partner it was shared with them automatically (nobody else)', async () => {
    const created = (to) => addDoc(collection(as('owner'), 'activity'), {
      to: people[to].email, listId: LIST, listTitle: 'Moving house', kind: 'list-create', text: '', detail: '',
      fromName: 'owner', fromEmail: 'owner@test.com', seen: false, createdAt: serverTimestamp(),
    });
    await assertFails(created('stranger')); // not my partner yet
    await add('owner', 'stranger');
    await assertSucceeds(created('stranger'));
    await assertFails(addDoc(collection(as('writer'), 'activity'), {
      to: 'stranger@test.com', listId: LIST, listTitle: 'Moving house', kind: 'list-create', text: '', detail: '',
      fromName: 'writer', fromEmail: 'writer@test.com', seen: false, createdAt: serverTimestamp(),
    })); // only the owner says they made it
  });
  test('adding someone does not open their things to me, until they add me back', async () => {
    await seedTheirs();
    await add('owner', 'stranger');
    await assertFails(getDoc(doc(as('owner'), 'lists', 'theirs')));
    await assertSucceeds(add('stranger', 'owner'));
    await assertSucceeds(getDoc(doc(as('owner'), 'lists', 'theirs')));
  });
  test('taking my partner off one list hides just that one, and adding them back returns it', async () => {
    await seedLetter();
    await add('owner', 'stranger');
    await assertSucceeds(updateDoc(doc(as('owner'), 'lists', LIST), { partnerOff: true }));
    await assertSucceeds(ownersLists('stranger')); // still works (the app leaves that list out)
    await assertSucceeds(getDocs(collection(as('stranger'), 'lists', LETTER, 'comments'))); // the letter is still theirs
    await assertFails(getDocs(collection(as('stranger'), 'lists', LIST, 'tasks')));
    await assertFails(addDoc(collection(as('stranger'), 'lists', LIST, 'tasks'), task('stranger')));
    await assertFails(updateDoc(doc(as('stranger'), 'lists', LIST), { partnerOff: false })); // only the owner
    // the owner tells them, and can still reach them about this list
    await assertSucceeds(addDoc(collection(as('owner'), 'activity'), {
      to: 'stranger@test.com', listId: LIST, listTitle: 'Moving house', kind: 'access-removed', text: '', detail: 'partner',
      fromName: 'owner', fromEmail: 'owner@test.com', seen: false, createdAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(as('owner'), 'lists', LIST), { partnerOff: false }));
    assert.equal((await assertSucceeds(ownersLists('stranger'))).size, 2);
    await assertSucceeds(getDocs(collection(as('stranger'), 'lists', LIST, 'tasks')));
    await assertFails(updateDoc(doc(as('owner'), 'lists', LIST), { partnerOff: 'no' }));
  });
  test('removing a partner stops it straight away', async () => {
    await add('owner', 'stranger');
    await assertSucceeds(deleteDoc(doc(as('owner'), 'partners', 'owner')));
    await assertFails(ownersLists('stranger'));
  });
  test('the person added can stop seeing it', async () => {
    await add('owner', 'stranger');
    await assertSucceeds(deleteDoc(doc(as('stranger'), 'partners', 'owner')));
    await assertFails(ownersLists('stranger'));
  });
  test('adding someone else takes it away from the first', async () => {
    await add('owner', 'stranger');
    await assertSucceeds(add('owner', 'reader'));
    await assertFails(ownersLists('stranger'));
  });
  test('the owner can tell their partner about a change', async () => {
    await add('owner', 'stranger');
    await assertSucceeds(addDoc(collection(as('owner'), 'activity'), {
      to: 'stranger@test.com', listId: LIST, listTitle: 'Moving house', kind: 'task-done', text: 'A task', detail: '',
      fromName: 'Owner', fromEmail: 'owner@test.com', seen: false, createdAt: serverTimestamp(),
    }));
  });
});

describe('task feedback', () => {
  const fbCol = (db, list = LIST, t = 't1') => collection(db, 'lists', list, 'tasks', t, 'feedback');
  const fb = (who, extra = {}) => ({
    text: 'Loved it', rating: 8, userId: people[who].uid, userName: who, userEmail: people[who].email,
    createdAt: serverTimestamp(), ...extra,
  });
  beforeEach(() => env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'lists', LIST, 'tasks', 't1', 'feedback', 'f1'), { ...fb('commenter'), createdAt: new Date() });
    // another list, rw's own, to move the task into
    await setDoc(doc(db, 'lists', 'list2'), {
      title: 'Other', ownerId: 'rw', ownerEmail: 'rw@test.com', ownerName: 'RW', roles: {}, memberEmails: [],
      createdAt: new Date(), updatedAt: new Date(),
    });
  }));

  for (const who of ['owner', 'commenter', 'rw']) {
    test(`${who} can read and post feedback`, async () => {
      await assertSucceeds(getDocs(fbCol(as(who))));
      await assertSucceeds(addDoc(fbCol(as(who)), fb(who)));
    });
  }
  for (const who of ['reader', 'writer', 'stranger']) {
    test(`${who} cannot read or post feedback`, async () => {
      await assertFails(getDocs(fbCol(as(who))));
      await assertFails(addDoc(fbCol(as(who)), fb(who)));
    });
  }
  test('a rating alone, or words alone, is fine', async () => {
    await assertSucceeds(addDoc(fbCol(as('commenter')), fb('commenter', { text: '' })));
    await assertSucceeds(addDoc(fbCol(as('commenter')), fb('commenter', { rating: 0 })));
  });
  test('neither a rating nor words is rejected', () =>
    assertFails(addDoc(fbCol(as('commenter')), fb('commenter', { text: '', rating: 0 }))));
  test('rating must be 0 to 10', () => assertFails(addDoc(fbCol(as('commenter')), fb('commenter', { rating: 11 }))));
  test('cannot post as someone else', () => assertFails(addDoc(fbCol(as('commenter')), fb('owner'))));
  test('cannot post on a task that is not there', () =>
    assertFails(addDoc(fbCol(as('commenter'), LIST, 'nope'), fb('commenter'))));
  test('can reply with words', () =>
    assertSucceeds(addDoc(fbCol(as('owner')), fb('owner', { rating: 0, text: 'Glad!', replyTo: 'f1' }))));
  test('a reply has no rating', () =>
    assertFails(addDoc(fbCol(as('owner')), fb('owner', { rating: 5, text: 'Glad!', replyTo: 'f1' }))));
  test('delete your own feedback, not someone else’s', async () => {
    await assertFails(deleteDoc(doc(as('rw'), 'lists', LIST, 'tasks', 't1', 'feedback', 'f1')));
    await assertSucceeds(deleteDoc(doc(as('commenter'), 'lists', LIST, 'tasks', 't1', 'feedback', 'f1')));
  });
  test('the owner can delete anyone’s feedback', () =>
    assertSucceeds(deleteDoc(doc(as('owner'), 'lists', LIST, 'tasks', 't1', 'feedback', 'f1'))));

  test('moving a task to another list copies its feedback unchanged, then the old copy can go', async () => {
    const db = as('rw');
    await assertSucceeds(setDoc(doc(db, 'lists', 'list2', 'tasks', 't1'), task('rw')));
    const original = (await getDoc(doc(db, 'lists', LIST, 'tasks', 't1', 'feedback', 'f1'))).data();
    // a changed copy is refused; the same words and rating by the same person are fine
    await assertFails(setDoc(doc(db, 'lists', 'list2', 'tasks', 't1', 'feedback', 'f1'), { ...original, text: 'Hated it', movedFrom: LIST }));
    await assertSucceeds(setDoc(doc(db, 'lists', 'list2', 'tasks', 't1', 'feedback', 'f1'), { ...original, movedFrom: LIST }));
    // the old feedback can't be cleared while the task is still there, only once it has gone
    await assertFails(deleteDoc(doc(db, 'lists', LIST, 'tasks', 't1', 'feedback', 'f1')));
    await assertSucceeds(deleteDoc(doc(db, 'lists', LIST, 'tasks', 't1')));
    await assertSucceeds(deleteDoc(doc(db, 'lists', LIST, 'tasks', 't1', 'feedback', 'f1')));
  });
  test('cannot copy in feedback that does not exist', () =>
    assertFails(setDoc(doc(as('rw'), 'lists', 'list2', 'tasks', 't1', 'feedback', 'zzz'), { ...fb('owner'), movedFrom: LIST })));
  test('deleting a task and its feedback together works for a writer', async () => {
    const db = as('rw');
    const b = writeBatch(db);
    b.delete(doc(db, 'lists', LIST, 'tasks', 't1'));
    b.delete(doc(db, 'lists', LIST, 'tasks', 't1', 'feedback', 'f1'));
    await assertSucceeds(b.commit());
  });
});

describe('task alarms', () => {
  const KEY = `${LIST}__t1`;
  const mine = (who, key = KEY) => doc(as(who), 'users', people[who].uid, 'alarms', key);
  const alarm = (extra = {}) => ({ listId: LIST, taskId: 't1', stopped: '', snooze: null, updatedAt: serverTimestamp(), ...extra });

  test('I can turn one on, snooze it, stop it and turn it off (a read-only member too)', async () => {
    await assertSucceeds(setDoc(mine('reader'), alarm()));
    await assertSucceeds(setDoc(mine('reader'), alarm({ stopped: '2026-12-04T09:30', snooze: Date.now() + 600000 })));
    await assertSucceeds(setDoc(mine('reader'), alarm({ stopped: '2026-12-04T09:30', snooze: null })));
    await assertSucceeds(getDocs(collection(as('reader'), 'users', people.reader.uid, 'alarms')));
    await assertSucceeds(deleteDoc(mine('reader')));
  });
  test('nobody else can read or write mine', async () => {
    await setDoc(mine('reader'), alarm());
    await assertFails(getDoc(doc(as('writer'), 'users', people.reader.uid, 'alarms', KEY)));
    await assertFails(getDocs(collection(as('writer'), 'users', people.reader.uid, 'alarms')));
    await assertFails(setDoc(doc(as('writer'), 'users', people.reader.uid, 'alarms', KEY), alarm()));
    await assertFails(deleteDoc(doc(as('writer'), 'users', people.reader.uid, 'alarms', KEY)));
  });
  test('an alarm is checked', async () => {
    await assertFails(setDoc(mine('reader', 'other__t1'), alarm())); // key must be listId__taskId
    await assertFails(setDoc(mine('reader'), alarm({ snooze: 'soon' })));
    await assertFails(setDoc(mine('reader'), alarm({ stopped: 'x'.repeat(17) })));
    await assertFails(setDoc(mine('reader'), alarm({ note: 'extra' })));
    await assertFails(setDoc(mine('reader'), { taskId: 't1' }));
  });
});

describe('christmas cards', () => {
  const Y = new Date().getFullYear();
  const id = (who, y = Y) => `${y}_${people[who].uid}`;
  const at = (who, from = 'owner', y = Y) => doc(as(who), 'christmas', id(from, y));
  const card = (extra = {}) => ({
    from: 'owner@test.com', fromName: 'Owner', to: 'stranger@test.com', toName: 'Love', message: 'Merry Christmas', sign: 'Me',
    year: Y, openAt: new Date(Y, 11, 25), openedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
  });
  const seed = (openAt, extra = {}) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'christmas', id('owner')),
    { ...card(), createdAt: new Date(), updatedAt: new Date(), openAt, ...extra }));
  const later = () => new Date(Date.now() + 3600000);
  const earlier = () => new Date(Date.now() - 3600000);
  beforeEach(() => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'partners', 'owner'),
    { email: 'owner@test.com', name: 'O', partnerEmail: 'stranger@test.com', createdAt: new Date() })));

  test('I can write, change and remove one to my partner', async () => {
    await assertSucceeds(getDoc(at('owner'))); // none yet
    await assertSucceeds(setDoc(at('owner'), card()));
    await assertSucceeds(updateDoc(at('owner'), { message: 'Better words', updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(at('owner')));
  });
  test('only to my partner, as myself, opening at Christmas', async () => {
    await assertFails(setDoc(at('owner'), card({ to: 'reader@test.com' })));
    await assertFails(setDoc(at('owner'), card({ from: 'rw@test.com' })));
    await assertFails(setDoc(at('owner'), card({ openAt: new Date(Y, 11, 1) })));
    await assertFails(setDoc(at('owner'), card({ message: 'x'.repeat(1501) })));
    await assertFails(setDoc(at('owner'), card({ year: Y + 1 })));
    await assertFails(setDoc(at('stranger'), card()));
    await assertFails(setDoc(at('stranger', 'stranger'), card({ from: 'stranger@test.com', to: 'owner@test.com' }))); // hasn't named a partner
  });
  test("they can't read it, or tell there is one, before it opens", async () => {
    await assertFails(getDoc(at('stranger')));
    await seed(later());
    await assertFails(getDoc(at('stranger')));
    await assertFails(getDocs(query(collection(as('stranger'), 'christmas'), where('to', '==', 'stranger@test.com'))));
    await assertFails(updateDoc(at('stranger'), { openedAt: serverTimestamp() }));
  });
  test('once it opens they can read it and mark it opened, once, and nothing else', async () => {
    await seed(earlier());
    await assertSucceeds(getDoc(at('stranger')));
    await assertFails(updateDoc(at('stranger'), { message: 'changed' }));
    await assertSucceeds(updateDoc(at('stranger'), { openedAt: serverTimestamp() }));
    await assertFails(updateDoc(at('stranger'), { openedAt: serverTimestamp() }));
    await assertFails(updateDoc(at('owner'), { message: 'too late', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(at('stranger')));
  });
  test('nobody else ever can', async () => {
    await seed(earlier());
    await assertFails(getDoc(at('reader')));
    await assertFails(updateDoc(at('reader'), { openedAt: serverTimestamp() }));
  });
});

describe('new year cards', () => {
  const Y = new Date().getFullYear() + 1;
  const id = (who, y = Y) => `${y}_${people[who].uid}`;
  const at = (who, from = 'owner', y = Y) => doc(as(who), 'newyear', id(from, y));
  const card = (extra = {}) => ({
    from: 'owner@test.com', fromName: 'Owner', to: 'stranger@test.com', toName: 'Love', message: 'Happy New Year', sign: 'Me',
    year: Y, openAt: new Date(Y, 0, 1), openedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
  });
  const seed = (openAt, extra = {}) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'newyear', id('owner')),
    { ...card(), createdAt: new Date(), updatedAt: new Date(), openAt, ...extra }));
  const later = () => new Date(Date.now() + 3600000);
  const earlier = () => new Date(Date.now() - 3600000);
  beforeEach(() => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'partners', 'owner'),
    { email: 'owner@test.com', name: 'O', partnerEmail: 'stranger@test.com', createdAt: new Date() })));

  test('I can write, change and remove one to my partner', async () => {
    await assertSucceeds(getDoc(at('owner'))); // none yet
    await assertSucceeds(setDoc(at('owner'), card()));
    await assertSucceeds(updateDoc(at('owner'), { message: 'Better words', updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(at('owner')));
  });
  test('only to my partner, as myself, opening at New Year', async () => {
    await assertFails(setDoc(at('owner'), card({ to: 'reader@test.com' })));
    await assertFails(setDoc(at('owner'), card({ from: 'rw@test.com' })));
    await assertFails(setDoc(at('owner'), card({ openAt: new Date(Y - 1, 11, 25) })));
    await assertFails(setDoc(at('owner'), card({ message: 'x'.repeat(1501) })));
    await assertFails(setDoc(at('owner'), card({ year: Y + 1 })));
    await assertFails(setDoc(at('stranger'), card()));
    await assertFails(setDoc(at('stranger', 'stranger'), card({ from: 'stranger@test.com', to: 'owner@test.com' }))); // hasn't named a partner
  });
  test("they can't read it, or tell there is one, before it opens", async () => {
    await assertFails(getDoc(at('stranger')));
    await seed(later());
    await assertFails(getDoc(at('stranger')));
    await assertFails(getDocs(query(collection(as('stranger'), 'newyear'), where('to', '==', 'stranger@test.com'))));
    await assertFails(updateDoc(at('stranger'), { openedAt: serverTimestamp() }));
  });
  test('once it opens they can read it and mark it opened, once, and nothing else', async () => {
    await seed(earlier());
    await assertSucceeds(getDoc(at('stranger')));
    await assertFails(updateDoc(at('stranger'), { message: 'changed' }));
    await assertSucceeds(updateDoc(at('stranger'), { openedAt: serverTimestamp() }));
    await assertFails(updateDoc(at('stranger'), { openedAt: serverTimestamp() }));
    await assertFails(updateDoc(at('owner'), { message: 'too late', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(at('stranger')));
  });
  test('nobody else ever can', async () => {
    await seed(earlier());
    await assertFails(getDoc(at('reader')));
    await assertFails(updateDoc(at('reader'), { openedAt: serverTimestamp() }));
  });
});
