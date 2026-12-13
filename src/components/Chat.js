'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_MESSAGE, MAX_TASK_TEXT, MAX_VOICE_B64, MAX_VOICE_SECS, STICKER_PREVIEW, VOICE_PREVIEW,
  BOOK_COLORS, MAIN_BOOK, addTask, createNotebook, deleteMessage, deleteNote, deleteNotebook, editMessage, emailOf, logNote, visitNote, watchNoteVisits,
  watchNoteLog, watchNotebooks, addTaskLink, deleteTask, removeTaskLink, isUnplaced, markChatRead, myPartnerEmail, nameOf, sendMessage, sendSticker,
  newNoteId, sendTaskCard, sendVoiceNote, setTyping, startChat, taskPreview, updateTask, watchNotes, watchPerson, watchTasks,
} from '@/lib/data';
import { addDays, byDue, dueLabel, isOverdue, monthLabel, rangeLabel, time12, todayKey } from '@/lib/dates';
import { stepsPatch } from '@/lib/steps';
import TaskDetails from './TaskDetails';
import Select, { inDropdown } from './Select';
import { friendlyError } from '@/lib/firebase';
import { EMAIL_RE, roleLabel } from '@/lib/permissions';
import { Avatar, colorFor, displayName, nickOf, toDate } from '@/lib/people';
import { stickerLabel, stickerOf, stickerSrc } from '@/lib/stickerPacks';
import { importStickers, setFav, takeSharedStickers, touchSticker, useMyStickers } from '@/lib/stickers';
import { callPreview, callText } from '@/lib/calls';
import { CallIcon } from './CallScreen';
import BackLink from './BackLink';
import EmojiPicker from './EmojiPicker';
import Loading, { Spinner } from './Loading';
import { useToast } from './Toast';
import useNoteSaver from './useNoteSaver';
import NotebookPage from './NotebookPage';
import NotebooksLibrary from './NotebooksLibrary';

const EDIT_MINS = 180; // your own messages can be edited for 3 hours, read (blue ✓✓) or not; firestore.rules agrees
const TYPING_MS = 6000; // "typing…" shows while their last keystroke is this recent
const GROUP_MS = 5 * 60 * 1000; // messages this close together from one person form a group (one tail)

const ms = (ts) => (ts ? toDate(ts).getTime() : 0);
const pad = (n) => String(n).padStart(2, '0');
const mmss = (s) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
const clock = (d) => `${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

// Today / Yesterday / Monday (this week) / 30 October 2026
export function dayLabel(d, now = new Date()) {
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

// "online", "last seen today at 9:41 PM", "last seen yesterday at …", "last seen 30 October 2026"
function seenLabel(p) {
  if (!p) return '';
  const at = p.lastSeen ? toDate(p.lastSeen) : null;
  if (p.online !== false && at && Date.now() - at.getTime() < 6 * 60 * 1000) return 'online';
  if (!at) return '';
  const day = dayLabel(at);
  if (day === 'Today') return `last seen today at ${clock(at)}`;
  if (day === 'Yesterday') return `last seen yesterday at ${clock(at)}`;
  return `last seen ${day}${/\d{4}$/.test(day) ? '' : ` at ${clock(at)}`}`;
}

// WhatsApp's list time: 9:41 PM today, Yesterday, the weekday this week, else 30/10/2026
function listTime(ts) {
  if (!ts) return '';
  const d = toDate(ts);
  const day = dayLabel(d);
  if (day === 'Today') return clock(d);
  if (day === 'Yesterday' || !/\d/.test(day)) return day;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

// Only emoji (a few): shown big, like WhatsApp
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u;
// a message as one line: a voice note or a sticker by what it is, otherwise its text
const previewOf = (m) => (m.audio ? VOICE_PREVIEW : m.sticker ? STICKER_PREVIEW : m.call ? callPreview(m.call) : m.task ? taskPreview(m.task) : m.text);
const quoteOf = (m) => ({ id: m.id, text: previewOf(m).slice(0, 300), from: m.from });
const bigEmoji = (t) => EMOJI_ONLY.test(t) && !/\d|#|\*/.test(t) && [...t.replace(/\s|‍|️/g, '')].length <= 6;

// ---- search: messages whose text contains q (any case); the text split around each match
export const matchesOf = (messages, q) => {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  return (messages || []).filter((m) => !m.deleted && !m.audio && !m.sticker && !m.call && !m.task && m.text.toLowerCase().includes(t));
};

// ---- shared tasks in the chat: a card points at a task on a list you both have ({ listId, id, text })
const CAN_WRITE = ['owner', 'write', 'readwrite', 'partner'];
// the lists a task from this chat can go on: to-do lists I can add to that the other person can open too
export function chatListsFor(lists, other) {
  const partner = myPartnerEmail();
  return (lists || []).filter((l) => l.kind !== 'letter' && !l.archived && !l.calOwner && !isUnplaced(l) && CAN_WRITE.includes(l.role)
    && (l.ownerEmail === other || (l.memberEmails || []).includes(other)
      || (partner === other && (l.role === 'partner' || (l.role === 'owner' && !l.partnerOff)))));
}
const LIST_KEY = 'chat-task-list'; // the list tasks from the chat went on last, on this device
// the tasks of every list a card points at, and of the lists we share (listIds), live:
// { [listId]: { map: Map(id → task) } or { err: true } }
function useCardTasks(messages, listIds) {
  const ids = useMemo(() => [...new Set([...(messages || []).filter((m) => m.task && !m.deleted).map((m) => m.task.listId), ...listIds])].sort(),
    [messages, listIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = ids.join(',');
  const [byList, setByList] = useState({});
  useEffect(() => {
    const offs = ids.map((id) => watchTasks(id,
      (ts) => setByList((s) => ({ ...s, [id]: { map: new Map(ts.map((t) => [t.id, t])) } })),
      () => setByList((s) => ({ ...s, [id]: { err: true } }))));
    return () => offs.forEach((off) => off?.());
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return byList;
}
// a card, as it is now: state is loading, ok, gone (the task was deleted) or locked (a list I can't open)
function cardOf(ref, byList, lists) {
  const list = (lists || []).find((l) => l.id === ref.listId) || null;
  const e = byList[ref.listId];
  if (!e) return { ref, list, state: 'loading' };
  if (e.err) return { ref, list, state: 'locked' };
  const task = e.map.get(ref.id);
  return { ref, list, task, state: task ? 'ok' : 'gone', canTick: !!(task && list && CAN_WRITE.includes(list.role)) };
}
// when a task was ticked off: 9:40 PM today, else Yesterday / Monday / 30 October 2026
const doneWhen = (t) => {
  if (!t.updatedAt) return 'done';
  const d = toDate(t.updatedAt);
  const day = dayLabel(d);
  return day === 'Today' ? clock(d) : day;
};
const dueOf = (t) => (t.month ? new Date(`${t.month}-01T12:00`).toLocaleDateString('en-GB', { month: 'long' })
  : t.due ? `${dueLabel(t.due)}${t.start ? ` ${time12(t.start)}` : ''}` : '');
export function splitMatch(text, q) {
  const t = q.trim().toLowerCase();
  if (!t) return [{ s: text }];
  const out = [];
  const low = text.toLowerCase();
  let i = 0;
  for (let at = low.indexOf(t); at >= 0; at = low.indexOf(t, i)) {
    if (at > i) out.push({ s: text.slice(i, at) });
    out.push({ s: text.slice(at, at + t.length), hit: true });
    i = at + t.length;
  }
  if (i < text.length) out.push({ s: text.slice(i) });
  return out;
}
function Hl({ text, q }) {
  return splitMatch(text, q).map((p, i) => (p.hit ? <mark key={i}>{p.s}</mark> : p.s));
}

// Web addresses in a message become links (http/https only)
const URL_RE = /\b(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;
function Linked({ text }) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0].replace(/[.,!?)\]]+$/, '');
    if (m.index > last) out.push(text.slice(last, m.index));
    const href = url.startsWith('http') ? url : `https://${url}`;
    out.push(<a key={m.index} href={href} target="_blank" rel="noopener noreferrer">{url}</a>);
    last = m.index + url.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const Ic = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  dots: <><circle cx="12" cy="5" r="1.6" fill="currentColor" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /><circle cx="12" cy="19" r="1.6" fill="currentColor" /></>,
  newChat: <><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z" /><path d="M12 8.5v7M8.5 12h7" /></>,
  back: <path d="M19 12H5M11 18l-6-6 6-6" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  up: <path d="m6 15 6-6 6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  smile: <><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  trash: <><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M6.5 7l.9 12.1A2 2 0 0 0 9.4 21h5.2a2 2 0 0 0 2-1.9L17.5 7M10 11v6M14 11v6" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  addTask: <><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" /><path d="m8.5 11.5 2.5 2.5 5-5M18 2v6M15 5h6" /></>,
  addBox: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8.5v7M8.5 12h7" /></>,
  chat: <><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z" /><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" /></>,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  check: <path d="M20 6 9 17l-5-5" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  done: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  book: <><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6M9 10.5h6" /></>,
};
const Svg = ({ name, size = 20, sw = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{Ic[name]}</svg>
);

// A small ⋮ menu
function DotsMenu({ items, label }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => !box.current?.contains(e.target) && setOpen(false);
    const key = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <span className="wa-menu" ref={box}>
      <button type="button" className="wa-ic" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}><Svg name="dots" /></button>
      {open && (
        <span className="wa-menu-pop" role="menu">
          {items.filter(Boolean).map((it) => (it.heading ? (
            <span key={`h-${it.heading}`} className={['wa-menu-h', it.className].filter(Boolean).join(' ')} role="presentation">{it.heading}</span>
          ) : it.checked !== undefined ? (
            <button key={it.label} type="button" role="menuitemradio" aria-checked={it.checked} className={['wa-menu-pick', it.className].filter(Boolean).join(' ')}
              onClick={() => { setOpen(false); it.onClick(); }}>
              <span>{it.label}</span>{it.checked && <Svg name="check" size={16} />}
            </button>
          ) : (
            <button key={it.label} type="button" role="menuitem" className={it.className} onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>
          )))}
        </span>
      )}
    </span>
  );
}

// The Chat page, like WhatsApp:
//   computers: the Chats list on the left, the open conversation on the right (a welcome panel until one is opened)
//   phones: the Chats list, then the conversation as the next page (‹ or the phone's Back returns to the list)
// lists: my lists and letters (for "Lists you share" in Contact info) · onOpenList(id): open one of them
// nicks (when the chat is with my partner): { mine: what I saved them as, theirs: what they saved me as }
export default function Chat({ api, calls, user, contacts, back, lists = [], onOpenList, nicks = null }) {
  const toast = useToast();
  const fromNote = () => new URLSearchParams(window.location.search).get('chat') === '1'; // opened from a notification
  const [inConv, setInConv] = useState(fromNote); // phones: the conversation page is showing
  const [selected, setSelected] = useState(fromNote); // computers: the conversation is open on the right
  const [info, setInfo] = useState(false); // Contact info
  const [jumpTo, setJumpTo] = useState(null); // a message to scroll to once the conversation is open
  const [taskFirst, setTaskFirst] = useState(false); // opened from "Add shared task": + Task already on
  const [person, setPerson] = useState(null);
  const { other } = api;
  useEffect(() => (other ? watchPerson(other, setPerson) : undefined), [other]);

  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 861px)');
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // phones: the conversation is a step in the history, so Back returns to the list
  useEffect(() => {
    const onPop = () => { setInConv(!!window.history.state?.chatConv); setInfo(false); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const open = (messageId = null, withTask = false) => {
    setJumpTo(messageId);
    setTaskFirst(withTask);
    if (wide) { setSelected(true); return; }
    if (inConv) return;
    const st = window.history.state || {};
    window.history.pushState({ ...st, depth: (st.depth || 0) + 1, chatConv: true }, '', window.location.href);
    setInConv(true);
  };
  const closeConv = () => {
    setInfo(false);
    if (window.history.state?.chatConv) window.history.back();
    else setInConv(false);
  };

  if (api.chat === undefined) return <div className="chat-page"><Loading variant="page" hint="Opening your chat" /></div>;
  if (!api.chat) return <StartChat user={user} contacts={contacts} back={back} />;

  const name = nickOf(other) || api.chat.names?.[other] || person?.displayName || (other || '').split('@')[0];
  const markRead = () => (api.unread ? markChatRead(api.chatId, user).then(() => toast('Marked as read')).catch(() => {}) : toast('No unread messages', 'info'));
  const listEl = (
    <ChatList api={api} user={user} person={person} name={name} active={wide && selected}
      onOpen={open} onMarkRead={markRead} onInfo={() => { open(); setInfo(true); }}
      onNewChat={() => toast(`This is your private chat with ${name}. Only two people can chat here.`, 'info')} />
  );
  // computers: the conversation takes the Chats list's place (← goes back to it), with Shared Tasks beside it
  const conv = (rail) => (
    <Conversation key="conv" api={api} calls={calls} user={user} person={person} name={name} showBack
      back={{ label: 'Chats', onClick: wide ? () => { setSelected(false); setInfo(false); } : closeConv }}
      jumpTo={jumpTo} onJumped={() => setJumpTo(null)} onInfo={() => setInfo(true)}
      lists={lists} onOpenList={onOpenList} startTask={taskFirst} rail={rail} nicks={nicks} />
  );
  const infoEl = (
    <ContactInfo name={name} other={other} person={person} lists={lists} onClose={() => setInfo(false)}
      onOpenList={onOpenList} />
  );

  if (wide) {
    if (selected) {
      return (
        <div className={info ? 'chat-page chat-shell wide in-conv with-info' : 'chat-page chat-shell wide in-conv'}>
          {conv(!info)}
          {info && infoEl}
        </div>
      );
    }
    return (
      <div className="chat-page chat-shell wide">
        {listEl}
        <ChatWelcome name={name} onOpen={() => open()} onAddTask={() => open(null, true)} />
      </div>
    );
  }
  return (
    <div className="chat-page chat-shell">
      {!inConv ? listEl : info ? infoEl : conv(false)}
    </div>
  );
}

// Computers, before a chat is opened: add a shared task, or open the chat
function ChatWelcome({ name, onOpen, onAddTask }) {
  return (
    <section className="chat-welcome">
      <h2 className="sr-only">No conversation open</h2>
      <div className="cw-acts">
        <button type="button" className="cw-act" onClick={onAddTask}>
          <span className="cw-act-ic" aria-hidden="true"><Svg name="addBox" size={28} /></span>
          <span>Add shared task</span>
        </button>
        <button type="button" className="cw-act" onClick={onOpen}>
          <span className="cw-act-ic" aria-hidden="true"><Svg name="chat" size={28} /></span>
          <span>Open {name} chat</span>
        </button>
      </div>
      <p className="chat-welcome-lock">
        <span className="cwl-ic" aria-hidden="true"><Svg name="lock" size={14} /></span>
        <span><b>Your private partner space.</b> Only the two of you can read it.</span>
      </p>
    </section>
  );
}

// The notepad and notebook: + Task (or the 📓 in the header) opens it over the conversation (the whole screen on
// phones), made like a paper pad: a spiral at the top, a cream ruled page with a red margin, handwriting, the date in
// the corner. Everything written is saved as it's written into the chat's shared Notebook
// (chats/{chatId}/notes), as one notebook page that both of you can open again, keep writing in, or tear out.
// On a page, like a real pad:
//   ☐ checklists (click a box to tick it), • bullets and 1. numbered lists that carry on when you press Enter
//   blue, black or red ink · more sheets to flip through · tear a sheet off (and Undo)
// Add task turns the page into a shared task (its title, and the rest as the task's notes); the page stays in the Notebook.
// Ctrl+Enter adds; Esc closes.
const MAX_NOTES = 2000;
const INKS = [['blue', 'Blue ink'], ['black', 'Black ink'], ['red', 'Red ink']];
const PREFIX = /^(☐ |☑ |• |\d+\. )/;
const lineAt = (v, pos) => {
  const start = v.lastIndexOf('\n', pos - 1) + 1;
  const nl = v.indexOf('\n', pos);
  return { start, end: nl < 0 ? v.length : nl };
};
// all the lines the selection touches: [{ start, end }]
const linesIn = (v, a, b) => {
  const out = [];
  let p = a;
  for (;;) {
    const l = lineAt(v, p);
    out.push(l);
    if (l.end >= b || l.end >= v.length) break;
    p = l.end + 1;
  }
  return out;
};
const padDate = (d = new Date()) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const hasWriting = (n) => !!(n.title.trim() || n.pages.some((p) => p.trim()));
const BOOK_KEY = 'chat-notebook'; // the notebook open last, on this device
const MAIN_TITLE = 'Our notebook';
const bookOfNote = (n) => n.book || MAIN_BOOK;
// a page's text for its card: a page written as blocks keeps # / > / --- markers in its text; the card shows them plainly
const cardText = (n) => (n.pages || []).join('\n').trim().split('\n').map((l) => (l.trim() === '---' ? '—' : l.replace(/^#{1,3} /, '').replace(/^> /, ''))).join('\n');
// what each of us did, as a line: "Wifey wrote “Brunch plan” in Our notebook"
const LOG_TEXT = {
  'book-new': (l) => <>started the notebook <b>{l.book}</b></>,
  'book-delete': (l) => <>threw away the notebook <b>{l.book}</b></>,
  'page-new': (l) => <>wrote <b>{l.page || 'a page'}</b> in {l.book}</>,
  'page-edit': (l) => <>wrote more in <b>{l.page || 'a page'}</b> ({l.book})</>,
  'page-task': (l) => <>made <b>{l.page}</b> a shared task</>,
  'page-tear': (l) => <>tore <b>{l.page || 'a page'}</b> out of {l.book}</>,
};

function TaskNotepad({ start, notes, books, log, chatId, user, lists, listId, me, name, reply, replyName, onClose, onAdd, onOpenList, onOpenPage, inline = false }) {
  const toast = useToast();
  // write: the notepad · pages: one notebook's pages · shelf: all the notebooks · log: what each of us did
  const [view, setView] = useState(start.view === 'book' ? 'shelf' : start.view === 'log' ? 'log' : start.view === 'pages' ? 'pages' : 'write');
  const [bookId, setBookIdState] = useState(() => {
    if (start.bookId) return start.bookId;
    try { return localStorage.getItem(BOOK_KEY) || MAIN_BOOK; } catch { return MAIN_BOOK; }
  });
  const setBookId = (id) => { setBookIdState(id); try { localStorage.setItem(BOOK_KEY, id); } catch { /* not kept */ } };
  const allBooks = useMemo(() => [{ id: MAIN_BOOK, title: MAIN_TITLE, color: 'mint' }, ...(books || [])], [books]);
  const bookOf = (id) => allBooks.find((b) => b.id === id) || allBooks[0];
  const book = bookOf(bookId);
  useEffect(() => { if (books && !allBooks.some((b) => b.id === bookId)) setBookId(MAIN_BOOK); }, [books]); // eslint-disable-line react-hooks/exhaustive-deps
  const [newBook, setNewBook] = useState(null); // starting a notebook: { title, color }
  // the page being written: { id, created (in the Notebook already), book, title, pages, ink, task }
  const blank = (title = '', b = bookId) => ({ id: newNoteId(chatId), created: false, book: b, title, pages: [''], ink: 'blue', task: null });
  const fromNote = (n) => ({ id: n.id, created: true, book: bookOfNote(n), title: n.title || '', pages: n.pages?.length ? [...n.pages] : [''], ink: n.ink || 'blue', task: n.task || null });
  const [note, setNote] = useState(() => {
    const n = start.noteId && (notes || []).find((x) => x.id === start.noteId);
    return n ? fromNote(n) : blank(start.title || '');
  });
  const [page, setPage] = useState(0);
  const [torn, setTorn] = useState(null); // the sheet just torn off: { text, at } (for Undo)
  const [tearing, setTearing] = useState(null); // the notebook page asked to be torn out (tap again to do it)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const titleEl = useRef(null);
  const notesEl = useRef(null);
  const { title, pages, ink } = note;
  const text = pages[page] ?? '';
  const total = pages.join('\n\n').trim().length;

  // ---- saving into the Notebook, a moment after each change (and straight away on leaving the page)
  const { dirty, latest, flush, tellPending, saveState, setSaveState } = useNoteSaver({
    chatId, user, note, setNote, bookTitle: (id) => bookOf(id).title, hasWriting,
    pageName: (n) => n.title.trim() || n.pages.join('\n').trim().split('\n')[0], onError: setErr,
  });
  const change = (patch) => { dirty.current = true; setErr(''); setNote((n) => ({ ...n, ...patch })); };

  useEffect(() => { if (view === 'write') (title ? notesEl : titleEl).current?.focus(); }, [view, note.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !inDropdown(e.target)) { e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  useEffect(() => { if (!torn) return undefined; const t = setTimeout(() => setTorn(null), 6000); return () => clearTimeout(t); }, [torn]);

  // ---- writing on the sheet
  const setText = (v, caret) => {
    change({ pages: pages.map((p, i) => (i === page ? v : p)) });
    if (caret != null) requestAnimationFrame(() => { const el = notesEl.current; if (el) { el.focus(); el.setSelectionRange(caret, caret); } });
  };
  // ☐ / • / 1. on the lines the cursor is on (the same again takes it off)
  const listify = (kind) => {
    const el = notesEl.current;
    const v = text;
    const a = el ? el.selectionStart : v.length;
    const b = el ? el.selectionEnd : v.length;
    const ls = linesIn(v, a, b);
    const want = { check: '☐ ', bullet: '• ', number: '1. ' }[kind];
    const has = (s) => (kind === 'check' ? /^[☐☑] /.test(s) : kind === 'bullet' ? s.startsWith('• ') : /^\d+\. /.test(s));
    const off = ls.every((l) => has(v.slice(l.start, l.end)));
    let out = '';
    let last = 0;
    let n = 0;
    let shift = 0;
    for (const l of ls) {
      const line = v.slice(l.start, l.end);
      const bare = line.replace(PREFIX, '');
      n += 1;
      const next = off ? bare : (kind === 'number' ? `${n}. ` : want) + bare;
      out += v.slice(last, l.start) + next;
      last = l.end;
      if (l.start <= a) shift += next.length - line.length;
    }
    out += v.slice(last);
    setText(out, Math.max(0, a + shift));
  };
  // tick or untick the boxes on the lines the cursor is on
  const tick = (v, a, b) => {
    let out = v;
    for (const l of linesIn(v, a, b).reverse()) {
      const c = out[l.start];
      if ((c === '☐' || c === '☑') && out[l.start + 1] === ' ') out = out.slice(0, l.start) + (c === '☐' ? '☑' : '☐') + out.slice(l.start + 1);
    }
    return out;
  };
  // a click on a box ticks it, like a pen on paper
  const onPointerUp = () => {
    const el = notesEl.current;
    if (!el || el.selectionStart !== el.selectionEnd) return;
    const pos = el.selectionStart;
    const { start: s } = lineAt(text, pos);
    if (pos - s <= 1 && /^[☐☑] /.test(text.slice(s, s + 2))) setText(tick(text, pos, pos), s + 2);
  };
  // Enter carries a list on (☑ starts a new ☐, numbers count up); Enter on an empty item ends the list
  const onNotesKey = (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.currentTarget;
    if (el.selectionStart !== el.selectionEnd) return;
    const pos = el.selectionStart;
    const { start: s } = lineAt(text, pos);
    const m = text.slice(s, pos).match(PREFIX);
    if (!m) return;
    e.preventDefault();
    if (text.slice(s, pos) === m[0] && lineAt(text, pos).end === pos) { setText(text.slice(0, s) + text.slice(pos), s); return; }
    const nextPre = m[0] === '☑ ' ? '☐ ' : /^\d/.test(m[0]) ? `${parseInt(m[0], 10) + 1}. ` : m[0];
    const ins = `\n${nextPre}`;
    setText(text.slice(0, pos) + ins + text.slice(pos), pos + ins.length);
  };

  // ---- sheets on this page
  const addSheet = () => { change({ pages: [...pages, ''] }); setPage(pages.length); requestAnimationFrame(() => notesEl.current?.focus()); };
  const tearOff = () => {
    if (!text.trim() && pages.length === 1) return;
    setTorn({ text, at: page });
    if (pages.length === 1) change({ pages: [''] });
    else { change({ pages: pages.filter((_, i) => i !== page) }); setPage((p) => Math.max(0, Math.min(p, pages.length - 2))); }
  };
  const undoTear = () => {
    if (!torn) return;
    const empty = pages.length === 1 && !pages[0];
    change({ pages: empty ? [torn.text] : [...pages.slice(0, torn.at), torn.text, ...pages.slice(torn.at)] });
    setPage(empty ? 0 : torn.at);
    setTorn(null);
  };

  // ---- the Notebook: open a page, start a new one, tear one out
  const openNote = async (n) => { if (onOpenPage) { onOpenPage({ noteId: n.id, bookId: bookOfNote(n) }); return; } await flush(); tellPending(); setBookId(bookOfNote(n)); setNote(fromNote(n)); setPage(0); setTorn(null); setSaveState('idle'); setView('write'); };
  const newPage = async (b = bookId) => { if (onOpenPage) { onOpenPage({ title: '', bookId: typeof b === 'string' ? b : bookId }); return; } await flush(); tellPending(); setBookId(b); setNote(blank('', b)); setPage(0); setTorn(null); setSaveState('idle'); setView('write'); };
  const tearOut = async (n) => {
    if (tearing !== n.id) { setTearing(n.id); return; }
    setTearing(null);
    try {
      await deleteNote(chatId, n.id);
      logNote(chatId, user, 'page-tear', bookOf(bookOfNote(n)).title, n.title || (n.pages || []).join('\n').trim().split('\n')[0]);
      if (n.id === note.id) { dirty.current = false; setNote(blank()); setPage(0); }
      toast(`Torn out of ${bookOf(bookOfNote(n)).title}`);
    } catch (er) { toast(friendlyError(er), 'err'); }
  };
  // ---- notebooks: open one, start one, throw one away (with its pages)
  const openBook = (id) => { setBookId(id); setView('pages'); };
  const startBook = async () => {
    const t = (newBook?.title || '').trim();
    if (!t) return;
    try {
      const id = await createNotebook(chatId, user, t, newBook.color);
      setNewBook(null);
      openBook(id);
    } catch (er) { toast(friendlyError(er), 'err'); }
  };
  const [binning, setBinning] = useState(false);
  const throwAway = async () => {
    if (!binning) { setBinning(true); return; }
    setBinning(false);
    const ids = (notes || []).filter((n) => bookOfNote(n) === book.id).map((n) => n.id);
    try {
      await deleteNotebook(chatId, user, book, ids);
      if (ids.includes(note.id)) { dirty.current = false; setNote(blank('', MAIN_BOOK)); }
      setBookId(MAIN_BOOK);
      setView('shelf');
      toast(`Threw away ${book.title}`);
    } catch (er) { toast(friendlyError(er), 'err'); }
  };

  // ---- Save: the page goes into the notebook picked below (it's kept as you write too); the notepad closes
  const savePage = async () => {
    if (!hasWriting(latest.current)) { setErr('Write something first.'); titleEl.current?.focus(); return; }
    setBusy(true);
    setErr('');
    dirty.current = true;
    await flush();
    tellPending();
    setBusy(false);
    if (!dirty.current) { toast(`Saved in ${bookOf(latest.current.book).title}`); onClose(); }
  };
  // move this page into another notebook
  const moveTo = (b) => { setBookId(b); change({ book: b }); };

  const tool = (label, onClick, children, extra = {}) => (
    <button type="button" className="pad-tool" title={label} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={onClick} {...extra}>{children}</button>
  );
  const pagesIn = (id) => (notes || []).filter((n) => bookOfNote(n) === id);
  const shown = pagesIn(book.id);
  const taskList = note.task && lists.find((l) => l.id === note.task.listId);
  const savedLabel = saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Not saved'
    : note.created || saveState === 'saved' ? `Saved in ${bookOf(note.book).title}` : `Saves in ${bookOf(note.book).title} as you write`;
  const whoOf = (email, whoName) => (email === emailOf(user) ? 'You' : (whoName || name).split(' ')[0]);
  const heads = {
    write: ['Notepad', <span key="s" className={`pad-saved ${saveState}`}>{savedLabel}</span>],
    pages: [book.title, `${shown.length} page${shown.length === 1 ? '' : 's'} · shared by ${me} & ${name}`],
    shelf: ['Notebooks', `${allBooks.length} notebook${allBooks.length === 1 ? '' : 's'} · ${(notes || []).length} pages · ${me} & ${name}`],
    log: ['Activity', `What ${me} & ${name} did in the notebooks`],
  };
  // inline (the Notebooks page on computers): the notebook is a page of its own, not a box over the page
  const wrapProps = inline ? { className: 'pad-page' } : { className: 'pad-wrap', role: 'presentation', onPointerDown: (e) => { if (e.target === e.currentTarget) onClose(); } };
  return (
    <div {...wrapProps}>
      <section className={`pad pad-v-${view === 'write' ? 'write' : 'list'} ink-${ink}${inline ? ' pad-inline' : ''}`}
        {...(inline ? { 'aria-label': heads[view][0] } : { role: 'dialog', 'aria-modal': 'true', 'aria-label': heads[view][0] })}
        onKeyDown={(e) => { if (view === 'write' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); savePage(); } }}>
        <header className="pad-h">
          <span className="pad-ic" aria-hidden="true"><Svg name={view === 'write' ? 'addTask' : view === 'log' ? 'clock' : 'book'} size={18} /></span>
          <div className="pad-h-b">
            <h2>{heads[view][0]}</h2>
            <p>{heads[view][1]}</p>
          </div>
          <span className="pad-views" role="tablist" aria-label="Notepad, notebooks or activity">
            <button type="button" role="tab" aria-selected={view === 'write'} onClick={() => (onOpenPage ? onOpenPage({ title: '', bookId }) : setView('write'))}>Write</button>
            <button type="button" role="tab" aria-selected={view === 'shelf' || view === 'pages'} onClick={async () => { await flush(); setView('shelf'); }}>Notebooks</button>
            <button type="button" role="tab" aria-selected={view === 'log'} onClick={async () => { await flush(); setView('log'); }}>Activity</button>
          </span>
          {!inline && <button type="button" className="wa-ic" onClick={onClose} aria-label="Close" title="Close (it's saved)"><Svg name="close" /></button>}
        </header>

        {view === 'shelf' ? (
          <div className="nb">
            <div className="nb-shelf">
              {newBook ? (
                <form className={`nb-cover new c-${newBook.color}`} onSubmit={(e) => { e.preventDefault(); startBook(); }}>
                  <input autoFocus value={newBook.title} maxLength={80} placeholder="Name it…" aria-label="The new notebook's name"
                    onChange={(e) => setNewBook((b) => ({ ...b, title: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setNewBook(null); } }} />
                  <span className="nb-colors" role="radiogroup" aria-label="Cover">
                    {BOOK_COLORS.map((c) => (
                      <button key={c} type="button" role="radio" aria-checked={newBook.color === c} aria-label={c} className={`nb-color c-${c}`}
                        onClick={() => setNewBook((b) => ({ ...b, color: c }))} />
                    ))}
                  </span>
                  <span className="nb-cover-acts">
                    <button type="button" className="pad-tool" onClick={() => setNewBook(null)}>Cancel</button>
                    <button type="submit" className="pad-add" disabled={!newBook.title.trim()}>Start it</button>
                  </span>
                </form>
              ) : (
                <button type="button" className="nb-new" onClick={() => setNewBook({ title: '', color: BOOK_COLORS[(allBooks.length) % BOOK_COLORS.length] })}>
                  <span aria-hidden="true">＋</span>New notebook
                </button>
              )}
              {allBooks.map((b) => {
                const ps = pagesIn(b.id);
                const last = ps[0];
                return (
                  <button key={b.id} type="button" className={`nb-cover c-${b.color || 'mint'}${b.id === note.book ? ' on' : ''}`} onClick={() => openBook(b.id)}>
                    <span className="nb-label">
                      <b>{b.title}</b>
                      <span>{ps.length} page{ps.length === 1 ? '' : 's'}</span>
                    </span>
                    <span className="nb-cover-f">
                      {last ? `${whoOf(last.updatedBy, last.updatedByName)} · ${last.updatedAt ? dayLabel(toDate(last.updatedAt)) : ''}`
                        : b.id === MAIN_BOOK ? 'Every chat has one' : `Started by ${whoOf(b.createdBy, b.createdByName)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : view === 'pages' ? (
          <div className="nb">
            <div className="nb-bar">
              <button type="button" className="pad-tool" onClick={() => setView('shelf')}><Svg name="back" size={15} />Notebooks</button>
              <span className={`nb-dot c-${book.color || 'mint'}`} aria-hidden="true" />
              <b>{book.title}</b>
              {book.id !== MAIN_BOOK && (
                <button type="button" className={binning ? 'nb-tear on' : 'pad-tool'} onClick={throwAway} onBlur={() => setBinning(false)}
                  title="Throw this notebook away, with its pages, for both of you">
                  {binning ? `Throw away ${shown.length} page${shown.length === 1 ? '' : 's'} too?` : <><Svg name="trash" size={14} />Throw away</>}
                </button>
              )}
            </div>
            <div className="nb-grid">
              <button type="button" className="nb-new" onClick={() => newPage(book.id)}><span aria-hidden="true">＋</span>New page</button>
              {shown.map((n) => {
                const body = cardText(n);
                const when = n.updatedAt ? toDate(n.updatedAt) : null;
                return (
                  <article key={n.id} className={`nb-page ink-${n.ink || 'blue'}${n.id === note.id ? ' on' : ''}`}>
                    <button type="button" className="nb-open" onClick={() => openNote(n)} aria-label={`Open ${n.title || 'untitled page'}`}>
                      <span className="nb-date">{when ? padDate(when) : ''}</span>
                      <b className="nb-title">{n.title || body.split('\n')[0] || 'Untitled'}</b>
                      <span className="nb-body">{n.title ? body : body.split('\n').slice(1).join('\n')}</span>
                    </button>
                    <footer className="nb-f">
                      <span>{whoOf(n.updatedBy, n.updatedByName)}{n.pages?.length > 1 ? ` · ${n.pages.length} sheets` : ''}</span>
                      {n.task && <span className="nb-task" title="It's a shared task"><Svg name="check" size={12} sw={3} />Task</span>}
                      <button type="button" className={tearing === n.id ? 'nb-tear on' : 'nb-tear'} onClick={() => tearOut(n)}
                        onBlur={() => setTearing((x) => (x === n.id ? null : x))} aria-label={tearing === n.id ? 'Tap again to tear it out for both of you' : `Tear out ${n.title || 'this page'}`}>
                        {tearing === n.id ? 'Tear out?' : <Svg name="trash" size={14} />}
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>
            {!shown.length && <p className="nb-none">No pages yet. Everything either of you writes in this notebook is kept here for both of you.</p>}
          </div>
        ) : view === 'log' ? (
          <div className="nb">
            {(log || []).length ? (
              <ol className="nb-log">
                {log.map((l) => {
                  const when = l.at ? toDate(l.at) : null;
                  const mine = l.who === emailOf(user);
                  return (
                    <li key={l.id} className={mine ? 'mine' : ''}>
                      <span className={`nb-log-ic k-${l.kind}`} aria-hidden="true">
                        <Svg name={l.kind === 'page-task' ? 'check' : l.kind.endsWith('tear') || l.kind.endsWith('delete') ? 'trash' : 'book'} size={14} sw={l.kind === 'page-task' ? 3 : 2} />
                      </span>
                      <span className="nb-log-t"><b>{whoOf(l.who, l.whoName)}</b> {(LOG_TEXT[l.kind] || (() => 'did something'))(l)}</span>
                      <span className="nb-log-when">{when ? `${dayLabel(when) === 'Today' ? '' : `${dayLabel(when)} · `}${clock(when)}` : ''}</span>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="nb-none">Nothing yet. When either of you writes a page, starts a notebook or makes a page a task, it shows here for both of you.</p>}
          </div>
        ) : (
          <>
            <div className="pad-tools" role="toolbar" aria-label="Notepad tools">
              {tool('Checklist', () => listify('check'), <><span aria-hidden="true">☐</span>Checklist</>)}
              {tool('Tick the boxes on these lines', () => { const el = notesEl.current; const a = el?.selectionStart ?? 0; const b = el?.selectionEnd ?? 0; setText(tick(text, a, b), b); }, <span aria-hidden="true">☑</span>)}
              {tool('Bullets', () => listify('bullet'), <span aria-hidden="true">•</span>)}
              {tool('Numbered list', () => listify('number'), <span aria-hidden="true">1.</span>)}
              <span className="pad-sep" aria-hidden="true" />
              <span className="pad-inks" role="radiogroup" aria-label="Ink">
                {INKS.map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={ink === k} aria-label={label} title={label}
                    className={`pad-ink ${k}`} onMouseDown={(e) => e.preventDefault()} onClick={() => change({ ink: k })} />
                ))}
              </span>
              <span className="pad-sep" aria-hidden="true" />
              {tool('Tear off this sheet', tearOff, <><Svg name="trash" size={15} />Tear off</>, { disabled: !text.trim() && pages.length === 1 })}
              {torn && <button type="button" className="pad-undo" onClick={undoTear}>Sheet torn off · Undo</button>}
            </div>


            <div className="pad-sheet">
              <div className="pad-rings" aria-hidden="true" />
              <div className="pad-paper">
                <span className="pad-date" aria-hidden="true">{padDate()}</span>
                <input ref={titleEl} className="pad-title" value={title} maxLength={MAX_TASK_TEXT} placeholder="Title…"
                  aria-label="Title" onChange={(e) => change({ title: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); notesEl.current?.focus(); } }} />
                <textarea ref={notesEl} className="pad-notes" value={text} aria-label={`Notes, sheet ${page + 1} of ${pages.length}`} spellCheck
                  placeholder={page === 0 ? 'Note down anything…\n☐ Tap Checklist for tick boxes\n• or bullets, numbers, another sheet' : 'Keep writing…'}
                  onChange={(e) => setText(e.target.value)} onKeyDown={onNotesKey} onPointerUp={onPointerUp} />
              </div>
              <div className="pad-pages">
                <button type="button" className="pad-tool" onClick={() => setPage((p) => p - 1)} disabled={page === 0} aria-label="Previous sheet"><Svg name="back" size={16} /></button>
                <span aria-live="polite">Sheet {page + 1} of {pages.length}</span>
                <button type="button" className="pad-tool" onClick={() => setPage((p) => p + 1)} disabled={page >= pages.length - 1} aria-label="Next sheet">
                  <span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}><Svg name="back" size={16} /></span>
                </button>
                <button type="button" className="pad-tool" onClick={addSheet} title="Another sheet on this page" disabled={pages.length >= 30}>＋ Sheet</button>
                <span className={total > MAX_NOTES ? 'pad-count over' : 'pad-count'}>{total ? `${total}/${MAX_NOTES}` : ''}</span>
              </div>
            </div>

            <footer className="pad-f">
              {note.task ? (
                <>
                  <span className="pad-done"><Svg name="done" size={16} />This page is a shared task{taskList ? ` on ${taskList.title}` : ''}</span>
                  <span className="pad-go">
                    {taskList && onOpenList && <button type="button" className="pad-tool" onClick={() => onOpenList(taskList.id)}>Open its list</button>}
                    <button type="button" className="pad-add" onClick={newPage}><span aria-hidden="true">＋</span>New page</button>
                  </span>
                </>
              ) : (
                <>
                  <span className="pad-in">
                    <span className="pad-in-l">Save in</span>
                    <Select value={note.book} onChange={moveTo} label="The notebook it's saved in" placement="top start" className="pad-sel"
                      options={allBooks.map((b) => ({ value: b.id, label: b.title }))} />
                  </span>
                  <span className="pad-go">
                    <button type="button" className="pad-tool" onClick={() => newPage(note.book)} title="Start another page">＋ New page</button>
                    <button type="button" className="pad-add" onClick={savePage} disabled={busy} title="Save to the notebook (Ctrl+Enter)">
                      {busy ? <Spinner aria-hidden="true" /> : <Svg name="book" size={18} />}Save to notebook
                    </button>
                  </span>
                </>
              )}
              {err && <p className="pad-err" role="alert">{err}</p>}
            </footer>
          </>
        )}
      </section>
    </div>
  );
}

// A task card's tick box (in the chat and in Shared Tasks)
function TaskTick({ done, label, disabled, onClick }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${label}`}
      className={done ? 'tk-box on' : 'tk-box'} disabled={disabled} onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={disabled ? "You can't change tasks on this list" : undefined}>
      {done && <Svg name="check" size={15} sw={3} />}
    </button>
  );
}

// A shared task in the chat: tick box, the task, its list and who it's for, and when it's due (or when it was done)
function TaskCard({ card, me, uid, name, onToggle, onOpenList, onOpenTask }) {
  const { ref, list, task, state } = card;
  const title = task?.text || ref.text;
  const done = !!task?.done;
  const by = task?.updatedBy === uid ? 'you' : (task?.updatedByName || name).split(' ')[0];
  const listName = list?.title || 'A shared list';
  if (state === 'gone' || state === 'locked') {
    return (
      <div className="tk-card off">
        <span className="tk-box" aria-hidden="true" />
        <div className="tk-b">
          <b>{title}</b>
          <span className="tk-sub">{state === 'gone' ? 'This task was deleted from its list' : "It's on a list you can't open"}</span>
        </div>
      </div>
    );
  }
  const when = task && (done ? (task.updatedAt ? `Done ${clock(toDate(task.updatedAt))}` : 'Done') : dueOf(task));
  return (
    <div className={done ? 'tk-card done' : 'tk-card'} data-task={ref.id}>
      <TaskTick done={done} label={title} disabled={!card.canTick} onClick={() => onToggle(card)} />
      <div className="tk-b">
        {(onOpenTask && task) || (onOpenList && list) ? (
          <button type="button" className="tk-title" aria-haspopup="dialog" onClick={() => (onOpenTask && task ? onOpenTask(ref) : onOpenList(list.id))}
            title={onOpenTask && task ? 'Open the task' : `Open ${listName}`}>{title}</button>
        ) : <b className="tk-title">{title}</b>}
        {task?.notes && <span className="tk-notes">{task.notes}</span>}
        <span className="tk-sub">{listName} · {done ? `Completed by ${by}` : `For ${me} & ${name}`}</span>
        {state === 'loading' ? null : (
          <span className={done ? 'tk-when done' : when ? 'tk-when' : 'tk-when none'}>
            <Svg name={done ? 'done' : 'clock'} size={14} />{when || 'No date'}
          </span>
        )}
      </div>
    </div>
  );
}

// A task opened from the chat (its card, or Shared tasks): everything about it in a popup over the chat, a sheet from
// the bottom on phones, the same details and controls as on its list, kept live
function ChatTaskPopup({ at, byList, lists, user, onOpenList, onClose }) {
  const toast = useToast();
  const list = (lists || []).find((l) => l.id === at.listId) || null;
  const e = byList[at.listId];
  const t = e?.map?.get(at.id) || null;
  const close = useRef(null);
  close.current = () => { document.activeElement?.blur?.(); onClose(); };
  useEffect(() => {
    const onKey = (ev) => { if (ev.key === 'Escape' && !inDropdown(ev.target)) { ev.stopPropagation(); close.current(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  // gone from its list (deleted, or no longer shared): say so and close
  const gone = e && !e.err && !t;
  useEffect(() => {
    if (!gone && !e?.err) return undefined;
    // give a cached first load a moment to catch up before saying it's gone
    const tm = setTimeout(() => { toast(gone ? 'That task is no longer on its list' : "You can't open that list", 'info'); onClose(); }, 1500);
    return () => clearTimeout(tm);
  }, [gone, !!e?.err]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list || !t) return null;
  const write = CAN_WRITE.includes(list.role);
  const run = (p, ok) => p.then(() => ok && toast(ok)).catch((er) => toast(`Not saved: ${friendlyError(er)}`, 'err'));
  const save = (patch, ok, ...rest) => run(updateTask(list, t, user, patch, ...rest), ok);
  const on = {
    toggle: () => save({ done: !t.done }, t.done ? 'Not done yet' : 'Done ✓'),
    text: (text) => text !== t.text && save({ text }, 'Task renamed'),
    notes: (notes) => (t.notes || '') !== notes && save({ notes }, 'Notes saved'),
    location: (location) => (t.location || '') !== location && save({ location }, location ? 'Location saved' : 'Location removed'),
    steps: (steps) => save(stepsPatch(steps), 'Saved'),
    due: (due) => save(due ? { due, month: null } : { due: null, start: null, mins: null }, due ? `Due ${dueLabel(due).toLowerCase()}` : 'Due date removed'),
    until: (until) => (t.until || null) !== until && save({ until: until || null }, until ? `Runs ${rangeLabel(t.due, until).toLowerCase()}` : 'Just the one day now', 'task-due', until || t.due),
    month: (month) => save(month ? { month, due: null, start: null, mins: null } : { month: null }, month ? `During ${monthLabel(month).toLowerCase()}` : 'Date removed'),
    rounds: (rounds) => save({ rounds }, 'Saved', 'task-due'),
    rating: (rating) => save({ rating }, rating ? `Rated ${rating}/10` : 'Rating removed'),
    schedule: (due, start, mins) => {
      const patch = { due, start: start || null, mins: start ? mins : null };
      if ((t.start || null) === patch.start && (t.mins || null) === patch.mins) return;
      save(patch, start ? 'Time saved' : 'Set to all day');
    },
    addLink: (link) => run(addTaskLink(list, t, user, link), 'Link added'),
    removeLink: (link) => run(removeTaskLink(list, t, user, link), 'Link removed'),
    archive: () => { close.current(); save({ archived: !t.archived }, t.archived ? 'Task restored' : 'Task archived'); },
    remove: () => { close.current(); run(deleteTask(list, t, user), 'Task deleted'); },
  };
  return (
    <div className="scrim task-scrim chat-task-scrim" onMouseDown={(ev) => ev.target === ev.currentTarget && close.current()}>
      <div className="modal task-modal chat-task-modal" role="dialog" aria-modal="true" aria-label={t.text}>
        <TaskDetails task={t} list={list} write={write} on={on} onClose={() => close.current()}
          footer={onOpenList ? <button type="button" className="btn block" onClick={() => { close.current(); onOpenList(list.id); }}>Open “{list.title}”</button> : null} />
      </div>
    </div>
  );
}

// Shared Tasks, beside the conversation: the real tasks on every list we share (and any task put in this chat),
// open ones soonest first (overdue on top, then dated, then undated), then the ones done most recently
const RAIL_OPEN = 40;
function railTasks(byList, sharedLists, cards, lists) {
  const seen = new Set();
  const all = [];
  const add = (c) => {
    const k = `${c.ref.listId}/${c.ref.id}`;
    if (seen.has(k) || c.state !== 'ok' || c.task.archived) return;
    seen.add(k);
    all.push(c);
  };
  for (const l of sharedLists) {
    const e = byList[l.id];
    if (!e?.map) continue;
    for (const t of e.map.values()) add(cardOf({ listId: l.id, id: t.id, text: t.text }, byList, lists));
  }
  for (let i = cards.length - 1; i >= 0; i -= 1) add(cards[i]); // tasks put in the chat from other lists
  const open = all.filter((c) => !c.task.done).sort((a, b) => byDue(a.task, b.task));
  const done = all.filter((c) => c.task.done).sort((a, b) => ms(b.task.updatedAt) - ms(a.task.updatedAt)).slice(0, 10);
  const loading = sharedLists.some((l) => !byList[l.id]);
  return { open, done, loading };
}
function TaskRail({ items, me, uid, name, onToggle, onOpenList, onOpenTask, addTo, onAdd, shares, onClose }) {
  const { open, done, loading } = items;
  const row = (c) => {
    const t = c.task;
    const by = t.updatedBy === uid ? 'You' : (t.updatedByName || name).split(' ')[0];
    const due = dueOf(t);
    const late = !t.done && isOverdue(t);
    return (
      <li key={`${c.ref.listId}/${c.ref.id}`} className={t.done ? 'tr-card done' : 'tr-card'}>
        <TaskTick done={!!t.done} label={t.text} disabled={!c.canTick} onClick={() => onToggle(c)} />
        <div className="tk-b">
          <button type="button" className="tk-title" aria-haspopup="dialog" onClick={() => (onOpenTask ? onOpenTask(c.ref) : onOpenList?.(c.ref.listId))} title="Open the task">{t.text}</button>
          <span className="tk-sub">
            {t.done ? `${by} · ${doneWhen(t)}` : (
              <>{c.list?.title || 'Shared list'} · <span className={late ? 'tr-due late' : due ? 'tr-due' : ''}>{late ? `Overdue · ${due}` : due || 'No date'}</span></>
            )}
          </span>
        </div>
      </li>
    );
  };
  return (
    <aside className="task-rail" aria-label="Shared tasks">
      <header className="tr-h">
        <div><h2>Shared Tasks</h2><p>{me} &amp; {name}{shares > 0 && ` · ${shares} shared list${shares > 1 ? 's' : ''}`}</p></div>
        <span className="tr-count">{loading && !open.length ? '…' : `${open.length} open`}</span>
        {onClose && <button type="button" className="wa-ic small" onClick={onClose} aria-label="Close shared tasks"><Svg name="close" size={18} /></button>}
      </header>
      <div className="tr-body">
        <h3>Up next</h3>
        {open.length ? (
          <>
            <ul>{open.slice(0, RAIL_OPEN).map(row)}</ul>
            {open.length > RAIL_OPEN && <p className="tr-none tr-more">And {open.length - RAIL_OPEN} more on your lists.</p>}
          </>
        ) : (
          <p className="tr-none">
            {loading ? 'Getting your shared tasks…' : !shares ? `Share a list with ${name} and its tasks show up here.` : 'Nothing open on your shared lists. All caught up.'}
          </p>
        )}
        {done.length > 0 && <><h3>Completed</h3><ul>{done.map(row)}</ul></>}
      </div>
      <div className="tr-foot">
        <button type="button" className="tr-add" onClick={onAdd} disabled={!addTo}>
          <Svg name="addTask" size={18} />{addTo ? `Add to ${addTo.title}` : `Share a list with ${name} first`}
        </button>
      </div>
    </aside>
  );
}

// The Chats list: header, search, All / Unread, the chat, and messages matching the search
function ChatList({ api, user, person, name, active, onOpen, onMarkRead, onInfo, onNewChat }) {
  const { chat, other, me, unread, messages, hasMore, loadMore } = api;
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);
  const last = chat.last;
  const mine = last?.from === me;
  const typing = ms(chat.typing?.[other]) > Date.now() - TYPING_MS;
  const theirRead = ms(chat.readAt?.[other]);
  const theirDelivered = Math.max(theirRead, ms(chat.deliveredAt?.[other]));
  const state = mine ? tickState({ createdAt: last.at }, theirDelivered, theirRead) : null;
  const term = q.trim().toLowerCase();
  const showChat = (!term || name.toLowerCase().includes(term) || (other || '').includes(term)) && (filter === 'all' || unread > 0);
  const hits = term ? matchesOf(messages, q).reverse() : [];

  return (
    <aside className="chat-list" aria-label="Chats">
      <header className="chat-list-h">
        <h1>Chats</h1>
        <span className="wa-icons">
          <button type="button" className="wa-ic" onClick={onNewChat} aria-label="New chat" title="New chat"><Svg name="newChat" /></button>
          <DotsMenu label="Menu" items={[
            { label: 'Mark as read', onClick: onMarkRead },
            { label: 'Contact info', onClick: onInfo },
          ]} />
        </span>
      </header>
      <div className="wa-search">
        <Svg name="search" size={16} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or start a new chat"
          aria-label="Search chats and messages" autoComplete="off" onKeyDown={(e) => e.key === 'Escape' && setQ('')} />
        {q && <button type="button" className="wa-ic small" onClick={() => setQ('')} aria-label="Clear search"><Svg name="close" size={16} /></button>}
      </div>
      <div className="wa-chips" role="tablist" aria-label="Show">
        {[['all', 'All'], ['unread', 'Unread']].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'wa-chip on' : 'wa-chip'} onClick={() => setFilter(k)}>
            {label}{k === 'unread' && unread > 0 ? ` ${unread}` : ''}
          </button>
        ))}
      </div>

      <div className="chat-list-body">
        {term && <h3 className="wa-sec">Chats</h3>}
        {showChat ? (
          <ul className="chat-rows">
            <li>
              <button type="button" className={active ? 'chat-item on' : 'chat-item'} onClick={() => onOpen()}
                aria-label={`Chat with ${name}${unread ? `, ${unread} unread` : ''}`}>
                <Avatar person={{ email: other, displayName: name, photoURL: person?.photoURL || '' }} size={48} title={false} />
                <span className="chat-item-b">
                  <span className="chat-item-name"><Hl text={name} q={q} /></span>
                  <span className={typing ? 'chat-item-last typing' : 'chat-item-last'}>
                    {typing ? 'typing…' : last ? (
                      <>
                        {mine && <Ticks state={state} />}
                        <span className="chat-item-txt">{last.text || '🚫 This message was deleted'}</span>
                      </>
                    ) : <span className="chat-item-txt">Say hi 👋</span>}
                  </span>
                </span>
                <span className="chat-item-side">
                  <span className={unread ? 'chat-item-time unread' : 'chat-item-time'}>{listTime(last?.at || chat.createdAt)}</span>
                  {unread > 0 ? <span className="chat-item-count">{unread > 99 ? '99+' : unread}</span> : <span className="chat-item-count none" aria-hidden="true" />}
                </span>
              </button>
            </li>
          </ul>
        ) : (
          <p className="wa-empty">{filter === 'unread' && !term ? 'No unread chats' : 'No chats match'}</p>
        )}

        {term && (
          <>
            <h3 className="wa-sec">Messages</h3>
            {hits.length ? (
              <ul className="wa-hits">
                {hits.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="wa-hit" onClick={() => onOpen(m.id)}>
                      <span className="wa-hit-top"><b>{m.from === me ? 'You' : name}</b><span>{listTime(m.createdAt)}</span></span>
                      <span className="wa-hit-t">
                        {m.from === me && <Ticks state={tickState(m, theirDelivered, theirRead)} />}
                        <span><Hl text={m.text} q={q} /></span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="wa-empty">No messages found{messages === null ? ' yet' : ''}</p>}
            {hasMore && <button type="button" className="link wa-older" onClick={loadMore}>Search older messages</button>}
          </>
        )}
      </div>
    </aside>
  );
}

// Contact info: who they are, and the lists and love letters you share
function ContactInfo({ name, other, person, lists, onClose, onOpenList }) {
  const shared = lists.filter((l) => l.ownerEmail === other || (l.memberEmails || []).includes(other));
  const letters = shared.filter((l) => l.kind === 'letter');
  const todo = shared.filter((l) => l.kind !== 'letter');
  const row = (l) => {
    const access = l.role === 'owner' ? `Yours · ${name} can ${roleLabel(l.roles?.[other]).toLowerCase()}`
      : l.role === 'partner' ? `${name}'s · you can change everything, as partners`
      : `${name}'s · you can ${roleLabel(l.role).toLowerCase()}`;
    return (
      <li key={l.id}>
        <button type="button" className="ci-row" onClick={() => onOpenList?.(l.id)}>
          <i style={{ background: colorFor(l.id) }} aria-hidden="true" />
          <span className="ci-row-b"><b>{l.title}{l.archived ? ' (archived)' : ''}</b><span>{access}</span></span>
        </button>
      </li>
    );
  };
  return (
    <aside className="chat-info" aria-label="Contact info">
      <header className="chat-info-h">
        <button type="button" className="wa-ic" onClick={onClose} aria-label="Close contact info"><Svg name="close" /></button>
        <b>Contact info</b>
      </header>
      <div className="chat-info-body">
        <section className="ci-card">
          <Avatar person={{ email: other, displayName: name, photoURL: person?.photoURL || '' }} size={120} title={false} />
          <h2>{name}</h2>
          <p className="ci-em">{other}</p>
          <p className="ci-seen">{seenLabel(person) || 'Not active here yet'}</p>
        </section>
        <section className="ci-card ci-lock"><Svg name="lock" size={16} /> Private chat. Only you two can read it, and nobody else can join.</section>
        <section className="ci-card">
          <h3>Lists you share <span>{todo.length}</span></h3>
          {todo.length ? <ul className="ci-rows">{todo.map(row)}</ul> : <p className="ci-none">No shared to-do lists yet.</p>}
        </section>
        <section className="ci-card">
          <h3>Love letters <span>{letters.length}</span></h3>
          {letters.length ? <ul className="ci-rows">{letters.map(row)}</ul> : <p className="ci-none">No love letters between you yet.</p>}
        </section>
      </div>
    </aside>
  );
}

function StartChat({ user, contacts, back }) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function start(e) {
    e.preventDefault();
    const v = email.trim().toLowerCase();
    if (!EMAIL_RE.test(v)) return setErr("That isn't a valid email address.");
    if (v === emailOf(user)) return setErr("That's your own email. Use the other person's.");
    setBusy(true);
    try {
      await startChat(user, v);
      toast('Chat started');
    } catch (er) {
      setErr(friendlyError(er));
      setBusy(false);
    }
  }
  return (
    <div className="chat-page chat-start">
      <div className="chat-start-top"><BackLink back={back} /></div>
      <form className="chat-start-card" onSubmit={start}>
        <span className="chat-start-ic" aria-hidden="true"><ChatIcon size={30} /></span>
        <h1>Your private chat</h1>
        <p>A chat for just the two of you. Nobody else can ever join it or read it.</p>
        <label className="field">
          <span>Their email</span>
          <input type="email" inputMode="email" autoComplete="email" list="chat-contacts" autoFocus value={email}
            onChange={(e) => { setEmail(e.target.value); setErr(''); }} placeholder="name@example.com" />
          <datalist id="chat-contacts">{contacts.map((c) => <option key={c.email} value={c.email}>{displayName(c)}</option>)}</datalist>
        </label>
        {err && <p className="note err" role="alert">{err}</p>}
        <button type="submit" className="btn primary block" disabled={busy}>{busy ? <><Spinner aria-hidden="true" />Starting…</> : 'Start chatting'}</button>
        <p className="chat-start-note">They&apos;ll see it under Chat when they sign in with that email.</p>
      </form>
    </div>
  );
}

function Conversation({ api, calls, user, person, name, showBack, back, jumpTo, onJumped, onInfo, lists, onOpenList, startTask, rail, nicks }) {
  const toast = useToast();
  const { chat, chatId, other, me, messages, hasMore, loadMore } = api;
  // the two of us as we've saved each other: me as they saved me, them as I saved them (else first names)
  const myFirst = nicks?.theirs || nameOf(user).split(' ')[0];
  const theirFirst = nicks?.mine || name.split(' ')[0];

  // ---- shared tasks: the notepad (+ Task opens it), the list they go on, the cards' live tasks, and All / Tasks only / Unchecked
  const [pad, setPad] = useState(null); // the notepad, open: { title } to start from, or { view: 'book' } for the Notebook
  const [railOpen, setRailOpen] = useState(false); // Shared tasks as a drawer (narrower screens)
  const [openTask, setOpenTask] = useState(null); // a task opened from its card or Shared tasks: { listId, id }
  useEffect(() => {
    if (!railOpen) return undefined;
    const key = (e) => { if (e.key === 'Escape') setRailOpen(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [railOpen]);
  const [notes, setNotes] = useState(null); // the shared Notebook's pages, newest first
  useEffect(() => watchNotes(chatId, setNotes, () => setNotes([])), [chatId]);
  const [books, setBooks] = useState(null); // the notebooks we've started (besides "Our notebook")
  useEffect(() => watchNotebooks(chatId, setBooks, () => setBooks([])), [chatId]);
  const [noteLog, setNoteLog] = useState(null); // what each of us did in them
  useEffect(() => watchNoteLog(chatId, setNoteLog, () => setNoteLog([])), [chatId]);
  const [show, setShow] = useState('all');
  const taskLists = useMemo(() => chatListsFor(lists, other), [lists, other]);
  const [listPick, setListPick] = useState(null);
  useEffect(() => { try { setListPick(localStorage.getItem(LIST_KEY)); } catch { /* not kept */ } }, []);
  const addTo = taskLists.find((l) => l.id === listPick) || taskLists.find((l) => /couple/i.test(l.title || '')) || taskLists[0] || null;
  const pickList = (id) => { setListPick(id); try { localStorage.setItem(LIST_KEY, id); } catch { /* not kept */ } };
  const byList = useCardTasks(messages, taskLists.map((l) => l.id));
  const cardFor = (m) => cardOf(m.task, byList, lists);
  const cards = useMemo(() => (messages || []).filter((m) => m.task && !m.deleted).map(cardFor), [messages, byList, lists]); // eslint-disable-line react-hooks/exhaustive-deps
  async function toggleTask(c) {
    if (!c.canTick) return toast("You can't change tasks on that list.", 'info');
    try { await updateTask(c.list, c.task, user, { done: !c.task.done }); } catch (er) { toast(friendlyError(er), 'err'); }
    return undefined;
  }
  // + Task: open the notepad, starting from whatever is in the message box (it moves across)
  const openPad = () => {
    if (!addTo) return toast(`Share a list with ${theirFirst} first, then tasks you add here go on it.`, 'info');
    const seed = editing ? '' : text.trim();
    if (seed) { setText(''); lastTyping.current = 0; }
    setEditing(null);
    setEmoji(false);
    setPad({ title: seed });
    return undefined;
  };
  useEffect(() => { if (startTask && addTo && !pad) setPad({ title: '' }); }, [startTask, !!addTo]); // eslint-disable-line react-hooks/exhaustive-deps
  // the notepad's Add: the task (title, notes, day) goes on its list first, then its card into the chat
  // returns the new task ({ listId, id }), which the notebook page keeps; the notepad closes itself once that's saved
  async function addFromPad({ title, notes: taskNotes, due, listId }) {
    const list = taskLists.find((l) => l.id === listId) || addTo;
    if (!list) throw new Error(`Share a list with ${theirFirst} first.`);
    pickList(list.id);
    const r = reply ? quoteOf(reply) : null;
    const id = await addTask(list, user, title, due, taskNotes);
    setReply(null);
    try {
      await sendTaskCard(chatId, user, { listId: list.id, id, text: title }, r);
    } catch (er) { // it's on the list already: say so, rather than let it be added twice
      toast(`Added to ${list.title}, but its card didn't reach the chat: ${friendlyError(er)}`, 'err');
    }
    if (show !== 'all') setShow('all');
    return { listId: list.id, id };
  }
  // the messages the filter lets through: every one, only task cards, or only cards whose task is still open
  const shownMessages = useMemo(() => (show === 'all' ? messages : (messages || []).filter((m) => {
    if (!m.task || m.deleted) return false;
    if (show === 'tasks') return true;
    const c = cardOf(m.task, byList, lists);
    return c.state === 'ok' && !c.task.done;
  })), [messages, show, byList, lists]);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 3000);
    return () => clearInterval(t);
  }, []);
  const typing = ms(chat.typing?.[other]) > Date.now() - TYPING_MS;
  // ✓✓ blue once they've read up to a message, ✓✓ grey once it reached their device (app open, or the notification)
  const theirRead = ms(chat.readAt?.[other]);
  const theirDelivered = Math.max(theirRead, ms(chat.deliveredAt?.[other]));

  // composer
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null); // the message being answered
  const [editing, setEditing] = useState(null); // my message being edited
  const [menu, setMenu] = useState(null); // { id, x, y }
  const [confirmDel, setConfirmDel] = useState(null);
  const [sending, setSending] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const input = useRef(null);
  const lastTyping = useRef(0);
  const coarse = useRef(false);
  useEffect(() => { coarse.current = window.matchMedia('(pointer: coarse)').matches; }, []);

  // ---- voice notes: tap the mic to record, the paper plane to send, the bin to throw away
  const [rec, setRec] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const recRef = useRef(null); // { recorder, stream, chunks, mime, startedAt, timer, discard }
  const replyRef = useRef(null); // the reply as it is when the recording stops, not when it starts
  useEffect(() => { replyRef.current = reply; }, [reply]);

  async function finishRec(r) {
    if (recRef.current === r) { recRef.current = null; setRec(false); }
    const secs = (Date.now() - r.startedAt) / 1000;
    if (r.discard || secs < 1 || !r.chunks.length) return; // thrown away, or an accidental tap
    setSending(true);
    try {
      const blob = new Blob(r.chunks, { type: r.mime });
      const dataUrl = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result));
        fr.onerror = () => rej(fr.error || new Error('could not read the recording'));
        fr.readAsDataURL(blob);
      });
      const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      if (!b64) throw new Error('the recording came out empty');
      if (b64.length > MAX_VOICE_B64) { toast('That voice note is too big to send. Try a shorter one.', 'err'); setSending(false); return; }
      const q = replyRef.current ? quoteOf(replyRef.current) : null;
      setReply(null);
      await sendVoiceNote(chatId, user, {
        data: b64,
        mime: r.mime.split(';')[0] || 'audio/webm',
        duration: Math.min(MAX_VOICE_SECS + 1, Math.max(1, Math.round(secs))),
      }, q);
    } catch (er) {
      toast(`Not sent: ${friendlyError(er)}`, 'err');
    }
    setSending(false);
  }

  function stopRec(discard) {
    const r = recRef.current;
    if (!r) return;
    r.discard = r.discard || discard;
    clearInterval(r.timer);
    r.stream.getTracks().forEach((tr) => tr.stop());
    try {
      if (r.recorder.state !== 'inactive') r.recorder.stop(); // onstop → finishRec
      else finishRec(r);
    } catch { finishRec(r); }
  }

  async function startRec() {
    if (recRef.current || sending) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return toast("Voice notes aren't supported on this browser.", 'err');
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return toast("The microphone is blocked. Allow it in your browser's site settings to send voice notes.", 'err');
    }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    let recorder;
    try {
      recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
    } catch {
      stream.getTracks().forEach((tr) => tr.stop());
      return toast("Voice notes aren't supported on this browser.", 'err');
    }
    const r = { recorder, stream, chunks: [], mime: recorder.mimeType || mime || 'audio/webm', startedAt: Date.now(), timer: 0, discard: false };
    recRef.current = r;
    recorder.ondataavailable = (e) => { if (e.data?.size) r.chunks.push(e.data); };
    recorder.onstop = () => finishRec(r);
    // the permission was withdrawn, or the microphone went away, while recording
    stream.getAudioTracks()[0].onended = () => {
      if (recRef.current === r && !r.discard) { stopRec(true); toast('Recording stopped: the microphone went away.', 'err'); }
    };
    recorder.start(1000);
    setEmoji(false);
    setRecSecs(0);
    setRec(true);
    r.timer = setInterval(() => {
      const secs = (Date.now() - r.startedAt) / 1000;
      setRecSecs(secs);
      if (secs >= MAX_VOICE_SECS) stopRec(false); // long enough: send what's there
    }, 250);
    return undefined;
  }

  // leaving the conversation while recording: throw the recording away and free the microphone
  useEffect(() => () => { const r = recRef.current; if (r) { r.discard = true; clearInterval(r.timer); r.stream.getTracks().forEach((tr) => tr.stop()); try { r.recorder.stop(); } catch { /* already stopped */ } } }, []);
  // Esc throws the recording away (the textarea and its key handler are hidden while recording)
  useEffect(() => {
    if (!rec) return undefined;
    const key = (e) => { if (e.key === 'Escape') stopRec(true); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [rec]); // eslint-disable-line react-hooks/exhaustive-deps

  // search in the chat
  const [finding, setFinding] = useState(false);
  const [fq, setFq] = useState('');
  const [fi, setFi] = useState(0);
  const found = useMemo(() => matchesOf(messages, fq), [messages, fq]);

  // ---- scrolling: stay at the newest unless reading back; "↓ N new" while reading back
  const scroller = useRef(null);
  const atBottom = useRef(true);
  const [newCount, setNewCount] = useState(0);
  const prevLast = useRef(null);
  const keepFrom = useRef(null); // loading earlier messages: keep the view where it was
  const toBottom = (smooth) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    setNewCount(0);
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !messages) return;
    if (keepFrom.current != null) {
      el.scrollTop = el.scrollHeight - keepFrom.current;
      keepFrom.current = null;
      return;
    }
    const last = messages[messages.length - 1];
    if (!last || last.id === prevLast.current) return;
    const first = prevLast.current === null;
    prevLast.current = last.id;
    if (first || atBottom.current || last.from === me) toBottom(!first);
    else if (last.from !== me) setNewCount((n) => n + 1);
  }, [messages, me]);
  const onScroll = () => {
    const el = scroller.current;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current && newCount) setNewCount(0);
  };
  const earlier = () => { keepFrom.current = scroller.current.scrollHeight - scroller.current.scrollTop; loadMore(); };

  // ---- phones, like WhatsApp: the conversation fills the screen and the keyboard pushes only the box up.
  // The app is sized to the part of the screen the keyboard leaves free, so the header stays at the top,
  // the page never slides or grows, and the newest message stays just above the box.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !window.matchMedia('(max-width: 860px)').matches) return undefined;
    const root = document.documentElement;
    root.classList.add('chat-full');
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
        if (window.scrollY) window.scrollTo(0, 0); // iPhone slides the whole page up to show the box; undo that
        const el = scroller.current;
        if (el && atBottom.current) el.scrollTop = el.scrollHeight;
      });
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      root.classList.remove('chat-full');
      root.style.removeProperty('--vvh');
    };
  }, []);

  // ---- read: while the conversation is on screen
  const unreadNow = api.unread;
  useEffect(() => {
    if (!unreadNow) return undefined;
    const mark = () => document.visibilityState === 'visible' && markChatRead(chatId, user).catch(() => {});
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [unreadNow, chatId, user]);

  const jump = (id, quiet) => {
    const el = document.getElementById(`m-${id}`);
    if (!el) { if (!quiet) toast('That message is further back. Load earlier messages to see it.', 'info'); return false; }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('cm-flash');
    setTimeout(() => el.classList.remove('cm-flash'), 1200);
    return true;
  };
  // opened from a search result: go to that message
  useEffect(() => {
    if (!jumpTo || !messages) return undefined;
    const t = setTimeout(() => { jump(jumpTo); onJumped(); }, 120);
    return () => clearTimeout(t);
  }, [jumpTo, messages]); // eslint-disable-line react-hooks/exhaustive-deps
  // search: newest match first, ↑ goes further back
  useEffect(() => { setFi(0); }, [fq]);
  useEffect(() => {
    if (finding && found.length) jump(found[found.length - 1 - fi].id, true);
  }, [fi, found.length, finding]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (d) => found.length && setFi((i) => (i + d + found.length) % found.length);
  const closeFind = () => { setFinding(false); setFq(''); };

  // ---- typing…
  function onType(v) {
    setText(v);
    const now = Date.now();
    if (v.trim() && now - lastTyping.current > 3000) {
      lastTyping.current = now;
      setTyping(chatId, user, true).catch(() => {});
    } else if (!v.trim() && lastTyping.current) {
      lastTyping.current = 0;
      setTyping(chatId, user, false).catch(() => {});
    }
  }
  // ---- stickers: my favourites and recents (in my account, on every device)
  const mine = useMyStickers(user.uid);
  // a sticker from the panel: sent at once (the panel stays open, like WhatsApp), and to the top of my recents
  async function sendStickerMsg(s) {
    const r = reply ? quoteOf(reply) : null;
    if (editing) { setEditing(null); setText(''); }
    setReply(null);
    const st = stickerOf(s);
    try {
      await sendSticker(chatId, user, st, r);
    } catch (er) {
      toast(`Sticker not sent: ${friendlyError(er)}`, 'err');
      return false;
    }
    touchSticker(user.uid, st, mine.docs).catch(() => {});
    return true;
  }
  async function favSticker(s, on) {
    setMenu(null);
    const st = stickerOf(s);
    try {
      await setFav(user.uid, st, on, mine.docs);
    } catch (er) {
      return toast(friendlyError(er), 'err');
    }
    const id = toast({
      title: on ? 'Added to favourites' : 'Removed from favourites',
      action: { label: 'Undo', onClick() { setFav(user.uid, st, !on, mine.docs).catch(() => {}); toast.close(id); } },
    });
  }
  // made from a photo: kept in Favourites, then sent
  async function sendMade(s) {
    await setFav(user.uid, s, true, mine.docs).catch(() => {});
    if (!(await sendStickerMsg(s))) throw new Error('The sticker was saved in your Favourites, but not sent. Try again from there.');
  }
  // bringing stickers in (from WhatsApp): they're added to my Favourites
  const [importing, setImporting] = useState(null); // { done, total }
  const mineRef = useRef(mine);
  mineRef.current = mine;
  async function runImport(files) {
    if (importing || !files.length) return;
    setImporting({ done: 0, total: files.length });
    try {
      const r = await importStickers(user.uid, files, mineRef.current.docs, setImporting);
      const parts = [r.added && `Added ${r.added} to Favourites`, r.already && `${r.already} already there`,
        r.failed && `${r.failed} couldn't be read`, r.full && `${r.full} left out (you can keep up to 200)`].filter(Boolean);
      toast(parts.join(' · ') || 'Nothing to add', r.added ? 'ok' : 'err');
    } catch (er) {
      toast(`Import stopped: ${friendlyError(er)}`, 'err');
    }
    setImporting(null);
  }
  // stickers shared to the app from Android's share sheet, waiting since the app opened
  useEffect(() => {
    if (!mine.ready) return;
    takeSharedStickers().then((files) => {
      if (!files.length) return;
      setEmoji(true);
      runImport(files);
    });
  }, [mine.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const stickerPanel = { mine, onSend: sendStickerMsg, onFav: favSticker, onMade: sendMade, onImport: runImport, importing };
  // an emoji from the picker, where the cursor is
  function insert(e) {
    const el = input.current;
    const a = el ? el.selectionStart : text.length;
    const b = el ? el.selectionEnd : text.length;
    const next = text.slice(0, a) + e + text.slice(b);
    onType(next);
    requestAnimationFrame(() => {
      if (!el) return;
      if (!coarse.current) el.focus();
      el.setSelectionRange(a + e.length, a + e.length);
    });
  }

  async function submit(e) {
    e?.preventDefault();
    const v = text.trim();
    if (!v || sending) return;
    if (v.length > MAX_MESSAGE) return toast(`Messages can be up to ${MAX_MESSAGE} characters.`, 'err');
    setSending(true);
    setEmoji(false);
    try {
      if (editing) {
        if (Date.now() - ms(editing.createdAt) >= EDIT_MINS * 60000) { setEditing(null); setText(''); return toast("This message can't be edited any more. Messages can be edited for 3 hours.", 'err'); }
        if (v !== editing.text) await editMessage(chatId, editing.id, v);
        setEditing(null);
      } else {
        const r = reply ? quoteOf(reply) : null;
        setText('');
        setReply(null);
        lastTyping.current = 0;
        await sendMessage(chatId, user, v, r);
        if (show !== 'all') setShow('all');
      }
      setText('');
    } catch (er) {
      setText(v);
      toast(`Not sent: ${friendlyError(er)}`, 'err');
    }
    setSending(false);
    input.current?.focus();
  }

  const startReply = (m) => { setEditing(null); setReply(m); setMenu(null); input.current?.focus(); };
  const startEdit = (m) => { setReply(null); setEditing(m); setText(m.text); setMenu(null); setTimeout(() => input.current?.focus(), 0); };
  const cancelBar = () => { if (editing) setText(''); setEditing(null); setReply(null); };
  const copy = (m) => { navigator.clipboard?.writeText(m.text).then(() => toast('Copied')).catch(() => {}); setMenu(null); };
  const remove = async (m) => {
    setConfirmDel(null);
    setMenu(null);
    try { await deleteMessage(chatId, m.id); } catch (er) { toast(friendlyError(er), 'err'); }
  };

  // close the message menu on click elsewhere / Esc
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (!e.target.closest?.('.msg-menu')) setMenu(null); };
    const key = (e) => e.key === 'Escape' && setMenu(null);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key); };
  }, [menu]);

  // day separators and groups
  const rows = useMemo(() => {
    const out = [];
    let prev = null;
    for (const m of shownMessages || []) {
      const d = toDate(m.createdAt);
      if (!prev || dayKey(toDate(prev.createdAt)) !== dayKey(d)) out.push({ day: dayLabel(d), key: `d-${m.id}` });
      const first = !prev || prev.from !== m.from || ms(m.createdAt) - ms(prev.createdAt) > GROUP_MS
        || dayKey(toDate(prev.createdAt)) !== dayKey(d);
      out.push({ m, first, key: m.id });
      prev = m;
    }
    // the last of a group carries the avatar and the footer (time, ticks)
    out.forEach((r, i) => { if (r.m) { const next = out.slice(i + 1).find((x) => x.m); r.last = !next || next.first; } });
    return out;
  }, [shownMessages]);

  const byId = useMemo(() => new Map((messages || []).map((m) => [m.id, m])), [messages]);
  const status = typing ? 'typing…' : seenLabel(person);
  const menuMsg = menu && (messages || []).find((x) => x.id === menu.id);
  const current = finding && found.length ? found[found.length - 1 - fi].id : null;
  const empty = !text.trim() && !editing;

  // the box grows with the message up to about six lines, then scrolls inside itself (browsers without
  // CSS field-sizing, such as older iPhones, need this); the messages above stay pinned to the newest
  useLayoutEffect(() => {
    const el = input.current;
    if (el && !(window.CSS?.supports?.('field-sizing', 'content'))) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
    }
    const sc = scroller.current;
    if (sc && atBottom.current) sc.scrollTop = sc.scrollHeight;
  }, [text, rec, reply, editing]);

  const railProps = {
    items: railTasks(byList, taskLists, cards, lists), shares: taskLists.length, me: myFirst, uid: user.uid, name: theirFirst,
    onToggle: toggleTask, onOpenList, onOpenTask: (r) => { setRailOpen(false); setOpenTask(r); }, addTo, onAdd: openPad,
  };
  const filters = (
    <span className="chat-filters" role="group" aria-label="Show messages">
      {[['all', 'All'], ['tasks', 'Tasks only'], ['open', 'Unchecked']].map(([k, label]) => (
        <button key={k} type="button" className="wa-chip" aria-pressed={show === k} onClick={() => setShow(k)}>{label}</button>
      ))}
    </span>
  );
  return (
    <>
    <div className="chat-conv">
      <header className="chat-h">
        {showBack && (
          <button type="button" className="wa-ic" onClick={back.onClick} aria-label="Back to Chats" title="Chats"><Svg name="back" /></button>
        )}
        <button type="button" className="chat-h-who" onClick={onInfo} title="Contact info">
          <Avatar person={{ email: other, displayName: name, photoURL: person?.photoURL || '' }} size={40} title={false} />
          <span className="chat-h-b">
            <b>{name}</b>
            <span className={typing ? 'chat-status typing' : 'chat-status'}>
              {typing ? status : status ? (
                // phones drop "· Private partner space" so "Last seen …" isn't cut off
                <>{`${status.charAt(0).toUpperCase()}${status.slice(1)}`}<span className="chat-status-tag"> · Private partner space</span></>
              ) : 'Private partner space'}
            </span>
          </span>
        </button>
        {filters}
        <span className="wa-icons">
          {calls && (
            <>
              <button type="button" className="wa-ic" onClick={() => calls.start('video')} disabled={calls.active}
                aria-label={`Video call ${name}`} title="Video call"><CallIcon name="video" size={22} /></button>
              <button type="button" className="wa-ic" onClick={() => calls.start('voice')} disabled={calls.active}
                aria-label={`Voice call ${name}`} title="Voice call"><CallIcon name="phone" size={21} /></button>
            </>
          )}
          {/* Shared tasks: a drawer wherever the panel beside the chat doesn't fit (or isn't there) */}
          <button type="button" className={['wa-ic hide-xs tasks-btn', rail && 'rail-on', railOpen && 'on'].filter(Boolean).join(' ')}
            onClick={() => setRailOpen((o) => !o)} aria-label="Shared tasks" aria-expanded={railOpen} title="Shared tasks"><Svg name="addTask" /></button>
          <button type="button" className={pad?.view === 'book' ? 'wa-ic hide-xs on' : 'wa-ic hide-xs'} onClick={() => setPad({ view: 'book' })}
            aria-label="Notebooks" title={`Notebooks${notes?.length ? ` · ${notes.length} page${notes.length === 1 ? '' : 's'}` : ''}`}><Svg name="book" /></button>
          <button type="button" className={finding ? 'wa-ic hide-xs on' : 'wa-ic hide-xs'} onClick={() => (finding ? closeFind() : setFinding(true))}
            aria-label="Search messages" title="Search messages"><Svg name="search" /></button>
          <DotsMenu label="Chat menu" items={[
            // phones: All / Tasks only / Unchecked live here, first, instead of under the name
            { heading: 'Show', className: 'xs-only' },
            ...[['all', 'All'], ['tasks', 'Tasks only'], ['open', 'Unchecked']].map(([k, label]) => (
              { label, checked: show === k, className: 'xs-only', onClick: () => setShow(k) })),
            { heading: 'Chat', className: 'xs-only' },
            { label: 'Add shared task', className: 'xs-only', onClick: openPad },
            { label: 'Contact info', onClick: onInfo },
            { label: 'Shared tasks', onClick: () => setRailOpen(true) },
            { label: 'Notebooks', onClick: () => setPad({ view: 'book' }) },
            { label: 'Search messages', onClick: () => setFinding(true) },
          ]} />
        </span>
      </header>

      {finding && (
        <div className="chat-find">
          <Svg name="search" size={16} />
          <input autoFocus value={fq} onChange={(e) => setFq(e.target.value)} placeholder="Search messages" aria-label="Search messages"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowUp') { e.preventDefault(); step(1); }
              if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
              if (e.key === 'Escape') closeFind();
            }} />
          <span className="chat-find-n" aria-live="polite">{fq.trim() ? (found.length ? `${fi + 1} of ${found.length}` : 'No results') : ''}</span>
          <button type="button" className="wa-ic small" onClick={() => step(1)} disabled={!found.length} aria-label="Older match"><Svg name="up" size={18} /></button>
          <button type="button" className="wa-ic small" onClick={() => step(-1)} disabled={!found.length} aria-label="Newer match"><Svg name="down" size={18} /></button>
          <button type="button" className="wa-ic small" onClick={closeFind} aria-label="Close search"><Svg name="close" size={18} /></button>
        </div>
      )}

      <div className="chat-scroll" ref={scroller} onScroll={onScroll}>
        <div className="chat-inner">
          {hasMore && <button type="button" className="chat-earlier" onClick={earlier}>Load earlier messages</button>}
          <p className="chat-e2e"><Svg name="lock" size={12} /> Only you and {name} can read this chat. Nobody else can join it.</p>
          {messages === null ? <Loading hint="Getting your messages" /> : messages.length === 0 && (
            <p className="chat-empty">Say hi to {name} 👋</p>
          )}
          {rows.map((r) => (r.day ? (
            <div key={r.key} className="chat-day"><span>{r.day}</span></div>
          ) : (
            <Bubble key={r.key} m={r.m} first={r.first} last={r.last} mine={r.m.from === me} name={name} me={me}
              who={r.m.from === me ? { email: me, displayName: nameOf(user), photoURL: user.photoURL || '' } : { email: other, displayName: name, photoURL: person?.photoURL || '' }}
              tick={tickState(r.m, theirDelivered, theirRead)} q={finding ? fq : ''} quoted={r.m.reply ? byId.get(r.m.reply.id) : null} calls={calls} current={current === r.m.id}
              onMenu={(x, y) => setMenu({ id: r.m.id, x, y })} onReply={() => startReply(r.m)} onJump={jump}
              card={r.m.task && !r.m.deleted ? (
                <TaskCard card={cardFor(r.m)} me={myFirst} uid={user.uid} name={theirFirst} onToggle={toggleTask} onOpenList={onOpenList} onOpenTask={setOpenTask} />
              ) : null} />
          )))}
          {show !== 'all' && messages && !rows.length && (
            <p className="chat-empty">{show === 'open' && cards.length ? 'Every task in this chat is ticked off.' : 'No shared tasks in this chat yet. Turn on + Task to add one.'}</p>
          )}
          {/* their typing: a status marker under the last message, the words shimmering */}
          {typing && (
            <div className="chat-typing" role="status">
              <span className="chat-typing-t"><b>{name}</b> is typing…</span>
            </div>
          )}
        </div>
      </div>

      {newCount > 0 && (
        <button type="button" className="chat-new" onClick={() => toBottom(true)}>↓ {newCount} new message{newCount > 1 ? 's' : ''}</button>
      )}

      {menuMsg && (
        <div className="msg-menu" role="menu" style={{ left: Math.min(menu.x, window.innerWidth - 200), top: Math.min(menu.y, window.innerHeight - 220) }}>
          {!menuMsg.deleted && <button type="button" role="menuitem" onClick={() => startReply(menuMsg)}>Reply</button>}
          {!menuMsg.deleted && menuMsg.sticker && (
            <button type="button" role="menuitem" onClick={() => favSticker(menuMsg.sticker, !mine.isFav(menuMsg.sticker))}>
              {mine.isFav(menuMsg.sticker) ? 'Remove from favourites' : 'Add to favourites'}
            </button>
          )}
          {!menuMsg.deleted && menuMsg.task && onOpenList && (lists || []).some((l) => l.id === menuMsg.task.listId) && (
            <button type="button" role="menuitem" onClick={() => { setMenu(null); onOpenList(menuMsg.task.listId); }}>Open its list</button>
          )}
          {!menuMsg.deleted && !menuMsg.audio && !menuMsg.sticker && !menuMsg.call && !menuMsg.task && <button type="button" role="menuitem" onClick={() => copy(menuMsg)}>Copy</button>}
          {menuMsg.from === me && !menuMsg.deleted && !menuMsg.audio && !menuMsg.sticker && !menuMsg.call && !menuMsg.task && Date.now() - ms(menuMsg.createdAt) < EDIT_MINS * 60000 && (
            <button type="button" role="menuitem" onClick={() => startEdit(menuMsg)}>Edit</button>
          )}
          {menuMsg.from === me && !menuMsg.deleted && (confirmDel === menuMsg.id ? (
            <button type="button" role="menuitem" className="danger" onClick={() => remove(menuMsg)}>Tap again to delete for everyone</button>
          ) : (
            <button type="button" role="menuitem" className="danger" onClick={() => setConfirmDel(menuMsg.id)}>Delete for everyone</button>
          ))}
        </div>
      )}

      <form className="chat-compose" onSubmit={submit}>
        {emoji && <EmojiPicker onPick={insert} stickers={stickerPanel} onClose={() => setEmoji(false)} />}
        {(reply || editing) && (
          <div className="chat-bar">
            <div className="chat-bar-b">
              <b>{editing ? 'Edit message' : reply.from === me ? 'You' : name}</b>
              <span>{previewOf(editing || reply)}</span>
            </div>
            {reply?.sticker && <img className="chat-bar-stk" src={stickerSrc(reply.sticker)} alt="" />}
            <button type="button" className="ic" onClick={cancelBar} aria-label="Cancel">✕</button>
          </div>
        )}
        <div className="chat-row">
          <div className={text ? 'chat-pill has-text' : 'chat-pill'}>
            {rec ? (
              <div className="rec-row">
                <span className="rec-dot" aria-hidden="true" />
                <span className="rec-time" aria-live="polite">{mmss(recSecs)}</span>
                <span className="rec-hint">Recording… up to {mmss(MAX_VOICE_SECS)}</span>
                <button type="button" className="wa-ic" onClick={() => stopRec(true)}
                  aria-label="Throw the recording away" title="Throw away"><Svg name="trash" size={22} /></button>
              </div>
            ) : (
              <>
                <button type="button" className="task-chip" aria-pressed={!!pad} aria-haspopup="dialog" onClick={openPad} disabled={!!editing}
                  title="Add a shared task (opens the notepad)"><Svg name="addTask" size={17} /><span>Task</span></button>
                <button type="button" className={emoji ? 'wa-ic on' : 'wa-ic'} onClick={() => setEmoji((o) => !o)}
                  aria-label={emoji ? 'Close emoji' : 'Emoji'} aria-expanded={emoji} title="Emoji and stickers"><Svg name="smile" size={22} /></button>
                <textarea ref={input} className="chat-in" rows={1} value={text} maxLength={MAX_MESSAGE}
                  placeholder={editing ? 'Edit your message' : 'Type a message…'}
                  aria-label="Message" enterKeyHint={coarse.current ? 'enter' : 'send'}
                  onChange={(e) => onType(e.target.value)}
                  onBlur={() => { if (lastTyping.current) { lastTyping.current = 0; setTyping(chatId, user, false).catch(() => {}); } }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !coarse.current) { e.preventDefault(); submit(); }
                    if (e.key === 'Escape') { if (emoji) setEmoji(false); else if (reply || editing) cancelBar(); }
                  }} />
                <button type="button" className="wa-ic" onClick={startRec} disabled={sending}
                  aria-label="Record a voice note" title="Record a voice note"><Svg name="mic" size={21} /></button>
              </>
            )}
          </div>
          {rec ? (
            <button type="button" className="chat-send" onClick={() => stopRec(false)} aria-label="Send voice note" title="Send voice note">
              <Svg name="arrowUp" size={21} sw={2.4} />
            </button>
          ) : (
            <button type="submit" className="chat-send" disabled={sending || empty}
              aria-label={editing ? 'Save' : 'Send'} title={editing ? 'Save' : 'Send'}>
              <Svg name={editing ? 'check' : 'arrowUp'} size={21} sw={2.4} />
            </button>
          )}
        </div>
        {/* under the box: Add shared task (opens the notepad) */}
        {!rec && !editing && (
          <div className="chat-under">
            <button type="button" className="cu-add" onClick={openPad} aria-haspopup="dialog">
              <Svg name="addBox" size={16} />Add shared task
            </button>
          </div>
        )}
      </form>
      {pad && (
        <TaskNotepad start={pad} notes={notes} books={books} log={noteLog} chatId={chatId} user={user} onOpenList={onOpenList} lists={taskLists} listId={addTo?.id} me={myFirst} name={theirFirst} reply={reply}
          replyName={reply ? (reply.from === me ? 'You' : name) : ''} onClose={() => setPad(null)} onAdd={addFromPad} />
      )}
      {openTask && (
        <ChatTaskPopup at={openTask} byList={byList} lists={lists} user={user} onOpenList={onOpenList} onClose={() => setOpenTask(null)} />
      )}
      {railOpen && (
        <div className="rail-drawer" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget) setRailOpen(false); }}>
          <TaskRail {...railProps} onAdd={() => { setRailOpen(false); openPad(); }} onClose={() => setRailOpen(false)} />
        </div>
      )}
    </div>
    {rail && <TaskRail {...railProps} />}
    </>
  );
}

// A voice note: play / pause and a seekable bar. The length shown is the one stored with the note, because the
// browser reports Infinity for the length of audio recorded in Chrome. The audio element is made on the first
// play, so a page of messages doesn't decode every note at once.
let nowPlaying = null;
function VoiceNote({ audio }) {
  const el = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [bad, setBad] = useState(false);
  const total = Math.max(1, audio.duration || 1);

  useEffect(() => () => {
    const a = el.current;
    if (a) { a.pause(); a.removeAttribute('src'); a.load(); }
    if (nowPlaying === a) nowPlaying = null;
  }, []);

  function make() {
    const a = new Audio(`data:${audio.mime};base64,${audio.data}`);
    a.addEventListener('timeupdate', () => setT(Math.min(a.currentTime, total)));
    a.addEventListener('ended', () => { setPlaying(false); setT(0); a.currentTime = 0; });
    a.addEventListener('pause', () => setPlaying(false));
    a.addEventListener('play', () => setPlaying(true));
    a.addEventListener('error', () => { setBad(true); setPlaying(false); });
    el.current = a;
    return a;
  }
  async function toggle() {
    const a = el.current || make();
    if (!a.paused) { a.pause(); return; }
    if (nowPlaying && nowPlaying !== a) nowPlaying.pause();
    nowPlaying = a;
    try { await a.play(); } catch { setBad(true); }
  }
  function seek(v) {
    const a = el.current || make();
    a.currentTime = v;
    setT(v);
  }

  if (bad) return <span className="cm-t vn-bad">🎤 Can't play this voice note on this device</span>;
  return (
    <div className="vn">
      <button type="button" className="vn-play" onClick={toggle} aria-label={playing ? 'Pause voice note' : 'Play voice note'}>
        {playing ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1" /><rect x="13.5" y="4" width="4.5" height="16" rx="1" /></svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" /></svg>
        )}
      </button>
      <div className="vn-mid">
        <input type="range" className="vn-track" min={0} max={total} step={0.1} value={t}
          style={{ '--p': `${Math.min(100, (t / total) * 100)}%` }}
          onChange={(e) => seek(Number(e.target.value))} aria-label="Voice note position" />
        <span className="vn-time">{mmss(playing || t > 0 ? t : total)}{(playing || t > 0) && ` / ${mmss(total)}`}</span>
      </div>
    </div>
  );
}

// One message. Long-press (phones) or the ⌄ (computers) for Reply / Copy / Edit / Delete; swipe right to reply.
// q: the in-chat search (matches highlighted) · current: the match being shown
function Bubble({ m, first, last, mine, name, me, who, tick, q, current, quoted, calls, onMenu, onReply, onJump, card }) {
  const d = toDate(m.createdAt);
  const press = useRef(null);
  const [dx, setDx] = useState(0);
  const sticker = !m.deleted && m.sticker;
  const big = !m.deleted && !m.audio && !sticker && !m.call && !q && bigEmoji(m.text);
  const hit = q && !m.deleted && !m.audio && !sticker && !m.call && m.text.toLowerCase().includes(q.trim().toLowerCase()) && q.trim();

  const down = (e) => {
    if (e.target.closest('a, button')) return;
    const start = { x: e.clientX, y: e.clientY, t: null, swiping: false };
    if (e.pointerType !== 'mouse') start.t = setTimeout(() => { navigator.vibrate?.(15); onMenu(e.clientX, e.clientY); press.current = null; }, 480);
    press.current = start;
  };
  const move = (e) => {
    const p = press.current;
    if (!p) return;
    const mx = e.clientX - p.x;
    if (Math.abs(e.clientY - p.y) > 12 || Math.abs(mx) > 8) clearTimeout(p.t);
    if (e.pointerType !== 'mouse' && mx > 10 && Math.abs(e.clientY - p.y) < 30) { p.swiping = true; setDx(Math.min(mx, 80)); }
  };
  const up = () => {
    const p = press.current;
    press.current = null;
    if (p) clearTimeout(p.t);
    if (p?.swiping && dx > 55 && !m.deleted) onReply();
    setDx(0);
  };

  // [avatar] [bubble / footer], mine on the right with my avatar on the outside; one avatar and one footer per group
  const showFoot = last || m.pending || (m.editedAt && !m.deleted);
  return (
    <div id={`m-${m.id}`}
      className={['cm', mine ? 'cm-mine' : 'cm-theirs', first && 'cm-first', last && 'cm-last', current && 'cm-current'].filter(Boolean).join(' ')}>
      <div className="cm-av">{last && <Avatar person={who} size={28} title={false} />}</div>
      <div className="cm-col">
        <div className={['cm-b', big && 'cm-big', sticker && 'cm-sticker', card && 'cm-task', m.deleted && 'cm-deleted'].filter(Boolean).join(' ')}
          title={clock(d)}
          style={dx ? { transform: `translateX(${dx}px)` } : undefined}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onContextMenu={(e) => { e.preventDefault(); onMenu(e.clientX, e.clientY); }}>
          {m.reply && !m.deleted && (
            <button type="button" className="cm-quote" onClick={() => onJump(m.reply.id)}>
              <span className="cm-quote-b">
                <b>{m.reply.from === me ? 'You' : name}</b>
                <span>{m.reply.text}</span>
              </span>
              {quoted?.sticker && !quoted.deleted && <img className="cm-quote-stk" src={stickerSrc(quoted.sticker)} alt="" />}
            </button>
          )}
          {m.deleted ? (
            <span className="cm-t">🚫 {mine ? 'You deleted this message' : 'This message was deleted'}</span>
          ) : m.call ? (
            <CallLine c={m.call} mine={mine} calls={calls} />
          ) : card ? (
            card
          ) : sticker ? (
            <img className="cm-stk" src={stickerSrc(m.sticker)} alt={stickerLabel(m.sticker)} width={160} height={160} draggable={false} />
          ) : m.audio ? (
            <VoiceNote audio={m.audio} />
          ) : (
            <span className="cm-t">{hit ? <Hl text={m.text} q={q} /> : <Linked text={m.text} />}</span>
          )}
          {!m.deleted && (
            <button type="button" className="cm-more" aria-label="Message options"
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.left, r.bottom + 4); }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>
          )}
        </div>
        {/* the footer under the bubble: edited · time · ticks (mine) */}
        {showFoot && (
          <div className="cm-meta">
            {m.editedAt && !m.deleted && <em>Edited ·</em>}
            {mine && !m.deleted && tick !== 'pending' && <span>{TICK_LABEL[tick]} ·</span>}
            {m.pending ? 'Sending…' : clock(d)}
            {mine && !m.deleted && <Ticks state={tick} />}
          </div>
        )}
      </div>
    </div>
  );
}

// A call in the chat: "Voice call · 4:12", "Missed video call", with Call back
function CallLine({ c, mine, calls }) {
  const missed = !mine && c.status !== 'ended';
  return (
    <span className="cm-call">
      <span className={missed ? 'cm-call-ic missed' : 'cm-call-ic'}><CallIcon name={c.kind === 'video' ? 'video' : 'phone'} size={18} /></span>
      <span className="cm-call-t">{callText(c, mine)}</span>
      {calls && (
        <button type="button" className="cm-call-back" onClick={() => calls.start(c.kind)} disabled={calls.active}>Call back</button>
      )}
    </span>
  );
}

// Like WhatsApp: 🕓 sending (not on the server yet) · ✓ sent · ✓✓ delivered (grey) · ✓✓ read (blue)
export function tickState(m, deliveredAt, readAt) {
  if (m.pending) return 'pending';
  const at = ms(m.createdAt);
  if (readAt >= at) return 'read';
  if (deliveredAt >= at) return 'delivered';
  return 'sent';
}
const TICK_LABEL = { pending: 'Sending', sent: 'Sent', delivered: 'Delivered', read: 'Read' };

function Ticks({ state }) {
  return (
    <span className={`cm-ticks ${state}`} title={TICK_LABEL[state]} aria-label={TICK_LABEL[state]}>
      {state === 'pending' ? (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
        </svg>
      ) : (
        <svg width="17" height="11" viewBox="0 0 17 11" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 6l3 3 6.5-8" />
          {state !== 'sent' && <path d="M7 8.6l.9.9 6.5-8" />}
        </svg>
      )}
    </span>
  );
}

export function ChatIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z" /><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" />
    </svg>
  );
}

// The Notebooks page (sidebar → Notebooks), laid out like Love letters: every notebook the two of you share, each
// with its pages as paper cards, newest first, and what each of you did lately. A page opens in the same notepad
// as in the chat (and Add task there puts its card in the chat too).
export function NotebooksPage({ api, user, lists = [], nicks = null, onOpenChat, onOpenList }) {
  const toast = useToast();
  const { chatId, other } = api;
  const [notes, setNotes] = useState(null);
  const [books, setBooks] = useState(null);
  const [log, setLog] = useState(null);
  useEffect(() => (chatId ? watchNotes(chatId, setNotes, () => setNotes([])) : undefined), [chatId]);
  useEffect(() => (chatId ? watchNotebooks(chatId, setBooks, () => setBooks([])) : undefined), [chatId]);
  useEffect(() => (chatId ? watchNoteLog(chatId, setLog, () => setLog([])) : undefined), [chatId]);
  const [pad, setPadState] = useState(null);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  // my own record of the pages I opened (Recents, Favorites), the dashboard's tab, and a page in side peek
  const [visits, setVisits] = useState(null);
  useEffect(() => watchNoteVisits(user.uid, setVisits, () => setVisits({})), [user.uid]);
  const [tab, setTabState] = useState('recents');
  useEffect(() => { try { const t = localStorage.getItem('notebooks-tab'); if (t) setTabState(t); } catch { /* not kept */ } }, []);
  const setTab = (t) => { setTabState(t); try { localStorage.setItem('notebooks-tab', t); } catch { /* not kept */ } };
  const [peek, setPeek] = useState(null);
  // a link to a page (Copy link, Open in new tab): ?view=notebooks&page=<id> opens it once the pages are in
  const linked = useRef(null);
  useEffect(() => {
    if (linked.current === undefined) return;
    if (linked.current === null) {
      const p = new URLSearchParams(window.location.search).get('page');
      linked.current = p || undefined;
      if (!p) return;
    }
    if (notes === null) return;
    const id = linked.current;
    linked.current = undefined;
    const u = new URL(window.location.href);
    u.searchParams.delete('page');
    window.history.replaceState(window.history.state, '', u);
    const n = notes.find((x) => x.id === id);
    if (n) setPad({ noteId: id, bookId: bookOfNote(n) });
    else toast("That page isn't in your notebooks any more", 'err');
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  // computers can open a page in side peek, beside the table
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 861px)');
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // an open notebook is a step in the history, so the browser's / phone's Back closes it
  useEffect(() => {
    const onPop = () => { if (!window.history.state?.nbPad) setPadState(null); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const setPad = (p) => {
    if (p && !window.history.state?.nbPad) {
      const st = window.history.state || {};
      window.history.pushState({ ...st, depth: (st.depth || 0) + 1, nbPad: true }, '', window.location.href);
    }
    if (!p && window.history.state?.nbPad) { window.history.back(); return; }
    setPadState(p);
  };

  const taskLists = useMemo(() => chatListsFor(lists, other), [lists, other]);
  const [listPick, setListPick] = useState(null);
  useEffect(() => { try { setListPick(localStorage.getItem(LIST_KEY)); } catch { /* not kept */ } }, []);
  const addTo = taskLists.find((l) => l.id === listPick) || taskLists.find((l) => /couple/i.test(l.title || '')) || taskLists[0] || null;

  if (api.chat === undefined) return <div className="board-wrap"><Loading variant="page" hint="Opening your notebooks" /></div>;
  const name = nicks?.mine || nickOf(other) || api.chat?.names?.[other] || (other || '').split('@')[0];
  const theirFirst = (name || '').split(' ')[0];
  const myFirst = nicks?.theirs || nameOf(user).split(' ')[0];

  if (!api.chat) {
    return (
      <div className="board-wrap letters-wrap nbp">
        <header className="bar"><div className="bar-left"><h1>Notebooks</h1>
          <div className="meta">Notebooks are shared in your private chat.</div></div></header>
        <div className="page-body">
          <p className="muted letters-empty">Start your chat first; then the two of you can write in shared notebooks.</p>
          <button type="button" className="btn primary" onClick={onOpenChat}>Open Chat</button>
        </div>
      </div>
    );
  }

  async function addFromPad({ title, notes: taskNotes, due, listId }) {
    const list = taskLists.find((l) => l.id === listId) || addTo;
    if (!list) throw new Error(`Share a list with ${theirFirst} first.`);
    setListPick(list.id);
    try { localStorage.setItem(LIST_KEY, list.id); } catch { /* not kept */ }
    const id = await addTask(list, user, title, due, taskNotes);
    try {
      await sendTaskCard(chatId, user, { listId: list.id, id, text: title });
    } catch (er) {
      toast(`Added to ${list.title}, but its card didn't reach the chat: ${friendlyError(er)}`, 'err');
    }
    return { listId: list.id, id };
  }

  const allBooks = [{ id: MAIN_BOOK, title: MAIN_TITLE, color: 'mint' }, ...(books || [])];
  const textOf = cardText;
  const matches = (n) => !q || (n.title || '').toLowerCase().includes(q) || textOf(n).toLowerCase().includes(q);
  const shown = (notes || []).filter(matches);
  const me = emailOf(user);
  const whoOf = (email, whoName) => (email === me ? 'You' : (whoName || theirFirst).split(' ')[0]);
  const loading = notes === null || books === null;

  const padProps = {
    start: pad, notes, books, log, chatId, user, onOpenList, lists: taskLists, listId: addTo?.id, me: myFirst, name: theirFirst,
    reply: null, replyName: '', onClose: () => setPad(null), onAdd: addFromPad,
    onOpenPage: (p) => setPad(p), // a page picked in All notebooks opens as a page (NotebookPage)
  };
  // a page (or a new one) opens as NotebookPage; All notebooks, a notebook's pages and Activity stay in the notepad
  const isPage = pad && !pad.view;
  const visit = (id) => { visitNote(user.uid, chatId, id).catch(() => {}); };
  // a page opens as a page of its own on every screen: ‹ Notebooks (or the browser's / phone's Back) goes back
  if (pad) {
    return (
      <div className={`board-wrap letters-wrap nbp nbp-open${isPage ? ' nbp-page' : ''}`}>
        {!isPage && (
          <header className="bar nbp-open-bar">
            <BackLink back={{ label: 'Notebooks', onClick: () => setPad(null) }} />
          </header>
        )}
        <div className="page-body nbp-open-body">
          {isPage ? (
            <NotebookPage key={JSON.stringify(pad)} start={pad} notes={notes} books={books} chatId={chatId} user={user} name={theirFirst}
              lists={taskLists} onAdd={addFromPad} onOpenList={onOpenList} onBack={() => setPad(null)} onVisit={visit} />
          ) : (
            <div className="chat-shell nbp-inline">
              <TaskNotepad {...padProps} inline />
            </div>
          )}
        </div>
      </div>
    );
  }

  const card = (n) => {
    const body = textOf(n);
    const when = n.updatedAt ? toDate(n.updatedAt) : null;
    return (
      <article key={n.id} className={`nb-page ink-${n.ink || 'blue'}`}>
        <button type="button" className="nb-open" onClick={() => setPad({ noteId: n.id, bookId: bookOfNote(n) })}
          aria-label={`Open ${n.title || 'untitled page'}`}>
          <span className="nb-date">{when ? padDate(when) : ''}</span>
          <b className="nb-title">{n.title || body.split('\n')[0] || 'Untitled'}</b>
          <span className="nb-body">{n.title ? body : body.split('\n').slice(1).join('\n')}</span>
        </button>
        <footer className="nb-f">
          <span>{whoOf(n.updatedBy, n.updatedByName)}{when ? ` · ${dayLabel(when)}` : ''}</span>
          {n.task && <span className="nb-task" title="It's a shared task"><Svg name="check" size={12} sw={3} />Task</span>}
        </footer>
      </article>
    );
  };

  // the Notebooks tab: every notebook with its pages as paper cards
  const booksTab = (
    <>
      <div className="nbl-books-top">
        <p className="muted">Shared by {myFirst} &amp; {theirFirst}. You both see every page, and what each of you did.</p>
        <button className="btn" type="button" onClick={() => setPad({ view: 'book' })}><Svg name="book" size={16} />All notebooks</button>
      </div>
      {loading && <Loading variant="inline" />}
      {!loading && allBooks.map((b) => {
        const ps = shown.filter((n) => bookOfNote(n) === b.id);
        return (
          <section key={b.id} className={`letters-sec nbp-sec c-${b.color || 'mint'}`} aria-label={b.title}>
            <h2 className="letters-h">
              <span className="nb-dot" aria-hidden="true" />
              <button type="button" className="nbp-book" onClick={() => setPad({ view: 'pages', bookId: b.id })}>{b.title}</button>
              <span className="count">{ps.length}</span>
              {b.id !== MAIN_BOOK && <span className="nbp-by">started by {whoOf(b.createdBy, b.createdByName)}</span>}
            </h2>
            <div className="nb-grid">
              <button type="button" className="nb-new" onClick={() => setPad({ title: '', bookId: b.id })}>
                <span aria-hidden="true">＋</span>{ps.length ? 'New page' : 'Write the first page'}
              </button>
              {ps.map(card)}
            </div>
          </section>
        );
      })}
    </>
  );
  // the Activity tab: what each of you did in the notebooks
  const activityTab = (log || []).length ? (
    <ol className="nb-log">
      {log.map((l) => {
        const when = l.at ? toDate(l.at) : null;
        return (
          <li key={l.id} className={l.who === me ? 'mine' : ''}>
            <span className={`nb-log-ic k-${l.kind}`} aria-hidden="true">
              <Svg name={l.kind === 'page-task' ? 'check' : l.kind.endsWith('tear') || l.kind.endsWith('delete') ? 'trash' : 'book'} size={14} sw={l.kind === 'page-task' ? 3 : 2} />
            </span>
            <span className="nb-log-t"><b>{whoOf(l.who, l.whoName)}</b> {(LOG_TEXT[l.kind] || (() => 'did something'))(l)}</span>
            <span className="nb-log-when">{when ? `${dayLabel(when) === 'Today' ? '' : `${dayLabel(when)} · `}${clock(when)}` : ''}</span>
          </li>
        );
      })}
    </ol>
  ) : <p className="muted letters-empty">When either of you writes a page or starts a notebook, it shows here.</p>;

  const peekNote = peek && wide && (notes || []).find((n) => n.id === peek);
  return (
    <>
      <NotebooksLibrary notes={notes} books={allBooks} visits={visits} chatId={chatId} user={user} me={me}
        myName={nameOf(user)} theirName={name || theirFirst} textOf={textOf} loading={loading}
        tab={tab} setTab={setTab} canPeek={wide}
        onOpen={(id) => { setPeek(null); setPad({ noteId: id, bookId: bookOfNote((notes || []).find((n) => n.id === id) || {}) }); }}
        onPeek={setPeek} onOpenBook={(id) => setPad({ view: 'pages', bookId: id })} onNewPage={() => setPad({ title: '' })}>
        {(t) => (t === 'books' ? booksTab : activityTab)}
      </NotebooksLibrary>
      {peekNote && (
        <aside className="nbl-peek" aria-label="Page in side peek">
          <NotebookPage key={`peek-${peek}`} start={{ noteId: peek, bookId: bookOfNote(peekNote) }} notes={notes} books={books} chatId={chatId}
            user={user} name={theirFirst} lists={taskLists} onAdd={addFromPad} onOpenList={onOpenList}
            onBack={() => setPeek(null)} onVisit={visit} peek />
        </aside>
      )}
    </>
  );
}
