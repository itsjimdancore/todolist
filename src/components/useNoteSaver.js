'use client';
import { useEffect, useRef, useState } from 'react';
import { logNote, saveNote } from '@/lib/data';
import { friendlyError } from '@/lib/firebase';

const SAVE_MS = 700;

// Saving a notebook page as it's written: a moment after each change, and straight away on leaving the page.
// What goes in Activity ("wrote …", "wrote more in …") is said once you leave the page (tellPending), so it carries
// the page's final name, not its first letters. Used by the chat's notepad and the Notebooks page.
//   note: { id, created, book, title, … } · setNote: its setter · bookTitle(id): a notebook's name
//   hasWriting(note): whether there's anything worth keeping · pageName(note): how Activity names it
export default function useNoteSaver({ chatId, user, note, setNote, bookTitle, hasWriting, pageName, onError }) {
  const [saveState, setSaveState] = useState('idle'); // idle · saving · saved · error
  const dirty = useRef(false);
  const latest = useRef(note);
  latest.current = note;
  const told = useRef(new Set()); // pages whose "wrote more" is already in Activity, this time round
  const pending = useRef(new Map()); // id → { kind, book, name }
  const fns = useRef({});
  fns.current = { bookTitle, hasWriting, pageName, onError };

  const tellPending = () => {
    for (const p of pending.current.values()) logNote(chatId, user, p.kind, p.book, p.name);
    pending.current.clear();
  };
  const flush = async () => {
    const n = latest.current;
    const f = fns.current;
    if (!dirty.current || !f.hasWriting(n)) return;
    dirty.current = false;
    setSaveState('saving');
    try {
      await saveNote(chatId, n.id, user, n, n.created);
      const name = f.pageName(n);
      if (!told.current.has(n.id)) {
        told.current.add(n.id);
        pending.current.set(n.id, { kind: n.created ? 'page-edit' : 'page-new', book: f.bookTitle(n.book), name });
      } else if (pending.current.has(n.id)) pending.current.get(n.id).name = name;
      if (!n.created) setNote((x) => (x.id === n.id ? { ...x, created: true } : x));
      latest.current = { ...latest.current, created: latest.current.id === n.id ? true : latest.current.created };
      setSaveState('saved');
    } catch (er) {
      dirty.current = true;
      setSaveState('error');
      f.onError?.(`Not saved in the Notebook: ${friendlyError(er)}`);
    }
  };
  useEffect(() => {
    if (!dirty.current) return undefined;
    const t = setTimeout(flush, SAVE_MS);
    return () => clearTimeout(t);
  }, [note]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { flush().then(tellPending); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { dirty, latest, flush, tellPending, saveState, setSaveState };
}
