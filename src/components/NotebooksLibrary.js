'use client';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BOOK_COLORS, createNotebook, deleteNote, hideFromRecents, logNote, moveNotes, renameNote, setNotesFav, setNotesIcon } from '@/lib/data';
import { friendlyError } from '@/lib/firebase';
import { toDate } from '@/lib/people';
import BackLink from './BackLink';
import Sheet, { PHONE, useMedia } from './Sheet';
import { ICON_COLORS } from './NotebookPage';
import { useToast } from './Toast';

// The Notebooks dashboard (design/library-recents-design.md), in the app's own colours: tabs (Recents, Favorites,
// Activity), and for Recents and Favorites a table of pages you can sort, filter, search, select and manage from a
// right-click / "…" menu. Activity is a "Recent activity" card: what each of you did in the notebooks.

const PATHS = {
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  star: <path d="m12 3 2.8 5.8 6.2.8-4.5 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.6l6.2-.8z" />,
  books: <><path d="M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2z" /><path d="M5 20a2 2 0 0 0 2 1h12v-3" /></>,
  activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  sliders: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  doc: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /></>,
  person: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="10" r="3" /><path d="M6.6 18.4a6.5 6.5 0 0 1 10.8 0" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  eyeoff: <><path d="M3 3l18 18" /><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a15.6 15.6 0 0 1-3 3.5M6.5 7.5C4.4 9 3 12 3 12s4 6 9 6a8.7 8.7 0 0 0 4-1" /></>,
  smile: <><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></>,
  rename: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="m8 16 1-3 6-6 2 2-6 6z" /></>,
  newtab: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M19 14v6H4V5h6" /></>,
  peek: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M14 4v16" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  move: <><path d="M4 19v-5a5 5 0 0 1 5-5h11" /><path d="m16 5 4 4-4 4" /></>,
  check: <path d="m5 12 5 5 9-10" />,
  back: <path d="m15 18-6-6 6-6" />,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M10 13h4" /></>,
  pen: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  bookplus: <><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M12 7v7M8.5 10.5h7" /></>,
  docplus: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M13 12v6M10 15h6" /></>,
  minus: <path d="M6 12h12" />,
  up: <path d="M12 19V5m-6 6 6-6 6 6" />,
  down: <path d="M12 5v14m-6-6 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
};
export function I({ name, size = 16, sw = 1.8 }) {
  if (name === 'more') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
  );
}

// ---- dates: "Just now", "5m ago", "2h ago" (visits in the last day); "Jun 17" this year; "Nov 28, 2025" before
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDate = (d) => (d.getFullYear() === new Date().getFullYear()
  ? `${MON[d.getMonth()]} ${d.getDate()}` : `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`);
export function visitLabel(d) {
  const ms = Date.now() - d.getTime();
  if (ms < 60000) return 'Just now';
  if (ms < 3600000) return `${Math.floor(ms / 60000)}m ago`;
  if (ms < 86400000) return `${Math.floor(ms / 3600000)}h ago`;
  return shortDate(d);
}
export const longDate = (d) => `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function countOf(text) {
  const t = (text || '').trim();
  return `${plural(t ? t.split(/\s+/).length : 0, 'word')}, ${plural(t.length, 'character')}`;
}

const TABS = [
  { id: 'recents', label: 'Recents', icon: 'clock' },
  { id: 'favorites', label: 'Favorites', icon: 'star' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
];
const COLS = [
  { id: 'name', label: 'Page name', icon: 'doc', fixed: true },
  { id: 'by', label: 'Created by', icon: 'person' },
  { id: 'src', label: 'Source', icon: 'compass' },
  { id: 'edited', label: 'Last edited time', icon: 'clock' },
  { id: 'visited', label: 'Last visited time', icon: 'clock' },
];
const ACTIONS = [
  { k: 'fav', g: 1, icon: 'star' },
  { k: 'hide', g: 1, icon: 'eyeoff', label: 'Remove from Recents' },
  { k: 'icon', g: 1, icon: 'smile', label: 'Edit icon', single: true },
  { k: 'rename', g: 1, icon: 'rename', label: 'Rename', keys: 'Ctrl+Shift+R', aria: 'Control+Shift+R', single: true },
  { k: 'tab', g: 2, icon: 'newtab', label: 'Open in new tab', keys: 'Ctrl+Shift+Enter', aria: 'Control+Shift+Enter' },
  { k: 'peek', g: 2, icon: 'peek', label: 'Open in side peek', keys: 'Alt+Click', peek: true },
  { k: 'link', g: 3, icon: 'link', label: 'Copy link' },
  { k: 'move', g: 3, icon: 'move', label: 'Move to', keys: 'Ctrl+Shift+P', aria: 'Control+Shift+P' },
  { k: 'trash', g: 3, icon: 'trash', label: 'Tear out', keys: 'Del', aria: 'Delete' },
];
const SORT_DEFAULT = { key: 'visited', dir: -1 };
const PREFS_KEY = 'notebooks-library';
const pageUrl = (id) => {
  const u = new URL(window.location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('view', 'notebooks');
  u.searchParams.set('page', id);
  return u.toString();
};
const pendingTrash = new Map(); // id → timer: torn out after the Undo toast has gone

// a popover at a point or under an element, kept inside the screen (flips up / left near the edges)
function usePlace(ref, at, deps) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !at) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left;
    let top;
    if (at.rect) {
      left = at.rect.left;
      top = at.rect.bottom + 4;
      if (left + w > vw - 8) left = at.rect.right - w;
      if (top + h > vh - 8) top = at.rect.top - h - 4;
    } else {
      left = at.x;
      top = at.y;
      if (left + w > vw - 8) left = at.x - w;
      if (top + h > vh - 8) top = at.y - h;
    }
    setPos({ left: Math.max(8, Math.min(left, vw - w - 8)), top: Math.max(8, Math.min(top, vh - h - 8)) });
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return pos;
}
function useOutside(ref, onClose) {
  useEffect(() => {
    const sheet = window.matchMedia(PHONE).matches; // its scrim closes it, and the keyboard opening (a resize) mustn't
    const down = (e) => { if (!sheet && ref.current && !ref.current.contains(e.target)) onClose(); };
    const away = () => !sheet && onClose();
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('resize', away);
    return () => { document.removeEventListener('pointerdown', down, true); window.removeEventListener('resize', away); };
  }, [ref, onClose]);
}

// a small popover (icon colours, notebooks to move to, filter, view settings)
export function Pop({ at, onClose, className = '', label, children }) {
  const ref = useRef(null);
  const pos = usePlace(ref, at, [at]);
  useOutside(ref, onClose);
  return (
    <Sheet onClose={onClose} label={label.toLowerCase()}>
    <div ref={ref} className={`nbl-pop ${className}`} role="dialog" aria-label={label}
      style={pos ? { left: pos.left, top: pos.top } : { opacity: 0, left: 0, top: 0 }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      {children}
    </div>
    </Sheet>
  );
}

// New notebook: its name and colour; Create starts its first page
const COLOR_NAMES = { mint: 'Mint', amber: 'Amber', rose: 'Rose', sky: 'Sky', violet: 'Violet', sand: 'Sand' };
function NewBookPop({ at, books, onCreate, onClose }) {
  const [title, setTitle] = useState('');
  const [color, setColor] = useState(BOOK_COLORS[books.length % BOOK_COLORS.length]);
  const [busy, setBusy] = useState(false);
  const t = title.trim();
  const taken = t && books.some((b) => b.title.trim().toLowerCase() === t.toLowerCase());
  const go = async () => {
    if (!t || taken || busy) return;
    setBusy(true);
    if (!(await onCreate(t.slice(0, 80), color))) setBusy(false);
  };
  return (
    <Pop at={at} label="New notebook" className="nbl-newpop" onClose={onClose}>
      <div className="nbl-pop-h">New notebook</div>
      <input className="nbl-menu-q" autoFocus value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Name it, e.g. Trip plans"
        aria-label="Notebook name" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} />
      <div className="nbl-colors" role="radiogroup" aria-label="Colour">
        {BOOK_COLORS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={COLOR_NAMES[c]} title={COLOR_NAMES[c]}
            className={`nb-color c-${c}${color === c ? ' on' : ''}`} onClick={() => setColor(c)} />
        ))}
      </div>
      {taken && <p className="nbl-pop-hint">You already have a notebook called “{t}”.</p>}
      <button type="button" className="btn primary block nbl-newpop-go" onClick={go} disabled={!t || taken || busy}>
        {busy ? 'Creating…' : 'Create and write the first page'}
      </button>
    </Pop>
  );
}

// the right-click / "…" menu: a search over the actions, the actions in three groups, and who last edited it
function ActionMenu({ at, rows, allFav, canPeek, onRun, onClose, me, myName }) {
  const ref = useRef(null);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const single = rows.length === 1;
  const items = ACTIONS
    .filter((a) => (single || !a.single) && (canPeek || !a.peek))
    .map((a) => ({ ...a, label: a.k === 'fav' ? (allFav ? 'Remove from Favorites' : 'Add to Favorites') : a.label }))
    .filter((a) => !q.trim() || a.label.toLowerCase().includes(q.trim().toLowerCase()))
    // what you type matching the start of an action comes first ("move" → Move to, before Remove from Recents)
    .map((a, i) => {
      const t = q.trim().toLowerCase();
      const l = a.label.toLowerCase();
      return { a, rank: !t || l.startsWith(t) ? 0 : l.split(' ').some((w) => w.startsWith(t)) ? 1 : 2, i };
    })
    .sort((x, y) => x.rank - y.rank || x.i - y.i)
    .map((x) => x.a);
  const phone = useMedia(PHONE); // no keyboard over the actions until Search is tapped
  const pos = usePlace(ref, at, [at, items.length]);
  useOutside(ref, onClose);
  useEffect(() => { setActive(0); }, [q]);
  const r = rows[0];
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[active]) onRun(items[active].k); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onClose(true); }
  };
  return (
    <Sheet onClose={onClose}>
    <div ref={ref} className="nbl-menu" role="menu" aria-label={single ? `Actions for ${r.name}` : `Actions for ${rows.length} pages`}
      style={pos ? { left: pos.left, top: pos.top } : { opacity: 0, left: 0, top: 0 }} onKeyDown={key}>
      <input className="nbl-menu-q" autoFocus={!phone} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search actions…"
        aria-label="Search actions" aria-activedescendant={items[active] ? `nbl-act-${items[active].k}` : undefined} />
      <div className="nbl-menu-l">Page</div>
      {items.length ? items.map((a, i) => (
        <Fragment key={a.k}>
          {i > 0 && items[i - 1].g !== a.g && <div className="nbl-menu-sep" role="separator" />}
          <button type="button" id={`nbl-act-${a.k}`} role="menuitem" tabIndex={-1} aria-keyshortcuts={a.aria}
            className={`nbl-menu-i${i === active ? ' on' : ''}${a.k === 'trash' ? ' danger' : ''}`}
            onPointerMove={() => setActive(i)} onClick={() => onRun(a.k)}>
            <I name={a.icon} size={18} /><span>{a.label}</span>{a.keys && <kbd>{a.keys}</kbd>}
          </button>
        </Fragment>
      )) : <div className="nbl-menu-none">No actions match</div>}
      <div className="nbl-menu-sep" role="separator" />
      <div className="nbl-menu-f">
        {single ? (
          <>
            <div>Last edited</div>
            <div className="nbl-menu-who">
              <span className="nbl-av sm" aria-hidden="true">{(r.n.updatedBy === me ? myName : r.n.updatedByName || '?').charAt(0).toUpperCase()}</span>
              {r.n.updatedBy === me ? myName : r.n.updatedByName || 'Someone'}
            </div>
            {r.edited && <div>{longDate(r.edited)}</div>}
            <div>{countOf(r.text)}</div>
          </>
        ) : <div>{plural(rows.length, 'page')}</div>}
      </div>
    </div>
    </Sheet>
  );
}

// ---- Activity: a "Recent activity" card. Each row: an icon for what happened, the page (or notebook), who did it,
//      what they did, and how long ago ("15H"). Phones: what they did goes under the name.
const LOG_ICON = { 'book-new': 'books', 'book-delete': 'trash', 'page-new': 'docplus', 'page-edit': 'pen', 'page-task': 'check', 'page-tear': 'trash' };
const LOG_SAYS = {
  'book-new': (w) => `${w} started this notebook`,
  'book-delete': (w) => `${w} threw this notebook away`,
  'page-new': (w, l) => `${w} wrote it in ${l.book}`,
  'page-edit': (w, l) => `${w} added to it in ${l.book}`,
  'page-task': (w) => `${w} made it a shared task`,
  'page-tear': (w, l) => `${w} tore it out of ${l.book}`,
};
export function ago(d) {
  const s = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (s < 60) return `${s}S`;
  if (s < 3600) return `${Math.floor(s / 60)}M`;
  if (s < 86400) return `${Math.floor(s / 3600)}H`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}D`;
  if (s < 365 * 86400) return `${Math.floor(s / (7 * 86400))}W`;
  return `${Math.floor(s / (365 * 86400))}Y`;
}
function Chip({ children, title }) {
  return <span className="nba-chip" title={title}>{children}</span>;
}
// The "Recent activity" list, for the notebooks and for the chat's shared tasks.
// items: [{ id, icon, kind (a class for its colour), name, who, says, at (Date), onOpen? }]
export function ActivityRows({ items, empty }) {
  return (
    <section className="nba" aria-labelledby="nba-h">
      <div className="nba-card">
        <header className="nba-h">
          <I name="activity" />
          <h2 id="nba-h">Recent activity</h2>
          {items.length > 0 && <span className="nba-n">{items.length}</span>}
        </header>
        {!items.length ? <p className="nba-empty">{empty}</p> : (
          <ol className="nba-rows">
            {items.map((it, i) => {
              const Row = it.onOpen ? 'button' : 'div';
              return (
                <li key={it.id} style={{ '--i': Math.min(i, 20) }}>
                  <Row {...(it.onOpen ? { type: 'button', onClick: it.onOpen, title: `Open ${it.name}` } : {})} className={`nba-row k-${it.kind}`}>
                    <span className="nba-l">
                      <span className="nba-ic" aria-hidden="true"><I name={it.icon || 'doc'} size={16} /></span>
                      <span className="nba-t">{it.name}</span>
                      <span className="nba-who"><span className="nbl-av sm" aria-hidden="true">{it.who.charAt(0).toUpperCase()}</span>{it.who}</span>
                    </span>
                    <span className="nba-r">
                      <span className="nba-d">{it.says}</span>
                      {it.at && <span className="nba-chip" title={longDate(it.at)}><I name="clock" size={12} />{ago(it.at)}</span>}
                    </span>
                  </Row>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
function ActivityFeed({ log, whoOf, canOpen, onOpen }) {
  const items = (log || []).map((l) => {
    const who = whoOf(l.who, l.whoName);
    return {
      id: l.id, icon: LOG_ICON[l.kind] || 'doc', kind: l.kind, who,
      name: (l.kind.startsWith('book-') ? l.book : l.page) || 'A page',
      says: (LOG_SAYS[l.kind] || ((w) => `${w} did something`))(who, l),
      at: l.at ? toDate(l.at) : null,
      onOpen: canOpen(l) ? () => onOpen(l) : undefined,
    };
  });
  return <ActivityRows items={items} empty="When either of you writes a page or starts a notebook, it shows here." />;
}

export default function NotebooksLibrary({
  notes, books, visits, chatId, user, me, myName, theirName, textOf, loading,
  tab, setTab, canPeek, onOpen, onPeek, onNewPage, log, whoOf, onOpenLog, back = null,
}) {
  const toast = useToast();
  const [gone, setGone] = useState(() => new Set()); // torn out, waiting for the Undo toast to go
  const [sel, setSel] = useState(() => new Set());
  const anchor = useRef(null);
  const [focus, setFocus] = useState(0);
  const rowEls = useRef([]);
  const gridEl = useRef(null);
  const [menu, setMenu] = useState(null); // { ids, at }
  const [iconPick, setIconPick] = useState(null); // { id, at }
  const [newBookAt, setNewBookAt] = useState(null); // New notebook, open under its button
  const [movePick, setMovePick] = useState(null); // { ids, at }
  const [moveQ, setMoveQ] = useState('');
  const [renaming, setRenaming] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filterAt, setFilterAt] = useState(null);
  const [viewAt, setViewAt] = useState(null);
  const [filter, setFilter] = useState({ who: 'any', book: 'all', when: 'any' });
  const [sort, setSort] = useState(SORT_DEFAULT);
  const [hide, setHide] = useState({}); // columns turned off in View settings
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      if (p.sort?.key) setSort(p.sort);
      if (p.hide) setHide(p.hide);
    } catch { /* defaults */ }
  }, []);
  useEffect(() => { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ sort, hide })); } catch { /* not kept */ } }, [sort, hide]);

  const bookOf = (id) => books.find((b) => b.id === id) || books[0];
  // a notebook's pages: Recents, filtered to that notebook
  const onOpenBook = (id) => { setFilter((f) => ({ ...f, book: id })); setQuery(''); setSearchOpen(false); if (tab !== 'recents') setTab('recents'); };
  const all = useMemo(() => (notes || []).filter((n) => !gone.has(n.id)).map((n) => {
    const v = visits?.[n.id] || null;
    const text = textOf(n);
    const by = n.createdBy || n.updatedBy || '';
    return {
      id: n.id, n, text,
      name: (n.title || '').trim() || text.split('\n')[0].trim() || 'Untitled',
      icon: Number.isInteger(n.icon) ? n.icon : null,
      by, byName: by === me ? myName : n.createdByName || n.updatedByName || theirName,
      book: bookOf(n.book || books[0]?.id),
      edited: n.updatedAt ? toDate(n.updatedAt) : null,
      visited: v?.at && !v.hidden ? toDate(v.at) : null,
      fav: !!v?.fav, hidden: !!v?.hidden,
    };
  }), [notes, visits, gone, books, me, myName, theirName, textOf]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = query.trim().toLowerCase();
  const rows = useMemo(() => {
    const since = filter.when === 'any' ? 0 : Date.now() - Number(filter.when) * 86400000;
    const list = all.filter((r) => (tab === 'favorites' ? r.fav : !r.hidden)
      && (!q || r.name.toLowerCase().includes(q))
      && (filter.who === 'any' || (filter.who === 'me' ? r.by === me : r.by !== me))
      && (filter.book === 'all' || r.book.id === filter.book)
      && (!since || (r.edited && r.edited.getTime() >= since)));
    const t = (d) => (d ? d.getTime() : -Infinity);
    const cmp = {
      name: (a, b) => a.name.localeCompare(b.name),
      by: (a, b) => a.byName.localeCompare(b.byName),
      src: (a, b) => a.book.title.localeCompare(b.book.title),
      edited: (a, b) => t(a.edited) - t(b.edited),
      visited: (a, b) => t(a.visited) - t(b.visited) || t(a.edited) - t(b.edited),
    }[sort.key] || (() => 0);
    return list.sort((a, b) => cmp(a, b) * sort.dir);
  }, [all, tab, q, filter, sort, me]);

  // the selection keeps only rows still on screen
  const visibleIds = rows.map((r) => r.id).join(',');
  useEffect(() => {
    setSel((s) => { const keep = new Set([...s].filter((id) => rows.some((r) => r.id === id))); return keep.size === s.size ? s : keep; });
    setFocus((f) => Math.min(f, Math.max(0, rows.length - 1)));
  }, [visibleIds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSel(new Set()); setMenu(null); }, [tab]);

  const table = tab === 'recents' || tab === 'favorites';
  const shownCols = COLS.filter((c) => c.fixed || !hide[c.id]);
  const rowsOf = (ids) => ids.map((id) => all.find((r) => r.id === id)).filter(Boolean);
  const rowIndex = (id) => rows.findIndex((r) => r.id === id);
  const toggle = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const range = (to) => {
    const from = anchor.current ?? to;
    const [a, b] = from < to ? [from, to] : [to, from];
    setSel((s) => new Set([...s, ...rows.slice(a, b + 1).map((r) => r.id)]));
  };
  const allState = !rows.length || !sel.size ? 'none' : rows.every((r) => sel.has(r.id)) ? 'all' : 'some';
  const targetIds = (id) => (id && !sel.has(id) ? [id] : [...sel]);
  const focusRow = (i) => { setFocus(i); requestAnimationFrame(() => rowEls.current[i]?.focus()); };

  // ---- the actions (the menu, the selection toolbar and the keyboard all come here)
  const bookTitle = (r) => r.book?.title || '';
  function trash(ids) {
    const rs = rowsOf(ids);
    if (!rs.length) return;
    setGone((g) => new Set([...g, ...ids]));
    setSel(new Set());
    for (const r of rs) {
      clearTimeout(pendingTrash.get(r.id));
      pendingTrash.set(r.id, setTimeout(() => {
        pendingTrash.delete(r.id);
        deleteNote(chatId, r.id)
          .then(() => logNote(chatId, user, 'page-tear', bookTitle(r), r.name))
          .catch((er) => { setGone((g) => { const n = new Set(g); n.delete(r.id); return n; }); toast(`Not torn out: ${friendlyError(er)}`, 'err'); });
      }, 6000));
    }
    const tid = toast({
      title: rs.length === 1 ? 'Page torn out' : `${rs.length} pages torn out`,
      description: rs.length === 1 ? `“${rs[0].name}”, for you both` : 'For you both',
      duration: 6000,
      action: { label: 'Undo', onClick() {
        for (const r of rs) { clearTimeout(pendingTrash.get(r.id)); pendingTrash.delete(r.id); }
        setGone((g) => { const n = new Set(g); for (const r of rs) n.delete(r.id); return n; });
        toast.close(tid);
      } },
    });
  }
  async function run(k, ids, at) {
    setMenu(null);
    const rs = rowsOf(ids);
    if (!rs.length) return;
    const one = rs[0];
    try {
      if (k === 'fav') {
        const on = !rs.every((r) => r.fav);
        await setNotesFav(user.uid, chatId, ids, on);
        toast(on ? (rs.length === 1 ? 'Added to Favorites' : `${rs.length} pages added to Favorites`) : 'Removed from Favorites');
      } else if (k === 'hide') {
        await hideFromRecents(user.uid, chatId, ids, true);
        setSel(new Set());
        const tid = toast({
          title: rs.length === 1 ? 'Removed from Recents' : `${rs.length} pages removed from Recents`,
          duration: 6000,
          description: rs.length === 1 ? 'The page itself is still in its notebook.' : 'The pages themselves are still in their notebooks.',
          action: { label: 'Undo', onClick() { hideFromRecents(user.uid, chatId, ids, false).catch(() => {}); toast.close(tid); } },
        });
      } else if (k === 'icon') {
        setIconPick({ id: one.id, at: at || iconAt(one.id) });
      } else if (k === 'rename') {
        setRenaming(one.id);
      } else if (k === 'tab') {
        for (const r of rs) window.open(pageUrl(r.id), '_blank', 'noopener');
      } else if (k === 'peek') {
        onPeek(one.id);
      } else if (k === 'link') {
        await navigator.clipboard.writeText(rs.map((r) => pageUrl(r.id)).join('\n'));
        toast(rs.length === 1 ? 'Link copied' : `${rs.length} links copied`);
      } else if (k === 'move') {
        setMoveQ('');
        setMovePick({ ids, at: at || iconAt(one.id) });
      } else if (k === 'trash') {
        trash(ids);
      }
    } catch (er) {
      toast(`Couldn't do that: ${friendlyError(er)}`, 'err');
    }
  }
  const iconAt = (id) => {
    const el = rowEls.current[rowIndex(id)]?.querySelector('.nbl-name');
    const r = el?.getBoundingClientRect();
    return r ? { rect: r } : { x: window.innerWidth / 2, y: window.innerHeight / 3 };
  };
  const openMenu = (ids, at) => { if (ids.length) setMenu({ ids, at }); };

  async function saveName(r, value) {
    setRenaming(null);
    const v = value.trim();
    if (v === (r.n.title || '').trim()) return;
    try { await renameNote(chatId, r.id, user, v); } catch (er) { toast(`Not renamed: ${friendlyError(er)}`, 'err'); }
  }

  // ---- keyboard on the table
  const onGridKey = (e) => {
    if (e.target.closest('input, .nbl-menu, .nbl-pop') || !rows.length) return;
    const r = rows[focus];
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(Math.min(rows.length - 1, focus + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusRow(Math.max(0, focus - 1)); }
    else if (e.key === 'Enter' && ctrl && e.shiftKey) { e.preventDefault(); run('tab', targetIds(r?.id)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (r) onOpen(r.id); }
    else if (e.key === ' ') { e.preventDefault(); if (r) { toggle(r.id); anchor.current = focus; } }
    else if (e.key === 'Delete') { e.preventDefault(); trash(targetIds(sel.size ? null : r?.id)); }
    else if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
      e.preventDefault();
      const box = rowEls.current[focus]?.getBoundingClientRect();
      if (r && box) openMenu(targetIds(r.id), { x: box.left + 40, y: box.bottom });
    } else if (e.key === 'Escape' && sel.size) { e.preventDefault(); setSel(new Set()); }
    else if (ctrl && e.shiftKey && (e.key === 'R' || e.key === 'r')) { e.preventDefault(); if (r) setRenaming(r.id); }
    else if (ctrl && e.shiftKey && (e.key === 'P' || e.key === 'p')) { e.preventDefault(); if (r) run('move', targetIds(r.id)); }
  };

  const at = (e) => ({ rect: e.currentTarget.getBoundingClientRect() });
  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === 'name' || key === 'by' || key === 'src' ? 1 : -1 }));
  const filtered = filter.who !== 'any' || filter.book !== 'all' || filter.when !== 'any';
  const menuRows = menu ? rowsOf(menu.ids) : [];

  return (
    <div className="board-wrap nbl">
      <BackLink back={back} />
      <header className="nbl-head">
        <h1>Notebooks</h1>
        {/* New notebook is the one action here, on the Notebooks page and in Notebooks opened from the chat (it starts the notebook's first page) */}
        <div className="nbl-head-r">
          <button type="button" className="btn primary nbl-new nbl-newbook-btn" title="Start a new notebook" aria-expanded={!!newBookAt}
            onClick={(e) => setNewBookAt(newBookAt ? null : { rect: e.currentTarget.getBoundingClientRect() })}>
            <I name="bookplus" size={16} /><span>New notebook</span>
          </button>
        </div>
      </header>

      <div className="nbl-bar">
        {table && sel.size > 0 && (
          <div className="nbl-selbar" role="toolbar" aria-label="Selected pages">
            <span className="nbl-selbar-n">{sel.size} selected</span>
            <button type="button" className="nbl-ib" aria-label="Delete selected" title="Tear out" onClick={() => trash([...sel])}><I name="trash" /></button>
            <button type="button" className="nbl-ib" aria-label="More actions" aria-haspopup="menu"
              onClick={(e) => openMenu([...sel], at(e))}><I name="more" /></button>
          </div>
        )}
        <div className="nbl-tabs" role="tablist" aria-label="Pages">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`nbl-tab${tab === t.id ? ' on' : ''}`}
              onClick={() => setTab(t.id)}>
              <I name={t.icon} />{t.label}
            </button>
          ))}
        </div>
        {table && (
          <div className="nbl-tools">
            {searchOpen && (
              <input className="nbl-q" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by page name"
                aria-label="Search by page name" onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); setSearchOpen(false); } }}
                onBlur={() => { if (!query.trim()) setSearchOpen(false); }} />
            )}
            <button type="button" className={`nbl-ib${filtered ? ' lit' : ''}`} aria-label="Filter" title="Filter" aria-expanded={!!filterAt}
              onClick={(e) => setFilterAt(filterAt ? null : at(e))}><I name="filter" /></button>
            {!searchOpen && (
              <button type="button" className="nbl-ib" aria-label="Search" title="Search" onClick={() => setSearchOpen(true)}><I name="search" /></button>
            )}
            <button type="button" className="nbl-ib" aria-label="View settings" title="View settings" aria-expanded={!!viewAt}
              onClick={(e) => setViewAt(viewAt ? null : at(e))}><I name="sliders" /></button>
          </div>
        )}
      </div>

      <div className="page-body nbl-body">
        {!table ? (
          <ActivityFeed log={log} whoOf={whoOf}
            onOpen={(l) => { if (l.kind.startsWith('book-')) { const b = books.find((x) => x.title === l.book); if (b) onOpenBook(b.id); } else onOpenLog(l); }}
            canOpen={(l) => !l.kind.endsWith('tear') && !l.kind.endsWith('delete') && (l.kind.startsWith('book-')
              ? books.some((b) => b.title === l.book)
              : all.some((r) => r.name === l.page))} />
        ) : loading ? null : !rows.length ? (
          <p className="nbl-empty">
            {q ? `No page matches “${query.trim()}”.`
              : filtered ? 'No pages match these filters.'
                : tab === 'favorites' ? 'No favourite pages yet — open a page’s “…” menu and choose Add to Favorites.'
                  : 'No recent pages yet — pages you open will show up here.'}
          </p>
        ) : (
          <div className="nbl-scroll">
            <table ref={gridEl} className="nbl-t" role="grid" aria-label={tab === 'favorites' ? 'Favourite pages' : 'Recent pages'}
              aria-multiselectable="true" onKeyDown={onGridKey}>
              <thead>
                <tr>
                  <th className="nbl-cb-c" scope="col">
                    <button type="button" role="checkbox" aria-checked={allState === 'all' ? 'true' : allState === 'some' ? 'mixed' : 'false'}
                      aria-label={allState === 'all' ? 'Clear the selection' : 'Select all pages'}
                      className={`nbl-cb${allState !== 'none' ? ' on' : ''}${sel.size ? ' shown' : ''}`}
                      onClick={() => setSel(allState === 'all' ? new Set() : new Set(rows.map((r) => r.id)))}>
                      {allState === 'all' ? <I name="check" size={12} sw={3} /> : allState === 'some' ? <I name="minus" size={12} sw={3} /> : null}
                    </button>
                  </th>
                  {shownCols.map((c) => (
                    <th key={c.id} scope="col" className={`nbl-c-${c.id}`}
                      aria-sort={sort.key === c.id ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                      <button type="button" className="nbl-th" onClick={() => sortBy(c.id)}>
                        <I name={c.icon} /><span>{c.label}</span>
                        {sort.key === c.id && <I name={sort.dir > 0 ? 'up' : 'down'} size={13} sw={2} />}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const on = sel.has(r.id);
                  const menuOn = menu?.ids.includes(r.id);
                  return (
                    <tr key={r.id} ref={(el) => { rowEls.current[i] = el; }} tabIndex={i === focus ? 0 : -1} aria-selected={on}
                      className={`nbl-row${on ? ' is-sel' : ''}${menuOn ? ' menu-on' : ''}`}
                      onFocus={(e) => { if (e.target === e.currentTarget) setFocus(i); }}
                      onClick={(e) => {
                        if (e.shiftKey) { e.preventDefault(); range(i); return; }
                        if (e.ctrlKey || e.metaKey) { toggle(r.id); anchor.current = i; return; }
                        if (e.altKey && canPeek) { onPeek(r.id); return; }
                        setFocus(i);
                      }}
                      onContextMenu={(e) => { e.preventDefault(); setFocus(i); openMenu(targetIds(r.id), { x: e.clientX, y: e.clientY }); }}>
                      <td className="nbl-cb-c">
                        <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${r.name}`} tabIndex={-1}
                          className={`nbl-cb${on ? ' on' : ''}${sel.size ? ' shown' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (e.shiftKey) range(i); else toggle(r.id);
                            anchor.current = i;
                            setFocus(i);
                          }}>
                          {on && <I name="check" size={12} sw={3} />}
                        </button>
                      </td>
                      {shownCols.map((c) => {
                        if (c.id === 'name') {
                          return (
                            <td key="name" className="nbl-c-name">
                              <div className="nbl-name">
                                <span className="nbl-pi" aria-hidden="true"
                                  style={r.icon !== null ? { background: ICON_COLORS[r.icon] } : undefined}>
                                  {r.icon !== null ? (r.name.charAt(0) || 'U').toUpperCase() : <I name="doc" />}
                                </span>
                                {renaming === r.id ? (
                                  <input className="nbl-rename" autoFocus defaultValue={r.n.title || ''} placeholder={r.name} aria-label="Page name"
                                    onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') { e.preventDefault(); saveName(r, e.target.value); focusRow(i); }
                                      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRenaming(null); focusRow(i); }
                                    }}
                                    onBlur={(e) => { if (renaming === r.id) saveName(r, e.target.value); }} />
                                ) : (
                                  <button type="button" className="nbl-open" tabIndex={-1} title={r.name}
                                    onClick={(e) => { if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return; e.stopPropagation(); onOpen(r.id); }}>
                                    {r.name}
                                  </button>
                                )}
                                {r.fav && <span className="nbl-fav" title="In Favorites"><I name="star" size={13} /></span>}
                                {renaming !== r.id && (
                                  <button type="button" className="nbl-more" tabIndex={-1} aria-label={`More actions for ${r.name}`} aria-haspopup="menu"
                                    onClick={(e) => { e.stopPropagation(); setFocus(i); openMenu(targetIds(r.id), at(e)); }}>
                                    <I name="more" />
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        }
                        if (c.id === 'by') {
                          return (
                            <td key="by" className="nbl-c-by">
                              <span className="nbl-who"><span className="nbl-av" aria-hidden="true">{(r.byName || '?').charAt(0).toUpperCase()}</span>
                                <span className="nbl-ell">{r.byName}</span></span>
                            </td>
                          );
                        }
                        if (c.id === 'src') {
                          return (
                            <td key="src" className="nbl-c-src">
                              <button type="button" tabIndex={-1} className={`nbl-src c-${r.book?.color || 'mint'}`} title={`Open ${r.book?.title}`}
                                onClick={(e) => { e.stopPropagation(); onOpenBook(r.book.id); }}>
                                <span className="nb-dot" aria-hidden="true" /><span className="nbl-ell">{r.book?.title}</span>
                              </button>
                            </td>
                          );
                        }
                        if (c.id === 'edited') return <td key="edited" className="nbl-c-edited">{r.edited ? shortDate(r.edited) : '—'}</td>;
                        return <td key="visited" className="nbl-c-visited">{r.visited ? visitLabel(r.visited) : '—'}</td>;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {menu && menuRows.length > 0 && (
        <ActionMenu at={menu.at} rows={menuRows} allFav={menuRows.every((r) => r.fav)} canPeek={canPeek} me={me} myName={myName}
          onRun={(k) => run(k, menu.ids, k === 'icon' || k === 'move' ? iconAt(menu.ids[0]) : null)}
          onClose={(viaKey) => { setMenu(null); if (viaKey === true) focusRow(focus); }} />
      )}

      {iconPick && (
        <Pop at={iconPick.at} label="Page icon" className="nbl-icons" onClose={() => setIconPick(null)}>
          <div className="nbl-pop-h">Icon colour</div>
          <div className="nbl-icon-row">
            {ICON_COLORS.map((c, i) => (
              <button key={c} type="button" className="nbl-icon-sw" style={{ background: c }} aria-label={`Colour ${i + 1}`}
                onClick={() => { setIconPick(null); setNotesIcon(chatId, [iconPick.id], user, i).catch((er) => toast(`Not changed: ${friendlyError(er)}`, 'err')); }} />
            ))}
          </div>
          <button type="button" className="nbl-pop-i" onClick={() => { setIconPick(null); setNotesIcon(chatId, [iconPick.id], user, null).catch(() => {}); }}>
            <I name="close" size={14} />Remove icon
          </button>
        </Pop>
      )}

      {newBookAt && (
        <NewBookPop at={newBookAt} books={books} onClose={() => setNewBookAt(null)}
          onCreate={async (title, color) => {
            try {
              const id = await createNotebook(chatId, user, title, color);
              setNewBookAt(null);
              toast(`Notebook “${title}” started`);
              onNewPage(id);
              return true;
            } catch (er) { toast(`Not created: ${friendlyError(er)}`, 'err'); return false; }
          }} />
      )}

      {movePick && (
        <Pop at={movePick.at} label="Move to a notebook" className="nbl-moveto" onClose={() => setMovePick(null)}>
          <input className="nbl-menu-q" autoFocus value={moveQ} onChange={(e) => setMoveQ(e.target.value)} placeholder="Move to a notebook…" aria-label="Find a notebook, or name a new one"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.parentElement.querySelector('.nbl-pop-i')?.click(); } }} />
          {books.filter((b) => !moveQ.trim() || b.title.toLowerCase().includes(moveQ.trim().toLowerCase())).map((b) => (
            <button key={b.id} type="button" className={`nbl-pop-i c-${b.color || 'mint'}`}
              onClick={async () => {
                const ids = movePick.ids;
                setMovePick(null);
                try {
                  await moveNotes(chatId, ids, user, b.id);
                  toast(ids.length === 1 ? `Moved to ${b.title}` : `${ids.length} pages moved to ${b.title}`);
                } catch (er) { toast(`Not moved: ${friendlyError(er)}`, 'err'); }
              }}>
              <span className="nb-dot" aria-hidden="true" />{b.title}
            </button>
          ))}
          {moveQ.trim() && !books.some((b) => b.title.trim().toLowerCase() === moveQ.trim().toLowerCase()) ? (
            <button type="button" className="nbl-pop-i nbl-newbook"
              onClick={async () => {
                const ids = movePick.ids;
                const title = moveQ.trim().slice(0, 80);
                setMovePick(null);
                try {
                  const id = await createNotebook(chatId, user, title, BOOK_COLORS[books.length % BOOK_COLORS.length]);
                  await moveNotes(chatId, ids, user, id);
                  toast(ids.length === 1 ? `Moved to the new notebook “${title}”` : `${ids.length} pages moved to the new notebook “${title}”`);
                } catch (er) { toast(`Not moved: ${friendlyError(er)}`, 'err'); }
              }}>
              <I name="plus" size={14} sw={2.2} />New notebook “{moveQ.trim()}”
            </button>
          ) : !moveQ.trim() && <p className="nbl-pop-hint">Type a name to start a new notebook.</p>}
        </Pop>
      )}

      {filterAt && (
        <Pop at={filterAt} label="Filter pages" className="nbl-filter" onClose={() => setFilterAt(null)}>
          <label>Created by
            <select value={filter.who} onChange={(e) => setFilter((f) => ({ ...f, who: e.target.value }))}>
              <option value="any">Anyone</option><option value="me">You</option><option value="them">{theirName}</option>
            </select>
          </label>
          <label>Source
            <select value={filter.book} onChange={(e) => setFilter((f) => ({ ...f, book: e.target.value }))}>
              <option value="all">Every notebook</option>
              {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
            </select>
          </label>
          <label>Last edited
            <select value={filter.when} onChange={(e) => setFilter((f) => ({ ...f, when: e.target.value }))}>
              <option value="any">Any time</option><option value="1">Past day</option><option value="7">Past 7 days</option><option value="30">Past 30 days</option>
            </select>
          </label>
          {filtered && <button type="button" className="nbl-pop-i" onClick={() => setFilter({ who: 'any', book: 'all', when: 'any' })}>Clear filters</button>}
        </Pop>
      )}

      {viewAt && (
        <Pop at={viewAt} label="View settings" className="nbl-view" onClose={() => setViewAt(null)}>
          <div className="nbl-pop-h">Columns</div>
          {COLS.filter((c) => !c.fixed).map((c) => (
            <label key={c.id} className="nbl-check">
              <input type="checkbox" checked={!hide[c.id]} onChange={() => setHide((h) => ({ ...h, [c.id]: !h[c.id] }))} />{c.label}
            </label>
          ))}
          <div className="nbl-pop-h">Sort by</div>
          <label>
            <select value={`${sort.key}:${sort.dir}`} aria-label="Sort by"
              onChange={(e) => { const [key, dir] = e.target.value.split(':'); setSort({ key, dir: Number(dir) }); }}>
              <option value="visited:-1">Last visited, newest first</option>
              <option value="edited:-1">Last edited, newest first</option>
              <option value="name:1">Page name, A to Z</option>
              <option value="by:1">Created by</option>
              <option value="src:1">Source</option>
              {!['visited:-1', 'edited:-1', 'name:1', 'by:1', 'src:1'].includes(`${sort.key}:${sort.dir}`) && (
                <option value={`${sort.key}:${sort.dir}`}>{COLS.find((c) => c.id === sort.key)?.label}, {sort.dir > 0 ? 'ascending' : 'descending'}</option>
              )}
            </select>
          </label>
        </Pop>
      )}
    </div>
  );
}
