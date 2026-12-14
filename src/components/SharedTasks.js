'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addTaskLink, deleteTask, removeTaskLink, updateTask } from '@/lib/data';
import { addDays, byDue, dueLabel, fromKey, isOverdue, monthLabel, quickDates, rangeLabel, time12, todayKey, weekday } from '@/lib/dates';
import { friendlyError } from '@/lib/firebase';
import { canWrite } from '@/lib/permissions';
import { colorFor, toDate } from '@/lib/people';
import { stepsPatch } from '@/lib/steps';
import { ActivityRows, I, visitLabel } from './NotebooksLibrary';
import { GrowText } from './NotebookPage';
import TaskDetails from './TaskDetails';
import { inDropdown } from './Select';
import { useToast } from './Toast';

// The chat's Shared tasks, in place of the conversation (‹ Chat, or the phone's Back, returns to it). A look of its own:
// a summary of what's open, due today, overdue and done this week; the open tasks as cards grouped by when they're due
// (Overdue, Today, Tomorrow, This week, Later, Someday); what's done grouped by when; and Recent activity.
// A task opens as a page; + Task / Add shared task open the composer: the task, its day and its list, with a preview
// of the card that goes into the chat.
//   page: { view: 'tasks', tab } · { view: 'new', title } · { view: 'task', listId, id }

const ms = (ts) => (ts ? toDate(ts).getTime() : 0);
const dueOf = (t) => (t.month ? monthLabel(t.month)
  : t.due ? `${rangeLabel(t.due, t.until)}${t.start ? ` · ${time12(t.start)}` : ''}` : '');
const dateText = (d) => {
  if (/^\d{4}-\d{2}$/.test(d)) return monthLabel(d).toLowerCase();
  const [day, time] = d.split(' ');
  return `${dueLabel(day).toLowerCase()}${time ? ` at ${time12(time)}` : ''}`;
};
const firstOf = (s) => (s || '').split(' ')[0];

// ---- Recent activity: what each of you did to a shared task (from the lists' own activity)
const TASK_ICON = {
  'task-add': 'plus', 'task-edit': 'pen', 'task-done': 'check', 'task-undone': 'undo', 'task-due': 'clock', 'task-notes': 'doc',
  'task-archive': 'archive', 'task-restore': 'undo', 'task-delete': 'trash', 'task-link': 'link', 'task-unlink': 'link',
};
const TASK_SAYS = {
  'task-add': (w, n) => `${w} added it to ${n.listTitle}`,
  'task-edit': (w, n) => `${w} renamed it${n.detail ? ` (it was “${n.detail}”)` : ''}`,
  'task-done': (w, n) => `${w} ticked it off in ${n.listTitle}`,
  'task-undone': (w) => `${w} reopened it`,
  'task-due': (w, n) => (n.detail ? `${w} set it for ${dateText(n.detail)}` : `${w} took its date off`),
  'task-notes': (w) => `${w} updated its details`,
  'task-archive': (w) => `${w} archived it`,
  'task-restore': (w) => `${w} brought it back`,
  'task-delete': (w, n) => `${w} deleted it from ${n.listTitle}`,
  'task-link': (w) => `${w} added a link to it`,
  'task-unlink': (w) => `${w} took a link off it`,
};

// ---- when an open task is due: its group
const GROUPS = [
  { id: 'late', label: 'Not met' }, { id: 'today', label: 'Today' }, { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'week', label: 'This week' }, { id: 'later', label: 'Later' }, { id: 'none', label: 'Someday' },
];
function groupOf(t) {
  if (isOverdue(t)) return 'late';
  if (t.month) return 'later';
  if (!t.due) return 'none';
  const today = todayKey();
  if (t.due <= today) return 'today'; // runs over several days and has started
  if (t.due === addDays(today, 1)) return 'tomorrow';
  return t.due <= addDays(today, 6 - weekday(fromKey(today))) ? 'week' : 'later';
}
// when a task was done: its group
const DONE_GROUPS = [{ id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' }, { id: 'week', label: 'Earlier this week' }, { id: 'older', label: 'Before that' }];
function doneGroupOf(t) {
  if (!t.updatedAt) return 'older';
  const d = toDate(t.updatedAt);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const day = 86400000;
  if (d >= start) return 'today';
  if (d >= start - day) return 'yesterday';
  return d >= start - 6 * day ? 'week' : 'older';
}

function Crumbs({ crumbs }) {
  return (
    <nav className="stp-crumbs" aria-label="Where you are">
      {crumbs.map((c, i) => (
        <span key={c.label} className="stp-crumb">
          {i > 0 && <span className="stp-sep" aria-hidden="true">/</span>}
          {c.onClick ? (
            <button type="button" onClick={c.onClick}>{i === 0 && <I name="back" size={14} />}{c.label}</button>
          ) : <span aria-current="page">{c.label}</span>}
        </span>
      ))}
    </nav>
  );
}

// the round tick, ringed in its list's colour
function Tick({ done, label, disabled, color, onClick, big = false }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${label}`}
      className={`stt-tick${done ? ' on' : ''}${big ? ' big' : ''}`} style={{ '--lc': color }} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onClick(); }} title={disabled ? "You can't change tasks on this list" : done ? 'Mark not done' : 'Mark done'}>
      <I name="check" size={big ? 18 : 14} sw={3} />
    </button>
  );
}

// a task as a card: tick, the task, a line of its details, its list, when, and who changed it last
function TaskTile({ c, uid, name, onToggle, onOpen }) {
  const t = c.task;
  const late = !t.done && isOverdue(t);
  const color = colorFor(c.ref.listId);
  const by = t.updatedBy === uid ? 'You' : firstOf(t.updatedByName || name);
  const when = t.done ? (t.updatedAt ? visitLabel(toDate(t.updatedAt)) : '') : dueOf(t);
  return (
    <li className={`stt-card${t.done ? ' done' : ''}${late ? ' late' : ''}`} style={{ '--lc': color }}>
      <Tick done={!!t.done} label={t.text} disabled={!c.canTick} color={color} onClick={() => onToggle(c)} />
      <button type="button" className="stt-body" onClick={() => onOpen(c)}>
        <span className="stt-title">{t.text}</span>
        {t.notes && <span className="stt-notes">{t.notes}</span>}
        <span className="stt-meta">
          <span className="stt-list"><i aria-hidden="true" />{c.list?.title || 'Shared list'}</span>
          {(when || t.done) && (
            <span className={`stt-when${late ? ' late' : ''}`}><I name={t.done ? 'check' : 'clock'} size={12} />
              {late ? `Not met · ${when}` : t.done ? `Done${when ? ` ${when.toLowerCase()}` : ''}` : when}
            </span>
          )}
          <span className="stt-by" title={t.done ? `Done by ${by}` : `Last changed by ${by}`}><b aria-hidden="true">{by.charAt(0).toUpperCase()}</b>{by}</span>
        </span>
      </button>
    </li>
  );
}

function Home({ page, go, toChat, me, name, uid, tasks, loading, shares, onToggle, activity, onNew }) {
  const tab = page.tab || 'todo';
  const setTab = (t) => go({ view: 'tasks', tab: t }, true);
  const [query, setQuery] = useState('');
  const [listId, setListId] = useState('all');
  const open = tasks.filter((c) => !c.task.done);
  const done = tasks.filter((c) => c.task.done);
  const lists = useMemo(() => {
    const m = new Map();
    for (const c of tasks) if (c.list) m.set(c.list.id, c.list);
    return [...m.values()];
  }, [tasks]);
  const q = query.trim().toLowerCase();
  const pick = (cs) => cs.filter((c) => (listId === 'all' || c.list?.id === listId)
    && (!q || c.task.text.toLowerCase().includes(q) || (c.task.notes || '').toLowerCase().includes(q)));

  const today = todayKey();
  const weekAgo = Date.now() - 7 * 86400000;
  const stats = [
    { id: 'open', label: 'Open', n: open.length, go: 'todo' },
    { id: 'today', label: 'Due today', n: open.filter((c) => !isOverdue(c.task) && c.task.due && c.task.due <= today).length, go: 'todo' },
    { id: 'late', label: 'Not met', n: open.filter((c) => isOverdue(c.task)).length, go: 'todo' },
    { id: 'done', label: 'Done this week', n: done.filter((c) => ms(c.task.updatedAt) >= weekAgo).length, go: 'done' },
  ];

  const sections = tab === 'done'
    ? DONE_GROUPS.map((g) => ({ ...g, items: pick(done).filter((c) => doneGroupOf(c.task) === g.id).sort((a, b) => ms(b.task.updatedAt) - ms(a.task.updatedAt)) }))
    : GROUPS.map((g) => ({ ...g, items: pick(open).filter((c) => groupOf(c.task) === g.id).sort((a, b) => byDue(a.task, b.task)) }));
  const shown = sections.filter((s) => s.items.length);
  const openTask = (c) => go({ view: 'task', listId: c.ref.listId, id: c.ref.id });

  const items = activity.map((n) => {
    const who = n.mine ? 'You' : name;
    const c = tasks.find((x) => x.list?.id === n.listId && x.task.text === n.text);
    return {
      id: n.id, icon: TASK_ICON[n.kind] || 'check', kind: n.kind, who, name: n.text || 'A task',
      says: (TASK_SAYS[n.kind] || ((w) => `${w} changed it`))(who, n),
      at: n.createdAt ? toDate(n.createdAt) : null,
      onOpen: c && n.kind !== 'task-delete' ? () => openTask(c) : undefined,
    };
  });

  return (
    <div className="stt">
      <Crumbs crumbs={[{ label: 'Chat', onClick: toChat }, { label: 'Shared tasks' }]} />
      <header className="stt-hero">
        <div className="stt-hero-t">
          <span className="stt-eyebrow"><I name="check" size={13} sw={2.6} />Just the two of you</span>
          <h1>Shared tasks</h1>
          <p>{me} &amp; {name}{shares > 0 ? ` · ${shares} shared list${shares > 1 ? 's' : ''}` : ''}</p>
        </div>
        <button type="button" className="btn primary stt-new" onClick={onNew}><I name="plus" size={16} sw={2.4} />New task</button>
      </header>

      <div className="stt-stats">
        {stats.map((s) => (
          <button key={s.id} type="button" className={`stt-stat s-${s.id}${s.id === 'late' && s.n ? ' hot' : ''}`} onClick={() => setTab(s.go)}>
            <span className="stt-stat-n">{loading && !tasks.length ? '–' : s.n}</span>
            <span className="stt-stat-l">{s.label}</span>
          </button>
        ))}
      </div>

      <div className="stt-bar">
        <div className="stt-seg" role="tablist" aria-label="Shared tasks">
          {[['todo', 'To do', open.length], ['done', 'Done', done.length], ['activity', 'Activity', null]].map(([id, label, n]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {label}{n !== null && <span>{n}</span>}
            </button>
          ))}
        </div>
        {tab !== 'activity' && (
          <label className="stt-search">
            <I name="search" size={15} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks" aria-label="Search tasks"
              onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }} />
          </label>
        )}
      </div>
      {tab !== 'activity' && lists.length > 1 && (
        <div className="stt-chips" role="radiogroup" aria-label="Show tasks on">
          {[{ id: 'all', title: 'Every list' }, ...lists].map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={listId === l.id} className={listId === l.id ? 'on' : ''}
              style={l.id === 'all' ? undefined : { '--lc': colorFor(l.id) }} onClick={() => setListId(l.id)}>
              {l.id !== 'all' && <i aria-hidden="true" />}{l.title}
            </button>
          ))}
        </div>
      )}

      <div className="stt-main">
        {tab === 'activity' ? (
          <ActivityRows items={items} empty="When either of you adds, ticks off or changes a shared task, it shows here." />
        ) : !shown.length ? (
          <div className="stt-empty">
            <span className="stt-empty-ic" aria-hidden="true"><I name={tab === 'done' ? 'check' : 'activity'} size={26} /></span>
            <b>{q ? `Nothing matches “${query.trim()}”` : loading ? 'Getting your shared tasks…'
              : !shares ? 'No shared lists yet' : tab === 'done' ? 'Nothing ticked off yet' : 'All caught up'}</b>
            <span>{q ? 'Try another word, or every list.' : !shares ? `Share a list with ${name} and its tasks show up here.`
              : tab === 'done' ? 'Tasks either of you finish land here.' : `Nothing open for you and ${name}. Add one when something comes up.`}</span>
            {!q && shares > 0 && tab !== 'done' && <button type="button" className="btn" onClick={onNew}><I name="plus" size={14} sw={2.4} />New task</button>}
          </div>
        ) : shown.map((s) => (
          <section key={s.id} className={`stt-group g-${s.id}`} aria-labelledby={`stt-g-${s.id}`}>
            <h2 id={`stt-g-${s.id}`}>{s.label}<span>{s.items.length}</span></h2>
            <ul className="stt-cards">
              {s.items.map((c) => <TaskTile key={`${c.ref.listId}/${c.ref.id}`} c={c} uid={uid} name={name} onToggle={onToggle} onOpen={openTask} />)}
            </ul>
          </section>
        ))}
      </div>

      {/* phones: New task as a round button, always in reach */}
      <button type="button" className="stt-fab" onClick={onNew} aria-label="New task"><I name="plus" size={24} sw={2.4} /></button>
    </div>
  );
}

// ---- a new shared task: the composer, with the card it puts in the chat
function NewTask({ page, go, back, toChat, me, name, taskLists, addTo, onAdd, reply }) {
  const toast = useToast();
  const [title, setTitle] = useState(page.title || '');
  const [notes, setNotes] = useState('');
  const [due, setDue] = useState('');
  const [listId, setListId] = useState(addTo?.id || taskLists[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const titleEl = useRef(null);
  const notesEl = useRef(null);
  const dateEl = useRef(null);
  useEffect(() => {
    const el = titleEl.current;
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }, []);
  const list = taskLists.find((l) => l.id === listId);
  const color = list ? colorFor(list.id) : 'var(--accent)';
  const quick = quickDates().filter((d, i, all) => all.findIndex((x) => x.key === d.key) === i); // "This weekend" is today on a Saturday
  const isQuick = quick.some((d) => d.key === due);
  async function add() {
    const t = title.trim();
    if (!t) { setErr('Give the task a name first.'); titleEl.current?.focus(); return; }
    if (!list) { setErr(`Share a list with ${name} first.`); return; }
    setBusy(true);
    setErr('');
    try {
      const r = await onAdd({ title: t.slice(0, 300), notes: notes.trim(), due: due || null, listId });
      toast({ title: 'Shared task added', description: `“${t}” is on ${list.title}, and its card is in the chat` });
      go({ view: 'task', listId: r.listId, id: r.id }, true); // the new task's own page, in this one's place
    } catch (er) {
      setErr(`Not added: ${friendlyError(er)}`);
      setBusy(false);
    }
  }
  const key = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } };
  return (
    <div className="stt stt-compose" onKeyDown={key} style={{ '--lc': color }}>
      <Crumbs crumbs={[{ label: 'Chat', onClick: toChat }, { label: 'Shared tasks', onClick: () => go({ view: 'tasks' }) }, { label: 'New task' }]} />
      <div className="stc-grid">
        <section className="stc-card" aria-label="New shared task">
          {reply && <p className="stc-reply"><I name="undo" size={13} />Replying to “{reply}”</p>}
          <div className="stc-head">
            <span className="stt-tick big ghost" aria-hidden="true"><I name="check" size={18} sw={3} /></span>
            <GrowText elRef={(el) => { titleEl.current = el; }} className="stc-title" value={title} placeholder="What needs doing?" aria-label="Task name" maxLength={300}
              onChange={(e) => { setTitle(e.target.value.replace(/\n/g, ' ')); setErr(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); notesEl.current?.focus(); } }} />
          </div>
          <GrowText elRef={(el) => { notesEl.current = el; }} className="stc-notes" value={notes} placeholder="Add details: where, what to bring, anything else…"
            aria-label="Details" maxLength={2000} onChange={(e) => setNotes(e.target.value)} />

          <div className="stc-field">
            <span className="stc-label"><I name="clock" size={14} />When</span>
            <div className="stc-chips">
              <button type="button" className={!due ? 'on' : ''} aria-pressed={!due} onClick={() => setDue('')}>No date</button>
              {quick.map((d) => (
                <button key={d.label} type="button" className={due === d.key ? 'on' : ''} aria-pressed={due === d.key} onClick={() => setDue(d.key)} title={dueLabel(d.key)}>{d.label}</button>
              ))}
              <span className={`stc-pick${due && !isQuick ? ' on' : ''}`}>
                <button type="button" aria-pressed={!!due && !isQuick} onClick={() => { try { dateEl.current?.showPicker(); } catch { dateEl.current?.focus(); } }}>
                  <I name="clock" size={13} />{due && !isQuick ? dueLabel(due) : 'Pick a day'}
                </button>
                <input ref={dateEl} type="date" value={due} min={todayKey()} onChange={(e) => setDue(e.target.value)} aria-label="Pick a day" tabIndex={-1} />
              </span>
            </div>
          </div>

          <div className="stc-field">
            <span className="stc-label"><I name="books" size={14} />List</span>
            {taskLists.length ? (
              <div className="stc-chips" role="radiogroup" aria-label="List">
                {taskLists.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={listId === l.id} className={`stc-list${listId === l.id ? ' on' : ''}`}
                    style={{ '--lc': colorFor(l.id) }} onClick={() => setListId(l.id)}><i aria-hidden="true" />{l.title}</button>
                ))}
              </div>
            ) : <span className="stc-muted">Share a list with {name} first</span>}
          </div>

          <div className="stc-field">
            <span className="stc-label"><I name="person" size={14} />For</span>
            <span className="stc-for"><b aria-hidden="true">{me.charAt(0).toUpperCase()}</b><b aria-hidden="true">{name.charAt(0).toUpperCase()}</b>{me} &amp; {name}</span>
          </div>
          {err && <p className="stc-err" role="alert">{err}</p>}
        </section>

        <aside className="stc-preview" aria-label="How it shows in the chat">
          <span className="stc-label">In the chat</span>
          <div className="stc-bubble">
            <span className="stt-tick" aria-hidden="true" style={{ '--lc': color }}><I name="check" size={14} sw={3} /></span>
            <span className="stc-bubble-b">
              <b>{title.trim() || 'Your task'}</b>
              {notes.trim() && <span className="stc-bubble-n">{notes.trim()}</span>}
              <span className="stc-bubble-s">{list?.title || 'A shared list'} · For {me} &amp; {name}</span>
              <span className="stc-bubble-w"><I name="clock" size={12} />{due ? dueLabel(due) : 'No date'}</span>
            </span>
          </div>
          <p>Either of you can tick it off: here, in the chat, or on {list?.title || 'its list'}.</p>
        </aside>
      </div>

      <div className="stc-actions">
        <span className="stc-hint">Ctrl + Enter adds it</span>
        <button type="button" className="btn" onClick={back}>Cancel</button>
        <button type="button" className="btn primary" onClick={add} disabled={busy || !list}><I name="plus" size={15} sw={2.4} />{busy ? 'Adding…' : 'Add shared task'}</button>
      </div>
    </div>
  );
}

// the task's name in its page's header: click (or Enter) to rename it, Enter or leaving saves, Esc puts it back
function TaskName({ text, canEdit, onSave }) {
  const [edit, setEdit] = useState(null);
  if (!canEdit) return <h1>{text}</h1>;
  if (edit === null) {
    return <h1><button type="button" className="stk-name" onClick={() => setEdit(text)} title="Rename the task">{text}<I name="pen" size={14} /></button></h1>;
  }
  const done = (save) => { const v = edit.trim(); setEdit(null); if (save && v && v !== text) onSave(v.slice(0, 300)); };
  return (
    <h1>
      <input className="stk-name-in" autoFocus value={edit} maxLength={300} aria-label="Task name" onChange={(e) => setEdit(e.target.value)}
        onBlur={() => done(true)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } }} />
    </h1>
  );
}

// ---- a task, opened from its card, the cards here or Activity: a header in its list's colour, then everything about it
function TaskPage({ page, go, back, toChat, byList, lists, user, uid, name, onOpenList }) {
  const toast = useToast();
  const list = (lists || []).find((l) => l.id === page.listId) || null;
  const e = byList[page.listId];
  const t = e?.map?.get(page.id) || null;
  const gone = e && !e.err && !t;
  useEffect(() => {
    if (!gone && !e?.err) return undefined;
    const tm = setTimeout(() => { toast(gone ? 'That task is no longer on its list' : "You can't open that list", 'info'); back(); }, 1500);
    return () => clearTimeout(tm);
  }, [gone, !!e?.err]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (ev) => { if (ev.key === 'Escape' && !inDropdown(ev.target) && !ev.defaultPrevented) back(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [back]);
  const crumbs = [{ label: 'Chat', onClick: toChat }, { label: 'Shared tasks', onClick: () => go({ view: 'tasks' }) }, { label: t?.text || 'Task' }];
  if (!list || !t) {
    return (
      <div className="stt">
        <Crumbs crumbs={crumbs} />
        <p className="stt-loading">Opening the task…</p>
      </div>
    );
  }
  const write = canWrite(list.role);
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
    archive: () => { back(); save({ archived: !t.archived }, t.archived ? 'Task restored' : 'Task archived'); },
    remove: () => { back(); run(deleteTask(list, t, user), 'Task deleted'); },
  };
  const color = colorFor(list.id);
  const late = isOverdue(t);
  const by = t.updatedBy === uid ? 'you' : firstOf(t.updatedByName || name);
  const status = t.done ? { cls: 'done', label: 'Done', sub: `Ticked off by ${by}${t.updatedAt ? ` · ${visitLabel(toDate(t.updatedAt)).toLowerCase()}` : ''}` }
    : late ? { cls: 'late', label: 'Not met', sub: `Was due ${dueOf(t).toLowerCase()}` }
      : { cls: 'open', label: 'Open', sub: dueOf(t) ? `Due ${dueOf(t).toLowerCase()}` : 'No date yet' };
  return (
    <div className="stt stt-task" style={{ '--lc': color }}>
      <Crumbs crumbs={crumbs} />
      <header className="stk-head">
        <Tick big done={!!t.done} label={t.text} disabled={!write} color={color} onClick={on.toggle} />
        <div className="stk-head-b">
          <span className={`stk-status ${status.cls}`}>{status.label}</span>
          <TaskName key={t.text} text={t.text} canEdit={write && !t.archived} onSave={on.text} />
          <p>{status.sub}</p>
        </div>
        {onOpenList && (
          <button type="button" className="btn stk-list" onClick={() => onOpenList(list.id)} title={`Open ${list.title}`}>
            <i aria-hidden="true" />{list.title}
          </button>
        )}
      </header>
      <div className="stk-body">
        <TaskDetails task={t} list={list} write={write} on={on} onClose={back} />
      </div>
    </div>
  );
}

export default function SharedTasks(props) {
  const { page } = props;
  if (page.view === 'new') return <NewTask {...props} />;
  if (page.view === 'task') return <TaskPage {...props} />;
  return <Home {...props} />;
}
