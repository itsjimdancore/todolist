'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addTaskLink, deleteTask, removeTaskLink, updateTask } from '@/lib/data';
import { byDue, dueLabel, isOverdue, monthLabel, rangeLabel, time12 } from '@/lib/dates';
import { friendlyError } from '@/lib/firebase';
import { canWrite } from '@/lib/permissions';
import { colorFor, toDate } from '@/lib/people';
import { stepsPatch } from '@/lib/steps';
import { ActivityRows, I, Pop, visitLabel } from './NotebooksLibrary';
import { GrowText } from './NotebookPage';
import TaskDetails from './TaskDetails';
import { inDropdown } from './Select';
import { useToast } from './Toast';

// The chat's Shared tasks, in place of the conversation (‹ Chat, or the phone's Back, returns to it), laid out like the
// Notebooks dashboard: To do / Done tables of every task on the lists the two of you share, and Recent activity.
// A task opens as a page of its own, and + Task / Add shared task open a new task page like a new notebook page.
//   page: { view: 'tasks', tab } · { view: 'new', title } · { view: 'task', listId, id }

const ms = (ts) => (ts ? toDate(ts).getTime() : 0);
const dueOf = (t) => (t.month ? monthLabel(t.month)
  : t.due ? `${dueLabel(t.due)}${t.start ? ` ${time12(t.start)}` : ''}` : '');
const dateText = (d) => {
  if (/^\d{4}-\d{2}$/.test(d)) return monthLabel(d).toLowerCase();
  const [day, time] = d.split(' ');
  return `${dueLabel(day).toLowerCase()}${time ? ` at ${time12(time)}` : ''}`;
};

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

function Top({ crumbs }) {
  return (
    <header className="npg-top stp-top">
      <nav className="npg-crumbs" aria-label="Where you are">
        {crumbs.map((c, i) => (
          <span key={c.label} className="stp-crumb">
            {i > 0 && <span className="npg-sep" aria-hidden="true">/</span>}
            {c.onClick ? (
              <button type="button" className="npg-crumb" onClick={c.onClick}>{i === 0 && <I name="back" size={14} />}{c.label}</button>
            ) : <span className="npg-crumb-p" aria-current="page"><span>{c.label}</span></span>}
          </span>
        ))}
      </nav>
    </header>
  );
}

// ---- the tables (To do, Done) and Activity
function Tick({ done, label, disabled, onClick }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${label}`} tabIndex={-1}
      className={`nbl-cb stp-tick${done ? ' on' : ''}`} disabled={disabled} onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={disabled ? "You can't change tasks on this list" : undefined}>
      {done && <I name="check" size={12} sw={3} />}
    </button>
  );
}

function Home({ page, go, toChat, me, name, uid, tasks, loading, shares, onToggle, activity, onNew }) {
  const tab = page.tab || 'todo';
  const setTab = (t) => go({ view: 'tasks', tab: t }, true);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [listId, setListId] = useState('all');
  const [filterAt, setFilterAt] = useState(null);
  const [sort, setSort] = useState(null); // null: the tab's own order
  const [focus, setFocus] = useState(0);
  const rowEls = useRef([]);
  useEffect(() => { setSort(null); setFocus(0); }, [tab]);

  const open = tasks.filter((c) => !c.task.done);
  const done = tasks.filter((c) => c.task.done);
  const lists = useMemo(() => {
    const m = new Map();
    for (const c of tasks) if (c.list) m.set(c.list.id, c.list);
    return [...m.values()];
  }, [tasks]);
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => {
    const list = (tab === 'done' ? done : open)
      .filter((c) => (listId === 'all' || c.list?.id === listId) && (!q || c.task.text.toLowerCase().includes(q)));
    const byName = (c) => (c.task.updatedBy === uid ? 'You' : (c.task.updatedByName || name).split(' ')[0]);
    const cmp = {
      name: (a, b) => a.task.text.localeCompare(b.task.text),
      list: (a, b) => (a.list?.title || '').localeCompare(b.list?.title || ''),
      due: (a, b) => byDue(a.task, b.task),
      by: (a, b) => byName(a).localeCompare(byName(b)),
      changed: (a, b) => ms(a.task.updatedAt) - ms(b.task.updatedAt),
    };
    const s = sort || (tab === 'done' ? { key: 'changed', dir: -1 } : { key: 'due', dir: 1 });
    return [...list].sort((a, b) => cmp[s.key](a, b) * s.dir);
  }, [tab, open, done, listId, q, sort, uid, name]); // eslint-disable-line react-hooks/exhaustive-deps
  const curSort = sort || (tab === 'done' ? { key: 'changed', dir: -1 } : { key: 'due', dir: 1 });
  const sortBy = (key) => setSort((s) => {
    const cur = s || curSort;
    return cur.key === key ? { key, dir: -cur.dir } : { key, dir: key === 'changed' ? -1 : 1 };
  });

  const openTask = (c) => go({ view: 'task', listId: c.ref.listId, id: c.ref.id });
  const focusRow = (i) => { setFocus(i); requestAnimationFrame(() => rowEls.current[i]?.focus()); };
  const onKey = (e) => {
    if (e.target.closest('input') || !rows.length) return;
    const c = rows[focus];
    if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(Math.min(rows.length - 1, focus + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusRow(Math.max(0, focus - 1)); }
    else if (e.key === 'Enter' && c) { e.preventDefault(); openTask(c); }
    else if (e.key === ' ' && c) { e.preventDefault(); onToggle(c); }
  };

  const COLS = [
    { id: 'name', label: 'Task', icon: 'check', cls: 'nbl-c-name' },
    { id: 'list', label: 'List', icon: 'books', cls: 'nbl-c-src' },
    { id: 'by', label: tab === 'done' ? 'Done by' : 'Changed by', icon: 'person', cls: 'nbl-c-by' },
    { id: 'changed', label: tab === 'done' ? 'Done' : 'Last changed', icon: 'clock', cls: 'nbl-c-edited' },
    { id: 'due', label: 'Due', icon: 'clock', cls: 'nbl-c-visited' },
  ];
  const listName = listId === 'all' ? '' : lists.find((l) => l.id === listId)?.title;

  // activity on the shared lists: theirs (sent to me) and mine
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
    <div className="board-wrap nbl stp-home">
      <Top crumbs={[{ label: 'Chat', onClick: toChat }, { label: 'Shared tasks' }]} />
      <header className="nbl-head">
        <div>
          <h1>Shared tasks</h1>
          <p className="stp-meta">{me} &amp; {name}{shares > 0 && ` · ${shares} shared list${shares > 1 ? 's' : ''}`}</p>
        </div>
        <button type="button" className="btn primary nbl-new" onClick={onNew}><I name="plus" size={15} sw={2.4} />New task</button>
      </header>

      <div className="nbl-bar">
        <div className="nbl-tabs" role="tablist" aria-label="Shared tasks">
          {[['todo', 'To do', 'clock', open.length], ['done', 'Done', 'check', done.length], ['activity', 'Activity', 'activity', null]].map(([id, label, icon, n]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={`nbl-tab${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>
              <I name={icon} />{label}{n !== null && <span className="stp-n">{n}</span>}
            </button>
          ))}
        </div>
        {tab !== 'activity' && (
          <div className="nbl-tools">
            {listName && (
              <button type="button" className="stp-chip" onClick={() => setListId('all')} aria-label={`Show every list, not just ${listName}`}>
                {listName}<I name="close" size={12} sw={2.2} />
              </button>
            )}
            {searchOpen && (
              <input className="nbl-q" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks"
                aria-label="Search tasks" onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); setSearchOpen(false); } }}
                onBlur={() => { if (!query.trim()) setSearchOpen(false); }} />
            )}
            <button type="button" className={`nbl-ib${listName ? ' lit' : ''}`} aria-label="Filter by list" title="Filter by list"
              onClick={(e) => setFilterAt(filterAt ? null : { rect: e.currentTarget.getBoundingClientRect() })}><I name="filter" /></button>
            {!searchOpen && <button type="button" className="nbl-ib" aria-label="Search" title="Search" onClick={() => setSearchOpen(true)}><I name="search" /></button>}
          </div>
        )}
      </div>

      <div className="page-body nbl-body">
        {tab === 'activity' ? (
          <ActivityRows items={items} empty={`When either of you adds, ticks off or changes a shared task, it shows here.`} />
        ) : !rows.length ? (
          <p className="nbl-empty">
            {q ? `No task matches “${query.trim()}”.`
              : loading ? 'Getting your shared tasks…'
                : !shares ? `Share a list with ${name} and its tasks show up here.`
                  : tab === 'done' ? 'Nothing ticked off yet.' : 'Nothing to do. All caught up.'}
          </p>
        ) : (
          <table className="nbl-t stp-t" role="grid" aria-label={tab === 'done' ? 'Done' : 'To do'} onKeyDown={onKey}>
            <thead>
              <tr>
                <th className="nbl-cb-c" scope="col"><span className="sr-only">Done</span></th>
                {COLS.map((col) => (
                  <th key={col.id} scope="col" className={col.cls}
                    aria-sort={curSort.key === col.id ? (curSort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                    <button type="button" className="nbl-th" onClick={() => sortBy(col.id)}>
                      <I name={col.icon} /><span>{col.label}</span>
                      {curSort.key === col.id && <I name={curSort.dir > 0 ? 'up' : 'down'} size={13} sw={2} />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => {
                const t = c.task;
                const late = !t.done && isOverdue(t);
                const by = t.updatedBy === uid ? 'You' : (t.updatedByName || name).split(' ')[0];
                const when = t.updatedAt ? toDate(t.updatedAt) : null;
                return (
                  <tr key={`${c.ref.listId}/${c.ref.id}`} ref={(el) => { rowEls.current[i] = el; }} tabIndex={i === focus ? 0 : -1}
                    className={`nbl-row${t.done ? ' stp-done' : ''}`} onClick={() => openTask(c)} onFocus={(e) => { if (e.target === e.currentTarget) setFocus(i); }}>
                    <td className="nbl-cb-c"><Tick done={!!t.done} label={t.text} disabled={!c.canTick} onClick={() => onToggle(c)} /></td>
                    <td className="nbl-c-name">
                      <div className="nbl-name">
                        <button type="button" className="nbl-open" tabIndex={-1} title={t.text} onClick={(e) => { e.stopPropagation(); openTask(c); }}>{t.text}</button>
                        {t.notes && <span className="stp-has-notes" title="Has details"><I name="doc" size={13} /></span>}
                      </div>
                    </td>
                    <td className="nbl-c-src">
                      <button type="button" tabIndex={-1} className="nbl-src" title={`Only ${c.list?.title}`}
                        onClick={(e) => { e.stopPropagation(); setListId(c.list?.id || 'all'); }}>
                        <span className="stp-dot" style={{ background: colorFor(c.ref.listId) }} aria-hidden="true" />
                        <span className="nbl-ell">{c.list?.title || 'Shared list'}</span>
                      </button>
                    </td>
                    <td className="nbl-c-by">
                      <span className="nbl-who"><span className="nbl-av" aria-hidden="true">{by.charAt(0).toUpperCase()}</span><span className="nbl-ell">{by}</span></span>
                    </td>
                    <td className="nbl-c-edited">{when ? visitLabel(when) : '—'}</td>
                    <td className={`nbl-c-visited${late ? ' stp-late' : ''}`}>{late ? `Overdue · ${dueOf(t)}` : dueOf(t) || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {filterAt && (
        <Pop at={filterAt} label="Filter by list" className="nbl-moveto" onClose={() => setFilterAt(null)}>
          <div className="nbl-pop-h">Show tasks on</div>
          {[{ id: 'all', title: 'Every shared list' }, ...lists].map((l) => (
            <button key={l.id} type="button" className={`nbl-pop-i${listId === l.id ? ' stp-on' : ''}`} onClick={() => { setListId(l.id); setFilterAt(null); }}>
              {l.id === 'all' ? <I name="books" size={14} /> : <span className="stp-dot" style={{ background: colorFor(l.id) }} aria-hidden="true" />}
              {l.title}{listId === l.id && <I name="check" size={14} sw={2.4} />}
            </button>
          ))}
        </Pop>
      )}
    </div>
  );
}

// ---- a new shared task, written like a new notebook page: its name, the list, a day, and details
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
  useEffect(() => {
    const el = titleEl.current;
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }, []);
  const list = taskLists.find((l) => l.id === listId);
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
    <div className="npg stp-page" onKeyDown={key}>
      <Top crumbs={[{ label: 'Chat', onClick: toChat }, { label: 'Shared tasks', onClick: () => go({ view: 'tasks' }) }, { label: title.trim() || 'New task' }]} />
      <div className="npg-scroll">
        <div className="npg-col stp-col">
          <div className="npg-tile stp-icon" aria-hidden="true"><I name="check" size={34} sw={2.4} /></div>
          <GrowText elRef={(el) => { titleEl.current = el; }} className="npg-title" value={title} placeholder="Untitled task" aria-label="Task name" maxLength={300}
            onChange={(e) => { setTitle(e.target.value.replace(/\n/g, ' ')); setErr(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); notesEl.current?.focus(); } }} />
          <dl className="stp-props">
            <div><dt><I name="books" />List</dt><dd>
              {taskLists.length ? (
                <select value={listId} onChange={(e) => setListId(e.target.value)} aria-label="List">
                  {taskLists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </select>
              ) : <span className="stp-muted">Share a list with {name} first</span>}
            </dd></div>
            <div><dt><I name="clock" />Due</dt><dd>
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
              {due && <button type="button" className="stp-clear" onClick={() => setDue('')}>Clear</button>}
            </dd></div>
            <div><dt><I name="person" />For</dt><dd>{me} &amp; {name}</dd></div>
            {reply && <div><dt><I name="undo" />Reply to</dt><dd className="stp-reply">{reply}</dd></div>}
          </dl>
          <GrowText elRef={(el) => { notesEl.current = el; }} className="stp-notes" value={notes} placeholder="Add details, steps or anything else…" aria-label="Details"
            maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
          {err && <p className="npg-err" role="alert">{err}</p>}
          <div className="stp-actions">
            <button type="button" className="btn primary" onClick={add} disabled={busy || !list}>{busy ? 'Adding…' : 'Add shared task'}</button>
            <button type="button" className="btn" onClick={back}>Cancel</button>
            <span className="stp-hint">Ctrl + Enter adds it</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- a task, opened from its card, the tables or Activity: everything about it, as a page, kept live
function TaskPage({ page, go, back, toChat, byList, lists, user, onOpenList }) {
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
      <div className="npg stp-page">
        <Top crumbs={crumbs} />
        <p className="nbl-empty">Opening the task…</p>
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
  return (
    <div className="npg stp-page">
      <Top crumbs={crumbs} />
      <div className="npg-scroll">
        <div className="stp-detail">
          <TaskDetails task={t} list={list} write={write} on={on} onClose={back}
            footer={onOpenList ? <button type="button" className="btn block" onClick={() => onOpenList(list.id)}>Open “{list.title}”</button> : null} />
        </div>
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
