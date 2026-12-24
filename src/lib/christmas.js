// A Christmas card from one partner to the other, every year: christmas/{year}_{fromUid} =
//   { from, fromName, to, toName, message, sign, year, openAt, openedAt, createdAt, updatedAt }
// openAt: midnight on 25 December by the sender's clock. Until then the person it's for can't read it at all
// (firestore.rules refuses, the same as when there's no card), so nothing here can give it away early.
import { useEffect, useMemo, useState } from 'react';
import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { fb } from './firebase';
import { emailOf, nameOf } from './data';

export const MAX_MESSAGE = 1500;
export const MAX_NAME = 60;
const FIRST_YEAR = 2026;

export const christmasOf = (year) => new Date(year, 11, 25);
// 1 December to 6 January: the Christmas page is in the menu, and cards can be written
export const inSeason = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
// the Christmas this season is about; out of season, the last one there was
export const seasonYear = (d = new Date()) => (d.getMonth() === 11 ? d.getFullYear() : d.getFullYear() - 1);
// 25 December to 6 January
export const isChristmas = (d = new Date()) => inSeason(d) && d >= christmasOf(seasonYear(d));
// the one to count down to
export const nextChristmas = (d = new Date()) => {
  const t = christmasOf(d.getFullYear());
  return d < t ? t : christmasOf(d.getFullYear() + 1);
};
export function timeLeft(to, now = Date.now()) {
  const s = Math.max(0, Math.ceil((to.getTime() - now) / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60, over: s === 0 };
}

const ref = (year, uid) => doc(fb().db, 'christmas', `${year}_${uid}`);
const read = (s) => (s.exists() ? { id: s.id, ...s.data() } : null);

// had: the card as it's saved now (null for a new one)
export function saveCard(user, year, to, { toName, message, sign }, had = null) {
  const words = {
    to, toName: toName.trim().slice(0, MAX_NAME), message: message.trim().slice(0, MAX_MESSAGE), sign: sign.trim().slice(0, MAX_NAME),
    updatedAt: serverTimestamp(),
  };
  return had ? updateDoc(ref(year, user.uid), words) : setDoc(ref(year, user.uid), {
    ...words, from: emailOf(user), fromName: nameOf(user).slice(0, 120), year, openAt: christmasOf(year), openedAt: null, createdAt: serverTimestamp(),
  });
}
export const removeCard = (user, year) => deleteDoc(ref(year, user.uid));
export const markCardOpened = (card) => updateDoc(doc(fb().db, 'christmas', card.id), { openedAt: serverTimestamp() });

// My card to them and theirs to me this season, live, plus the ones from earlier years.
// theirUid: whoever added me as their partner (only they can send me one)
export function useChristmas(user, theirUid) {
  const [year, setYear] = useState(() => seasonYear());
  const [mine, setMine] = useState(undefined); // undefined = loading
  const [theirs, setTheirs] = useState(null);
  const [past, setPast] = useState([]);

  // the app can stay open into December
  useEffect(() => {
    const t = setInterval(() => setYear(seasonYear()), 60 * 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    setMine(undefined);
    return onSnapshot(ref(year, user.uid), (s) => setMine(read(s)), () => setMine(null));
  }, [year, user.uid]);

  // refused until it may be opened (or if there isn't one): ask again at midnight, and now and then after that
  useEffect(() => {
    setTheirs(null);
    if (!theirUid) return undefined;
    let stop = () => {};
    let timer = null;
    let gone = false;
    const listen = () => {
      if (gone) return;
      stop = onSnapshot(ref(year, theirUid), (s) => setTheirs(read(s)), () => {
        setTheirs(null);
        if (gone || !inSeason()) return;
        const left = christmasOf(year).getTime() - Date.now();
        timer = setTimeout(listen, left > 0 ? Math.min(left + 1500, 10 * 60 * 1000) : 2 * 60 * 1000);
      });
    };
    listen();
    return () => { gone = true; clearTimeout(timer); stop(); };
  }, [year, theirUid]);

  useEffect(() => {
    let gone = false;
    const jobs = [];
    for (let y = year - 1; y >= FIRST_YEAR; y -= 1) {
      for (const uid of [user.uid, theirUid].filter(Boolean)) jobs.push(getDoc(ref(y, uid)).then(read).catch(() => null));
    }
    Promise.all(jobs).then((all) => { if (!gone) setPast(all.filter(Boolean)); });
    return () => { gone = true; };
  }, [year, user.uid, theirUid]);

  return useMemo(() => ({ year, mine, theirs, past }), [year, mine, theirs, past]);
}
