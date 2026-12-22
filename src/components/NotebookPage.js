'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Sheet from './Sheet';
import { MAIN_BOOK, deleteNote, logNote, newNoteId } from '@/lib/data';
import { friendlyError } from '@/lib/firebase';
import { useToast } from './Toast';
import useNoteSaver from './useNoteSaver';

// A notebook page, built like design/new-page-design.md (in the app's own colours): a breadcrumb bar, an optional
// cover and icon, the title, "Get started with" templates while it's empty, then blocks (text, headings, bullets,
// to-dos, callouts, dividers) written in place, with a "/" menu and Markdown shortcuts in the line under them.
// It's saved as it's written into the chat's shared Notebook, as blocks, and as plain text in pages too, so the
// page cards and the chat's notepad still show it.
// Computers: the page fills the Notebooks page. Phones and tablets: it sits in a modal card (modal).

// the app's own palette: deep covers like the notebooks' (mint, teal, sky, violet, rose), light icon tiles led by its teal accent
export const COVERS = ['#1E4A44', '#2D6A4F', '#2F5F8A', '#5B4A8F', '#8E3B55'];
export const ICON_COLORS = ['#4FC2B0', '#95D4B3', '#8FB8E8', '#B9A7F0', '#E89BB3'];
const MAX_BLOCKS = 200;
const MAX_TEXT = 2000;
const MAIN_TITLE = 'Our notebook';

const MENU = [
  { type: 'text', glyph: 'Aa', name: 'Text', desc: 'Just start writing with plain text.' },
  { type: 'h1', glyph: 'H1', name: 'Heading 1', desc: 'Big section heading.' },
  { type: 'h2', glyph: 'H2', name: 'Heading 2', desc: 'Medium section heading.' },
  { type: 'h3', glyph: 'H3', name: 'Heading 3', desc: 'Small section heading.' },
  { type: 'bullet', glyph: '•', name: 'Bulleted list', desc: 'Create a simple bulleted list.' },
  { type: 'todo', glyph: '[ ]', name: 'To-do list', desc: 'Track tasks with a checklist.' },
  { type: 'callout', glyph: '!', name: 'Callout', desc: 'Make writing stand out.' },
  { type: 'divider', glyph: '—', name: 'Divider', desc: 'Visually divide blocks.' },
];
// typed at the start of the line under the blocks
const SHORTCUTS = { '# ': 'h1', '## ': 'h2', '### ': 'h3', '- ': 'bullet', '* ': 'bullet', '[] ': 'todo', '> ': 'callout', '---': 'divider' };
const PLACEHOLDER = { text: 'Type something…', h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', bullet: 'List', todo: 'To-do', callout: 'Type something…' };

let seq = 0;
const bid = () => `b${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const block = (type, text = '') => ({ id: bid(), type, text, ...(type === 'todo' ? { done: false } : {}) });

const TEMPLATES = [
  { key: 'empty', label: 'Empty page', icon: 'page' },
  { key: 'plan', label: 'Project plan', icon: 'list',
    blocks: () => [block('h2', 'Overview'), block('text'), block('h2', 'Core functionalities'), block('bullet'), block('h2', 'Next steps'), block('todo')] },
  { key: 'event', label: 'Event brief', icon: 'spark',
    blocks: () => [block('callout', 'Event brief: fill in the details below.'), block('h2', 'Details'), block('bullet', 'What:'), block('bullet', 'Where:'),
      block('bullet', 'When:'), block('bullet', 'Tickets:'), block('h2', 'Organizer'), block('text')] },
  { key: 'meeting', label: 'Meeting notes', icon: 'pen',
    blocks: () => [block('h2', 'Attendees'), block('bullet'), block('h2', 'Notes'), block('text'), block('h2', 'Action items'), block('todo')] },
];

// blocks ⇄ the plain text kept in pages (for the page cards and the chat's notepad)
const PREFIX_OF = { h1: '# ', h2: '## ', h3: '### ', bullet: '• ', callout: '> ' };
export function blocksToText(blocks) {
  return blocks.map((b) => (b.type === 'divider' ? '---' : b.type === 'todo' ? `${b.done ? '☑' : '☐'} ${b.text}` : (PREFIX_OF[b.type] || '') + b.text)).join('\n');
}
export function textToBlocks(pages) {
  const out = [];
  for (const line of (pages || []).join('\n').split('\n')) {
    if (!line.trim()) continue;
    let m;
    if (line.trim() === '---') out.push(block('divider'));
    else if ((m = line.match(/^([☐☑]) (.*)$/))) out.push({ ...block('todo', m[2]), done: m[1] === '☑' });
    else if ((m = line.match(/^(###|##|#) (.*)$/))) out.push(block(['h1', 'h2', 'h3'][m[1].length - 1], m[2]));
    else if ((m = line.match(/^[•\-*] (.*)$/))) out.push(block('bullet', m[1]));
    else if ((m = line.match(/^> (.*)$/))) out.push(block('callout', m[1]));
    else out.push(block('text', line));
  }
  return out.slice(0, MAX_BLOCKS);
}

// a cover or icon alone doesn't keep a page: an empty page that's only been decorated isn't saved
const hasWriting = (n) => !!(n.title.trim() || n.blocks.some((b) => b.type === 'divider' || b.text.trim()));
const pageName = (n) => n.title.trim() || (n.blocks.find((b) => b.text.trim())?.text || '').trim().slice(0, 120);
const shortDate = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const toDate = (ts) => (ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : ts?.seconds ? new Date(ts.seconds * 1000) : null);

function Ic({ name, size = 16 }) {
  const p = {
    page: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>,
    list: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></>,
    spark: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />,
    pen: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></>,
    smile: <><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></>,
    image: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 16l5-5 4 4 3-3 6 6" /></>,
    more: <path d="M6 12h.01M12 12h.01M18 12h.01" />,
    close: <path d="M18 6L6 18M6 6l12 12" />,
    back: <path d="M15 18l-6-6 6-6" />,
  }[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>
  );
}

// a block's text, growing with what's written in it
export function GrowText({ value, elRef, ...rest }) {
  const own = useRef(null);
  const fit = () => {
    const el = own.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(fit, [value]);
  // and again when its width changes (a phone turned round, a window resized), so long lines never get cut off
  useEffect(() => {
    const el = own.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit(); } });
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <textarea rows={1} value={value} spellCheck ref={(el) => { own.current = el; elRef?.(el); }} {...rest} />;
}

export default function NotebookPage({ start, notes, books, chatId, user, name, lists = [], onBack, onAdd, onOpenList, onVisit, modal = false, peek = false }) {
  const toast = useToast();
  const allBooks = useMemo(() => [{ id: MAIN_BOOK, title: MAIN_TITLE }, ...(books || [])], [books]);
  const bookTitle = (id) => (allBooks.find((b) => b.id === id) || allBooks[0]).title;

  const isNew = useRef(!start.noteId);
  const [note, setNote] = useState(() => {
    const n = start.noteId && (notes || []).find((x) => x.id === start.noteId);
    if (n) {
      return { id: n.id, created: true, book: n.book || MAIN_BOOK, title: n.title || '', ink: n.ink || 'blue', task: n.task || null,
        blocks: Array.isArray(n.blocks) ? n.blocks.map((b) => ({ ...b, text: b.text || '' })) : textToBlocks(n.pages),
        cover: Number.isInteger(n.cover) ? n.cover : null, icon: Number.isInteger(n.icon) ? n.icon : null };
    }
    return { id: newNoteId(chatId), created: false, book: start.bookId || MAIN_BOOK, title: start.title || '', ink: 'blue', task: null,
      blocks: [], cover: null, icon: null };
  });
  const [err, setErr] = useState('');
  // it's in my Recents once it exists (straight away for a page that's there, on its first save for a new one)
  const visitRef = useRef(onVisit);
  visitRef.current = onVisit;
  useEffect(() => { if (note.created) visitRef.current?.(note.id); }, [note.created, note.id]);
  // small phones: the line under the blocks gets the short placeholder, so it isn't cut off
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 400px)');
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const { dirty, flush, tellPending, saveState } = useNoteSaver({ chatId, user, note, setNote, bookTitle, hasWriting, pageName, onError: setErr });
  // every change also refreshes the text kept in pages
  const change = (patch) => {
    dirty.current = true;
    setErr('');
    setNote((n) => {
      const next = { ...n, ...(typeof patch === 'function' ? patch(n) : patch) };
      return { ...next, pages: [blocksToText(next.blocks).slice(0, 20000) || ''] };
    });
  };
  const setBlocks = (fn) => change((n) => ({ blocks: fn(n.blocks).slice(0, MAX_BLOCKS) }));

  // ---- focus: where the cursor goes after a change ({ id, at: 'start' | 'end' | number } or 'title' / 'body')
  const titleEl = useRef(null);
  const bodyEl = useRef(null);
  const blockEls = useRef(new Map());
  const [focusTo, setFocusTo] = useState('title');
  useEffect(() => {
    if (!focusTo) return;
    if (focusTo === 'title') titleEl.current?.focus();
    else if (focusTo === 'body') bodyEl.current?.focus();
    else {
      const el = blockEls.current.get(focusTo.id);
      if (el) {
        el.focus();
        if (el.setSelectionRange) {
          const at = focusTo.at === 'start' ? 0 : focusTo.at === 'end' || focusTo.at == null ? el.value.length : focusTo.at;
          el.setSelectionRange(at, at);
        }
      }
    }
    setFocusTo(null);
  }, [focusTo, note.blocks]);

  // Esc leaves the page (the "/" menu and the popovers take it first)
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onBack(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onBack]);

  const { title, blocks, cover, icon } = note;
  const empty = !blocks.length;
  const brandNew = empty && !title.trim() && cover == null && icon == null;
  const live = (notes || []).find((x) => x.id === note.id);
  const edited = live?.updatedAt ? toDate(live.updatedAt) : null;
  const whenLabel = saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Not saved'
    : isNew.current || !edited ? 'Created just now' : `Edited ${shortDate(edited)}`;
  const letter = (title.trim()[0] || 'U').toUpperCase();
  const iconTile = (size) => (
    <span className={`npg-tile s${size}`} style={{ background: ICON_COLORS[icon] }} aria-hidden="true">{letter}</span>
  );

  // ---- blocks
  const update = (id, patch) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const insertAfter = (id, nb, focus = true) => {
    setBlocks((bs) => {
      const i = id ? bs.findIndex((b) => b.id === id) : bs.length - 1;
      return [...bs.slice(0, i + 1), nb, ...bs.slice(i + 1)];
    });
    if (focus) setFocusTo(nb.type === 'divider' ? 'body' : { id: nb.id, at: 'start' });
  };
  const remove = (id) => {
    const i = blocks.findIndex((b) => b.id === id);
    const prev = blocks.slice(0, i).reverse().find((b) => b.type !== 'divider');
    setBlocks((bs) => bs.filter((b) => b.id !== id));
    setFocusTo(prev ? { id: prev.id, at: 'end' } : 'title');
  };
  const onBlockKey = (b, e) => {
    const el = e.currentTarget;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const atEnd = el.selectionStart === el.value.length;
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if ((b.type === 'bullet' || b.type === 'todo') && !b.text) { update(b.id, { type: 'text', done: undefined }); return; }
      if (blocks.length >= MAX_BLOCKS) { toast(`A page holds up to ${MAX_BLOCKS} blocks`, 'err'); return; }
      const cut = el.selectionStart;
      const rest = b.text.slice(cut);
      const nb = block(b.type === 'bullet' || b.type === 'todo' ? b.type : 'text', rest);
      setBlocks((bs) => {
        const i = bs.findIndex((x) => x.id === b.id);
        return [...bs.slice(0, i), { ...bs[i], text: bs[i].text.slice(0, cut) }, nb, ...bs.slice(i + 1)];
      });
      setFocusTo({ id: nb.id, at: 'start' });
    } else if (e.key === 'Backspace' && !b.text) {
      e.preventDefault();
      remove(b.id);
    } else if (e.key === 'Backspace' && atStart && b.type !== 'text') {
      e.preventDefault(); // at the start of a heading, list item or callout: back to plain text first
      update(b.id, { type: 'text', done: undefined });
    } else if (e.key === 'ArrowUp' && atStart) {
      const i = blocks.findIndex((x) => x.id === b.id);
      const prev = blocks.slice(0, i).reverse().find((x) => x.type !== 'divider');
      if (prev) { e.preventDefault(); setFocusTo({ id: prev.id, at: 'end' }); } else if (i === 0) { e.preventDefault(); setFocusTo('title'); }
    } else if (e.key === 'ArrowDown' && atEnd) {
      const i = blocks.findIndex((x) => x.id === b.id);
      const next = blocks.slice(i + 1).find((x) => x.type !== 'divider');
      e.preventDefault();
      setFocusTo(next ? { id: next.id, at: 'start' } : 'body');
    }
  };
  const applyTemplate = (t) => {
    if (!t.blocks) { setFocusTo('body'); return; }
    const bs = t.blocks();
    change({ blocks: bs });
    const firstEmpty = bs.find((b) => b.type !== 'divider' && !b.text) || bs[bs.length - 1];
    setFocusTo({ id: firstEmpty.id, at: 'end' });
  };

  // ---- the line under the blocks: "/" menu, Markdown shortcuts, Enter adds a paragraph
  const [draft, setDraft] = useState('');
  const [hi, setHi] = useState(0);
  const menuOpen = draft.startsWith('/');
  const q = draft.slice(1).trim().toLowerCase();
  const matches = menuOpen ? MENU.filter((m) => !q || m.name.toLowerCase().includes(q) || m.type.includes(q) || m.desc.toLowerCase().includes(q)) : [];
  const menuEl = useRef(null);
  useEffect(() => { setHi(0); }, [q]);
  useEffect(() => { if (menuOpen) menuEl.current?.scrollIntoView?.({ block: 'nearest' }); }, [menuOpen]);
  useEffect(() => { menuEl.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [hi]);
  const addBlock = (type, text = '') => {
    if (blocks.length >= MAX_BLOCKS) { toast(`A page holds up to ${MAX_BLOCKS} blocks`, 'err'); return; }
    insertAfter(null, block(type, text));
  };
  const pick = (m) => { setDraft(''); addBlock(m.type); };
  const onDraft = (v) => {
    const type = SHORTCUTS[v];
    if (type) { setDraft(''); addBlock(type); return; }
    setDraft(v.slice(0, MAX_TEXT));
  };
  const onDraftKey = (e) => {
    if (menuOpen) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (matches.length ? (h + 1) % matches.length : 0)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (matches.length ? (h - 1 + matches.length) % matches.length : 0)); return; }
      if (e.key === 'Enter') { e.preventDefault(); if (matches[hi]) pick(matches[hi]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setDraft(''); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!draft.trim()) return;
      if (blocks.length >= MAX_BLOCKS) { toast(`A page holds up to ${MAX_BLOCKS} blocks`, 'err'); return; }
      setBlocks((bs) => [...bs, block('text', draft)]);
      setDraft('');
    } else if (e.key === 'Backspace' && !draft && blocks.length) {
      const last = [...blocks].reverse().find((b) => b.type !== 'divider');
      if (last) { e.preventDefault(); setFocusTo({ id: last.id, at: 'end' }); }
    } else if (e.key === 'ArrowUp' && !draft) {
      const last = [...blocks].reverse().find((b) => b.type !== 'divider');
      e.preventDefault();
      setFocusTo(last ? { id: last.id, at: 'end' } : 'title');
    }
  };

  // ---- the top bar: Share (who sees it · make it a shared task) and ⋯ (icon, tear out)
  const [pop, setPop] = useState(null); // 'share' | 'more'
  const popRef = useRef(null);
  useEffect(() => {
    if (!pop) return undefined;
    const down = (e) => { if (!popRef.current?.contains(e.target)) setPop(null); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); setPop(null); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key, true); };
  }, [pop]);
  const [busy, setBusy] = useState(false);
  const makeTask = async () => {
    const t = pageName(note);
    if (!t) { toast('Give the page a title first', 'err'); setPop(null); setFocusTo('title'); return; }
    setBusy(true);
    try {
      const rest = note.title.trim() ? blocksToText(blocks).trim() : blocksToText(blocks.slice(1)).trim();
      const made = await onAdd({ title: t.slice(0, 300), notes: rest.slice(0, 2000), due: null });
      change({ task: made });
      logNote(chatId, user, 'page-task', bookTitle(note.book), t);
      toast('Made it a shared task');
      setPop(null);
    } catch (er) { toast(friendlyError(er), 'err'); } finally { setBusy(false); }
  };
  const [tearing, setTearing] = useState(false);
  const tearOut = async () => {
    if (!tearing) { setTearing(true); return; }
    try {
      dirty.current = false;
      if (note.created) {
        await deleteNote(chatId, note.id);
        logNote(chatId, user, 'page-tear', bookTitle(note.book), pageName(note) || 'a page');
      }
      toast(`Torn out of ${bookTitle(note.book)}`);
      onBack();
    } catch (er) { toast(friendlyError(er), 'err'); setTearing(false); }
  };
  const taskList = note.task && lists.find((l) => l.id === note.task.listId);
  const leave = async () => { await flush(); tellPending(); onBack(); };

  return (
    <div className={`npg${modal ? ' npg-modal' : ''}`} role={modal ? 'dialog' : undefined} aria-modal={modal ? 'true' : undefined}
      aria-label={title.trim() || 'Untitled'}>
      <header className="npg-top">
        <nav className="npg-crumbs" aria-label="Where this page is">
          <button type="button" className="npg-crumb" onClick={leave}>
            {!modal && !peek && <Ic name="back" size={14} />}Notebooks
          </button>
          <span className="npg-sep" aria-hidden="true">/</span>
          <span className="npg-crumb-b">{bookTitle(note.book)}</span>
          <span className="npg-sep" aria-hidden="true">/</span>
          <span className="npg-crumb-p" aria-current="page">
            {icon != null && iconTile(18)}
            <span>{title.trim() || 'Untitled'}</span>
          </span>
        </nav>
        <span className={`npg-when${saveState === 'error' ? ' err' : ''}`}>{whenLabel}</span>
        <div className="npg-pop-at" ref={pop ? popRef : null}>
          <button type="button" className="npg-txt" aria-expanded={pop === 'share'} onClick={() => setPop((p) => (p === 'share' ? null : 'share'))}>Share</button>
          {pop === 'share' && (
            <Sheet onClose={() => setPop(null)} label="sharing">
            <div className="npg-pop" role="dialog" aria-label="Share">
              <p className="npg-pop-t">Shared with {name}</p>
              <p className="npg-pop-s">Every page in your notebooks is shared with {name}. You both see it, and what each of you did.</p>
              {note.task ? (
                <>
                  <p className="npg-pop-s">This page is a shared task{taskList ? ` on ${taskList.title}` : ''}.</p>
                  {taskList && onOpenList && <button type="button" className="npg-pop-btn" onClick={() => onOpenList(taskList.id)}>Open its list</button>}
                </>
              ) : (
                <button type="button" className="npg-pop-btn primary" onClick={makeTask} disabled={busy}>Make it a shared task</button>
              )}
            </div>
            </Sheet>
          )}
        </div>
        <div className="npg-pop-at" ref={pop === 'more' ? popRef : null}>
          <button type="button" className="npg-ic" aria-label="More" aria-expanded={pop === 'more'}
            onClick={() => { setTearing(false); setPop((p) => (p === 'more' ? null : 'more')); }}><Ic name="more" size={18} /></button>
          {pop === 'more' && (
            <Sheet onClose={() => setPop(null)}>
            <div className="npg-pop npg-menu" role="menu">
              {icon != null && <button type="button" role="menuitem" onClick={() => { change({ icon: null }); setPop(null); }}>Remove icon</button>}
              {cover != null && <button type="button" role="menuitem" onClick={() => { change({ cover: null }); setPop(null); }}>Remove cover</button>}
              <button type="button" role="menuitem" className="danger" onClick={tearOut}>{tearing ? 'Tear it out for both of you?' : 'Tear out this page'}</button>
            </div>
            </Sheet>
          )}
        </div>
        {(modal || peek) && <button type="button" className="npg-ic" onClick={leave} aria-label="Close (it's saved)"><Ic name="close" size={18} /></button>}
      </header>

      <div className="npg-scroll">
        {cover != null && (
          <div className="npg-cover" style={{ background: COVERS[cover] }}>
            <span className="npg-cover-acts">
              <button type="button" onClick={() => change({ cover: (cover + 1) % COVERS.length })}>Change cover</button>
              <button type="button" onClick={() => change({ cover: null })}>Remove</button>
            </span>
          </div>
        )}
        <div className={`npg-col${cover != null ? ' has-cover' : ''}`}>
          {icon != null && (
            <button type="button" className={`npg-icon${cover != null ? ' on-cover' : ''}`} style={{ background: ICON_COLORS[icon] }}
              onClick={() => change({ icon: (icon + 1) % ICON_COLORS.length })} aria-label="Change the icon's colour">
              <span aria-hidden="true">{letter}</span>
            </button>
          )}
          {(icon == null || cover == null) && (
            <div className={`npg-acts${brandNew ? ' always' : ''}`}>
              {icon == null && <button type="button" onClick={() => change({ icon: 0 })}><Ic name="smile" />Add icon</button>}
              {cover == null && <button type="button" onClick={() => change({ cover: 0 })}><Ic name="image" />Add cover</button>}
            </div>
          )}
          <input ref={titleEl} className="npg-title" value={title} placeholder="Untitled" maxLength={300} aria-label="Title"
            onChange={(e) => change({ title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault();
                const first = blocks.find((b) => b.type !== 'divider');
                setFocusTo(first ? { id: first.id, at: 'start' } : 'body');
              }
            }} />

          {empty && (
            <div className="npg-start">
              <p className="npg-start-l">Get started with</p>
              <div className="npg-start-row">
                {TEMPLATES.map((t) => (
                  <button key={t.key} type="button" className="npg-card" onClick={() => applyTemplate(t)}><Ic name={t.icon} />{t.label}</button>
                ))}
              </div>
            </div>
          )}

          <div className="npg-blocks">
            {blocks.map((b) => {
              if (b.type === 'divider') {
                return (
                  <div key={b.id} className="npg-b-div" role="separator" tabIndex={0} aria-label="Divider (Backspace removes it)"
                    ref={(el) => { if (el) blockEls.current.set(b.id, el); else blockEls.current.delete(b.id); }}
                    onKeyDown={(e) => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); remove(b.id); } }}><hr /></div>
                );
              }
              const field = (
                <GrowText value={b.text} className="npg-in" placeholder={PLACEHOLDER[b.type]} maxLength={MAX_TEXT}
                  aria-label={MENU.find((m) => m.type === b.type)?.name || 'Text'}
                  elRef={(el) => { if (el) blockEls.current.set(b.id, el); else blockEls.current.delete(b.id); }}
                  onChange={(e) => update(b.id, { text: e.target.value })} onKeyDown={(e) => onBlockKey(b, e)} />
              );
              return (
                <div key={b.id} className={`npg-b t-${b.type}${b.done ? ' done' : ''}`}>
                  {b.type === 'bullet' && <span className="npg-dot" aria-hidden="true" />}
                  {b.type === 'todo' && (
                    <input type="checkbox" className="npg-check" checked={!!b.done} aria-label={b.done ? 'Done' : 'Not done'}
                      onChange={(e) => update(b.id, { done: e.target.checked })} />
                  )}
                  {b.type === 'callout' && <span className="npg-callout-i" aria-hidden="true">!</span>}
                  {field}
                </div>
              );
            })}
          </div>

          <div className="npg-add">
            <input ref={bodyEl} className="npg-add-in" value={draft} onChange={(e) => onDraft(e.target.value)} onKeyDown={onDraftKey}
              placeholder={empty && !narrow ? "Type '/' for commands, or just start writing…" : "Type '/' for commands"} aria-label="Write a new line"
              role="combobox" aria-expanded={menuOpen} aria-controls="npg-menu" aria-autocomplete="list"
              aria-activedescendant={menuOpen && matches[hi] ? `npg-opt-${matches[hi].type}` : undefined} />
            {menuOpen && (
              <div className="npg-menu-pop" ref={menuEl}>
                <p className="npg-menu-h">Basic blocks</p>
                <ul id="npg-menu" role="listbox" aria-label="Basic blocks">
                  {matches.map((m, i) => (
                    <li key={m.type} id={`npg-opt-${m.type}`} role="option" aria-selected={i === hi} className={i === hi ? 'on' : ''}
                      onMouseEnter={() => setHi(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(m)}>
                      <span className="npg-glyph" aria-hidden="true">{m.glyph}</span>
                      <span className="npg-opt-b"><b>{m.name}</b><span>{m.desc}</span></span>
                    </li>
                  ))}
                </ul>
                {!matches.length && <p className="npg-none">No results</p>}
              </div>
            )}
          </div>
          {err && <p className="npg-err" role="alert">{err}</p>}
        </div>
      </div>
    </div>
  );
}
