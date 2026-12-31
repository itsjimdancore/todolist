// A New Year card from one partner to the other: newyear/{year}_{fromUid}, the year being the one that begins =
//   { from, fromName, to, toName, message, sign, year, openAt, openedAt, createdAt, updatedAt }
// openAt: midnight on 1 January by the sender's clock. Until then the person it's for can't read it, or tell there is one
// (firestore.rules). The same idea as lib/christmas.js.
import { useEffect, useMemo, useState } from 'react';
import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { fb } from './firebase';
import { emailOf, nameOf } from './data';
import { MAX_MESSAGE, MAX_NAME } from './christmas';
import { now } from './serverClock';

const FIRST_YEAR = 2027;
const today = () => new Date(now());

// 26 December to 6 January
export const inNewYear = (d = today()) => (d.getMonth() === 11 ? d.getDate() >= 26 : d.getMonth() === 0 && d.getDate() <= 6);
// the year being welcomed: next year's from July on, this year's before that
export const welcomeYear = (d = today()) => d.getFullYear() + (d.getMonth() >= 6 ? 1 : 0);
export const midnightOf = (year) => new Date(year, 0, 1).getTime();
export const isNewYear = (d = today()) => inNewYear(d) && d.getTime() >= midnightOf(welcomeYear(d));

const ref = (year, uid) => doc(fb().db, 'newyear', `${year}_${uid}`);
const read = (s) => (s.exists() ? { id: s.id, kind: 'newyear', ...s.data() } : null);

// had: the card as it's saved now (null for a new one)
export function saveNewYearCard(user, year, to, { toName, message, sign }, had = null) {
  const words = {
    to, toName: toName.trim().slice(0, MAX_NAME), message: message.trim().slice(0, MAX_MESSAGE), sign: sign.trim().slice(0, MAX_NAME),
    updatedAt: serverTimestamp(),
  };
  return had ? updateDoc(ref(year, user.uid), words) : setDoc(ref(year, user.uid), {
    ...words, from: emailOf(user), fromName: nameOf(user).slice(0, 120), year, openAt: new Date(midnightOf(year)), openedAt: null, createdAt: serverTimestamp(),
  });
}
export const removeNewYearCard = (user, year) => deleteDoc(ref(year, user.uid));
export const markNewYearOpened = (card) => updateDoc(doc(fb().db, 'newyear', card.id), { openedAt: serverTimestamp() });

// My card to them and theirs to me, live, plus earlier years'. theirUids: everyone who added me as their partner, my own first
export function useNewYear(user, theirUids) {
  const uids = theirUids.join(' ');
  const [year, setYear] = useState(() => welcomeYear());
  const [mine, setMine] = useState(undefined); // undefined = loading
  const [cards, setCards] = useState({}); // to me, by who wrote it
  const [past, setPast] = useState([]);

  useEffect(() => {
    const t = setInterval(() => setYear(welcomeYear()), 60 * 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    setMine(undefined);
    return onSnapshot(ref(year, user.uid), (s) => setMine(read(s)), () => setMine(null));
  }, [year, user.uid]);

  // refused until it may be opened (or if there isn't one): ask again right at midnight, often for the first two minutes
  // (it's wanted on screen seconds later), then now and then
  useEffect(() => {
    setCards({});
    let gone = false;
    const watch = (uid) => {
      let stop = () => {};
      let timer = null;
      const got = (card) => { if (!gone) setCards((c) => ({ ...c, [uid]: card })); };
      const listen = () => {
        if (gone) return;
        stop = onSnapshot(ref(year, uid), (s) => got(read(s)), () => {
          got(null);
          if (gone) return;
          const left = midnightOf(year) - now();
          timer = setTimeout(listen, left > 0 ? Math.min(left + 250, 10 * 60 * 1000) : left > -120 * 1000 ? 2000 : inNewYear() ? 30 * 1000 : 60 * 60 * 1000);
        });
      };
      listen();
      return () => { clearTimeout(timer); stop(); };
    };
    const stops = uids.split(' ').filter(Boolean).map(watch);
    return () => { gone = true; stops.forEach((s) => s()); };
  }, [year, uids]);
  const theirs = useMemo(() => uids.split(' ').map((uid) => cards[uid]).find(Boolean) || null, [uids, cards]);

  useEffect(() => {
    let gone = false;
    const jobs = [];
    for (let y = year - 1; y >= FIRST_YEAR; y -= 1) {
      for (const uid of [user.uid, ...uids.split(' ').filter(Boolean)]) jobs.push(getDoc(ref(y, uid)).then(read).catch(() => null));
    }
    Promise.all(jobs).then((all) => { if (!gone) setPast(all.filter(Boolean)); });
    return () => { gone = true; };
  }, [year, user.uid, uids]);

  return useMemo(() => ({ year, mine, theirs, past }), [year, mine, theirs, past]);
}
