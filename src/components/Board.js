'use client';
import { useEffect, useRef, useState } from 'react';
import { linkLabel } from '@/lib/links';
import { canWrite, roleLabel } from '@/lib/permissions';
import { Avatar, colorFor, shownName, timeAgo } from '@/lib/people';
import ListMenu from './ListMenu';
import Loading from './Loading';
import { RoundTree } from './TaskDetails';
import { redoneListOf, unmarkRedone, updateTask } from '@/lib/data';
import { dueLabel, isOverdue, isRanged, rangeLabel } from '@/lib/dates';
import AddTask from './AddTask';
import { changeRound, currentWhen, nextDue, roundsOf } from '@/lib/rounds';
import DuePicker from './DuePicker';
import { friendlyError } from '@/lib/firebase';
import { useToast } from './Toast';
import SheetGrab from './SheetGrab';

const TABS = {
  active: { label: 'All lists', empty: '' },
  favorites: { label: 'Favourites', empty: 'Star a list from its ⋮ menu to see it here.' },
  archived: { label: 'Archived', empty: 'Nothing archived.' },
  redone: { label: 'Re-done', empty: '' },
};

// Move one id to a new position in a list of ids
function move(ids, id, to) {
  const next = ids.filter((x) => x !== id);
  next.splice(to, 0, id);
  return next;
}

// Search: list names, and the text, notes and links of the tasks inside them
const has = (text, q) => !!text && text.toLowerCase().includes(q);
const linkHit = (t, q) => (t.links || []).find((l) => has(l.title, q) || has(l.url, q));
function searchLists(lists, tasksByList, q) {
  const out = [];
  for (const l of lists) {
    const tasks = (tasksByList[l.id] || [])
      .filter((t) => !t.archived && (has(t.text, q) || has(t.notes, q) || linkHit(t, q)))
      .sort((a, b) => a.done - b.done || has(b.text, q) - has(a.text, q)); // open first, then title matches before notes and link matches
    if (has(l.title, q) || tasks.length) out.push({ list: l, titleHit: has(l.title, q), tasks });
  }
  // name matches first, then the most matching tasks
  return out.sort((a, b) => b.titleHit - a.titleHit || b.tasks.length - a.tasks.length);
}

// The matching part of a text, highlighted
export function Hl({ text = '', q }) {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

// Every list I can open, as cards in a 3-column grid. Lists with a due date come first, soonest first; on "All lists"
// the others can be dragged into my own order.
// top: shown above the cards on All lists (the Unplaced tasks)
export default function Board({ lists, tasksByList, favorites, actions, onOpen, onNew, onReorder, top = null, user = null }) {
  const [tab, setTab] = useState('active');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(null); // the list the quick "add a task" sheet is open for (phones)
  const q = query.trim().toLowerCase();
  const results = q ? searchLists(lists, tasksByList, q) : null;
  const [drag, setDrag] = useState(null); // { id, ids } while dragging; { id: null, ids } after a drop, until the saved order shows up
  const cards = useRef(new Map()); // list id → its card element, to find which card the pointer is over
  const keyMoved = useRef(null); // card moved with the arrow keys, to keep focus on its handle
  const pick = {
    active: (l) => !l.archived,
    favorites: (l) => !l.archived && favorites.has(l.id),
    archived: (l) => l.archived,
    redone: () => false, // its own view (RedoneTab)
  };
  // Re-done: my Re-done list, and tasks in my other lists that feedback said were re-done
  const redoneList = user ? redoneListOf(lists, user.uid) : null;
  const marked = lists.filter((l) => !l.archived && l.id !== redoneList?.id)
    .flatMap((l) => (tasksByList[l.id] || []).filter((t) => t.redone && !t.archived).map((t) => ({ t, l })));
  // the tab counts what's still to do again
  const redoneCount = (redoneList ? (tasksByList[redoneList.id] || []).filter((t) => !t.archived && !t.done).length : 0) + marked.filter((e) => !e.t.done).length;
  const count = (k) => (k === 'redone' ? redoneCount : lists.filter(pick[k]).length);
  // lists with a task still to do that has a due date come first, the soonest date on top; then the rest in my order;
  // a finished list (it has tasks and every one is done) goes to the bottom (also in my order among themselves)
  const finished = (l) => {
    const open = (tasksByList[l.id] || []).filter((t) => !t.archived);
    return open.length > 0 && open.every((t) => t.done);
  };
  const inTab = lists.filter(pick[tab]);
  const dueOf = new Map(inTab.map((l) => [l.id, nextDue(tasksByList[l.id])]));
  const groupOf = new Map(inTab.map((l) => [l.id, dueOf.get(l.id) ? 'due' : finished(l) ? 'finished' : 'open']));
  const inGroup = (g) => inTab.filter((l) => groupOf.get(l.id) === g);
  const shown = [
    ...inGroup('due').sort((a, b) => dueOf.get(a.id).localeCompare(dueOf.get(b.id))), // the same day: my order
    ...inGroup('open'),
    ...inGroup('finished'),
  ];
  const shownIds = shown.map((l) => l.id);
  const shownKey = shownIds.join();
  // a list with a due date is placed by that date; the others can be dragged, each among its own group
  const canMove = (id) => !q && tab === 'active' && groupOf.get(id) !== 'due' && inGroup(groupOf.get(id)).length > 1;
  const canDrag = shownIds.some(canMove);

  // Save a new order for the group this card is in. The other lists keep their places in my saved order, so a list
  // that is only on top for its due date goes back to its own place once that task is done.
  function saveOrder(id, ids) {
    const g = groupOf.get(id);
    const moved = inGroup(g).map((l) => l.id).sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
    onReorder(inTab.map((l) => (groupOf.get(l.id) === g ? moved.shift() : l.id)));
  }

  // While dragging (and just after a drop) show the dragged order
  const byId = new Map(shown.map((l) => [l.id, l]));
  const visible = drag && tab === 'active' ? drag.ids.filter((id) => byId.has(id)).map((id) => byId.get(id)) : shown;

  // The saved order arrived (or the lists changed): stop showing the local copy
  useEffect(() => {
    setDrag((d) => (d && !d.id ? null : d));
    const id = keyMoved.current;
    keyMoved.current = null;
    if (id) cards.current.get(id)?.querySelector('.grip')?.focus();
  }, [shownKey]);

  function startDrag(e, id) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, ids: shownIds });
  }

  function dragOver(e) {
    if (!drag?.id) return;
    // scroll the page when dragging near the top or bottom edge (long lists, phones)
    // (the main view scrolls on its own on desktop; on phones the page itself scrolls)
    const main = document.querySelector('.main');
    const scroller = main && getComputedStyle(main).overflowY === 'auto' ? main : window;
    if (e.clientY < 70) scroller.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 70) scroller.scrollBy(0, 14);
    for (const [id, el] of cards.current) {
      if (id === drag.id || groupOf.get(id) !== groupOf.get(drag.id)) continue;
      const r = el.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        setDrag((d) => ({ ...d, ids: move(d.ids, d.id, d.ids.indexOf(id)) }));
        break;
      }
    }
  }

  function endDrag() {
    if (!drag?.id) return;
    if (drag.ids.join() === shownKey) return setDrag(null);
    saveOrder(drag.id, drag.ids);
    setDrag({ id: null, ids: drag.ids });
  }

  // Arrow keys on a handle move that card one place
  function keyMove(e, id) {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = shownIds.indexOf(id) + step;
    if (groupOf.get(shownIds[to]) !== groupOf.get(id)) return; // the end of its group
    keyMoved.current = id;
    saveOrder(id, move(shownIds, id, to));
  }

  const grip = (id) => ({
    onPointerDown: (e) => startDrag(e, id),
    onPointerMove: dragOver,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onKeyDown: (e) => keyMove(e, id),
  });

  return (
    <div className="board-wrap">
      <header className="bar">
        <div className="bar-left">
          <h1>My List</h1>
          <div className="meta">
            Every list you own or that&apos;s shared with you, soonest due date first{canDrag && ' · drag ⠿ to arrange the rest'}
          </div>
        </div>
        <div className="bar-right">
          <button className="btn primary" type="button" onClick={onNew}>+ New list</button>
        </div>
      </header>

      <div className="board-tools">
        <BoardSearch query={query} setQuery={setQuery} q={q} results={results} onOpen={onOpen} />
        {!q && (
          <div className="tabs board-tabs" role="tablist">
            {Object.entries(TABS).map(([k, t]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'tab on' : 'tab'} onClick={() => setTab(k)}>
                {t.label} <span className="count">{count(k)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="page-body">
      {q ? (
        <>
          <div className="board-results" aria-live="polite">
            {results.length
              ? <>{results.length} list{results.length > 1 ? 's' : ''} · {results.reduce((n, r) => n + r.tasks.length, 0)} matching task{results.reduce((n, r) => n + r.tasks.length, 0) === 1 ? '' : 's'} for <b>“{query.trim()}”</b></>
              : <>Nothing matches <b>“{query.trim()}”</b></>}
            <button type="button" className="link" onClick={() => setQuery('')}>Clear search</button>
          </div>
          {results.length > 0 && (
            <div className="board">
              {results.map((r) => (
                <BoardCard key={r.list.id} list={r.list} tasks={tasksByList[r.list.id]} favorite={favorites.has(r.list.id)} actions={actions}
                  onOpen={onOpen} onAdd={user ? setAdding : null} match={r} q={q} cardRef={() => {}} />
              ))}
            </div>
          )}
        </>
      ) : tab === 'redone' ? (
        <RedoneTab list={redoneList} marked={marked} tasks={redoneList ? tasksByList[redoneList.id] : null} favorite={!!redoneList && favorites.has(redoneList.id)}
          actions={actions} onOpen={onOpen} user={user} />
      ) : shown.length === 0 && tab !== 'active' ? (
        <div className="muted board-empty">{TABS[tab].empty}</div>
      ) : (
        <>
        {tab === 'active' && top}
        <div className={drag?.id ? 'board is-dragging' : 'board'}>
          {visible.map((l) => (
            <BoardCard key={l.id} list={l} tasks={tasksByList[l.id]} favorite={favorites.has(l.id)} actions={actions} onOpen={onOpen} onAdd={user ? setAdding : null}
              dragging={drag?.id === l.id} grip={canMove(l.id) ? grip(l.id) : null}
              cardRef={(el) => (el ? cards.current.set(l.id, el) : cards.current.delete(l.id))} />
          ))}
          {/* New list comes after my lists */}
          {tab === 'active' && (
            <button className={shown.length ? 'bcard add more' : 'bcard add'} type="button" onClick={onNew}>
              <span className="plus-big" aria-hidden="true">+</span>
              {shown.length ? 'New list' : 'Create your first list'}
            </button>
          )}
        </div>
        </>
      )}
      </div>
      {adding && <QuickAdd list={adding} user={user} onClose={() => setAdding(null)} />}
    </div>
  );
}

// My List's Re-done tab: everything feedback said was re-done. The tasks in my "Re-done" list (moved there from
// Unplaced) and the ones still in their own lists, in two groups: To do again (unticked, waiting for their next
// round) and Done (ticked again). Saying "re-done" again unticks it, so it comes back up with another round.
function RedoneTab({ list, tasks, favorite, marked, actions, onOpen, user }) {
  const toast = useToast();
  const fail = (e) => toast(`Not saved: ${friendlyError(e)}`, 'err');
  const takeOff = ({ t, l }) => unmarkRedone(l, t, user)
    .then(() => toast({ title: 'Off the Re-done tab', description: `“${t.text}” stays in “${l.title}”` }))
    .catch(fail);
  const toggle = ({ t, l }) => updateTask(l, t, user, { done: !t.done }).catch(fail);
  // the newest round's date, set right here: a ticked task then moves to To do again (lib/data.js reopenOnNewDate)
  const setNext = ({ t, l }, i, due) => updateTask(l, t, user, { rounds: changeRound(t, i, { due }) }, 'task-due')
    .then(() => due && toast({ title: `Round ${i + 2} set`, description: `“${t.text}”: ${rangeLabel(due)}${t.done ? ', back in To do again' : ''}` }))
    .catch(fail);
  const all = [
    ...(list ? (tasks || []).filter((t) => !t.archived).map((t) => ({ t, l: list, inRedone: true })) : []),
    ...marked,
  ];
  if (!all.length && !list) {
    return (
      <div className="muted board-empty">
        Nothing re-done yet. Say “re-done” in a task&apos;s feedback and it shows up here, unticked, with a new round
        for its next date: an Unplaced task moves into your Re-done list, a task in a list stays there.
      </div>
    );
  }
  const todo = all.filter((e) => !e.t.done);
  const done = all.filter((e) => e.t.done);

  const row = (e) => {
    const { t, l } = e;
    const n = roundsOf(t).length + 1;
    const next = currentWhen(t);
    const rs = roundsOf(t);
    const waiting = rs.length > 0 && !rs[rs.length - 1].due; // re-done, its new round has no date yet
    return (
      <li key={`${l.id}/${t.id}`} className={['redone-r', t.done && 'done', isRanged(next) && 'ranged'].filter(Boolean).join(' ')}>
        <input type="checkbox" checked={t.done} disabled={!canWrite(l.role)} onChange={() => toggle(e)}
          aria-label={`Mark “${t.text}” ${t.done ? 'not done' : 'done'}`} />
        <div className="redone-b">
          <span className="redone-t">{t.text}</span>
          <span className="redone-m muted">
            {n > 1 && <span className="redone-round">Round {n}</span>}
            {/* the newest round: its date, or none yet (the tree below has the earlier ones) */}
            {waiting ? ' no date yet' : next.due ? ` ${rangeLabel(next.due, next.until)}` : ''}
            {' · '}
            <button type="button" className="link" onClick={() => onOpen(l.id)}>{e.inRedone ? `in your “${l.title}” list` : `in “${l.title}”`}</button>
          </span>
          {n > 1 && <RoundTree task={t} compact />}
          {waiting && canWrite(l.role) && (
            <div className="redone-next">
              <DuePicker value={null} onChange={(due) => due && setNext(e, rs.length - 1, due)} label={`Set round ${n} date`} />
              {t.done && <span className="muted">Stays in Done until it has a date</span>}
            </div>
          )}
        </div>
        {!e.inRedone && canWrite(l.role) && (
          <button type="button" className="btn small" onClick={() => takeOff(e)} title="Take it off this tab (it stays in its list)">
            Take off
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="redone">
      {list && (
        <div className="redone-sec-h">
          <span className="muted">Moved from Unplaced into your “{list.title}” list</span>
          <button type="button" className="btn small" onClick={() => onOpen(list.id)}>Open list</button>
          <ListMenu list={list} favorite={favorite} actions={actions} />
        </div>
      )}
      <section className="redone-sec" aria-labelledby="redone-todo-h">
        <h2 id="redone-todo-h" className="letters-h">To do again <span className="count">{todo.length}</span></h2>
        {tasks === undefined && list ? <Loading variant="inline" /> : todo.length ? <ul className="redone-rows">{todo.map(row)}</ul> : (
          <p className="muted redone-empty">Nothing to do again. Say “re-done” in a task&apos;s feedback, then give its new round a date, to bring it here.</p>
        )}
      </section>
      {done.length > 0 && (
        <section className="redone-sec" aria-labelledby="redone-done-h">
          <h2 id="redone-done-h" className="letters-h">Done <span className="count">{done.length}</span></h2>
          <ul className="redone-rows">{done.map(row)}</ul>
        </section>
      )}
    </div>
  );
}

function BoardCard({ list, tasks = null, favorite, actions, onOpen, onAdd = null, dragging, grip, cardRef, match, q }) {
  const open = (tasks || []).filter((t) => !t.archived);
  const done = open.filter((t) => t.done).length;
  const pct = open.length ? Math.round((done / open.length) * 100) : 0;
  const left = open.length - done;
  const finished = open.length > 0 && left === 0;
  // tasks grouped into this list from another one: each can be ungrouped (sent back) right here
  const grouped = list.archived || !canWrite(list.role) ? [] : open.filter((t) => t.fromListId);
  const people = [{ email: list.ownerEmail, displayName: list.ownerName }, ...(list.memberEmails || []).map((email) => ({ email }))];
  // the soonest date among the tasks still to do (in red once it has passed; a task over several days, once its last day has)
  const next = nextDue(open);
  const late = open.some((t) => currentWhen(t).due === next && isOverdue(t));
  const nextPill = next && (
    <span className={late ? 'bcard-next late' : 'bcard-next'} title="Next due date">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
      {dueLabel(next)}
    </span>
  );
  const canAdd = !!onAdd && canWrite(list.role) && !list.archived;
  const canShare = list.role === 'owner' && !list.archived && !!actions.share;

  // A click anywhere on the card opens the list. The drag handle and ⋮ menu keep their own clicks,
  // and so does selecting text on the card.
  function openFromCard(e) {
    if (e.target.closest('button, a, input, .menu')) return;
    if (window.getSelection()?.toString()) return;
    onOpen(list.id);
  }

  return (
    <article ref={cardRef} onClick={openFromCard} style={{ '--lc': colorFor(list.id), '--p': pct }}
      className={['bcard', list.archived && 'archived', dragging && 'dragging', finished && 'is-done'].filter(Boolean).join(' ')}>
      {/* phones: a ring in the list's colour that fills as tasks are ticked off, with how many are left */}
      <span className="bcard-ring" aria-label={tasks === null ? 'Loading' : finished ? 'All done' : `${left} of ${open.length} left`}>
        <b aria-hidden="true">{tasks === null ? '' : finished ? '✓' : left}</b>
      </span>
      <div className="bcard-h">
        {grip && (
          <button className="grip" type="button" title="Drag to reorder" aria-label={`Move “${list.title}” (arrow keys)`} {...grip}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="9" cy="5" r="1.8" /><circle cx="15" cy="5" r="1.8" />
              <circle cx="9" cy="12" r="1.8" /><circle cx="15" cy="12" r="1.8" />
              <circle cx="9" cy="19" r="1.8" /><circle cx="15" cy="19" r="1.8" />
            </svg>
          </button>
        )}
        <button className="bcard-title" type="button" onClick={() => onOpen(list.id)}>
          {favorite && <span className="star" aria-label="Favourite">★</span>}
          <Hl text={list.title} q={q} />
        </button>
        <ListMenu list={list} favorite={favorite} actions={actions} />
      </div>

      <div className="bcard-meta">
        {list.role === 'owner' ? 'Owned by you' : `By ${shownName(list.ownerName, list.ownerEmail) || list.ownerEmail}`}
        {list.role !== 'owner' && <span className={`pill ${list.role}`}>{roleLabel(list.role)}</span>}
        {list.archived && <span className="pill read">Archived</span>}
        {nextPill}
      </div>

      <div className="progress" aria-label={`${done} of ${open.length} done`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="small muted">{tasks === null ? <Loading variant="inline" /> : `${done}/${open.length} done`}</div>

      {match?.tasks.length ? (
        // searching: the tasks that match, instead of the first few open ones
        <ul className="bcard-tasks hits">
          {match.tasks.slice(0, 4).map((t) => (
            <li key={t.id} className={t.done ? 'done' : ''}>
              <Hl text={t.text} q={q} />
              {!has(t.text, q) && has(t.notes, q) && <span className="hit-note">in notes: <Hl text={t.notes} q={q} /></span>}
              {!has(t.text, q) && !has(t.notes, q) && linkHit(t, q) && (
                <span className="hit-note">in links: <Hl text={linkLabel(linkHit(t, q))} q={q} /></span>
              )}
            </li>
          ))}
          {match.tasks.length > 4 && <li className="muted">+{match.tasks.length - 4} more matching</li>}
        </ul>
      ) : (
        <ul className="bcard-tasks">
          {open.filter((t) => !t.done).slice(0, 3).map((t) => <li key={t.id}>{t.text}</li>)}
          {tasks && open.length === done && <li className="muted">{open.length ? 'All done 🎉' : 'No tasks yet'}</li>}
        </ul>
      )}

      {grouped.length > 0 && !match && (
        <div className="bcard-grouped">
          <span className="bcard-grouped-h">⧉ Grouped here</span>
          <ul>
            {grouped.map((t) => (
              <li key={t.id}>
                <span className="bcard-grouped-t" title={t.fromListTitle ? `From “${t.fromListTitle}”` : undefined}>
                  {t.text}{t.fromListTitle && <span className="muted"> · from {t.fromListTitle}</span>}
                </span>
                <button type="button" className="btn small" onClick={() => actions.ungroup(list, t)}
                  aria-label={`Ungroup “${t.text}”${t.fromListTitle ? `, back to “${t.fromListTitle}”` : ''}`}>⇱ Ungroup</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="bcard-f">
        <div className="avatars">{people.slice(0, 5).map((p) => <Avatar key={p.email} person={p} size={26} />)}</div>
        <span className="small muted">{timeAgo(list.updatedAt)}</span>
      </div>

      {/* phones: who's on it, its next date, and + (add a task) and Share, on one line */}
      <div className="bcard-sub">
        <span className="bcard-ppl" aria-label={`${people.length} ${people.length === 1 ? 'person' : 'people'}`}>
          {people.slice(0, 3).map((p) => <Avatar key={p.email} person={p} size={24} />)}
          {people.length > 3 && <span className="av bcard-ppl-more">+{people.length - 3}</span>}
        </span>
        {nextPill}
        {list.role !== 'owner' && <span className={`pill ${list.role}`}>{roleLabel(list.role)}</span>}
        {list.archived && <span className="pill read">Archived</span>}
        <span className="bcard-acts">
          {canAdd && (
            <button type="button" className="bcard-act" onClick={() => onAdd(list)} aria-label={`Add a task to “${list.title}”`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </button>
          )}
          {canShare && (
            <button type="button" className="bcard-act" onClick={() => actions.share(list)} aria-label={`Share “${list.title}”`}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6" /></svg>
            </button>
          )}
        </span>
      </div>
    </article>
  );
}

// Phones: + on a My List row opens this sheet, to add a task to that list without opening it. Each task added
// is confirmed and the box clears, ready for the next one.
function QuickAdd({ list, user, onClose }) {
  const toast = useToast();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="scrim qa-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal qa-sheet" role="dialog" aria-modal="true" aria-label={`Add a task to ${list.title}`} style={{ '--lc': colorFor(list.id) }}>
        <SheetGrab onClose={onClose} media="(max-width: 640px)" label="sheet" />
        <div className="qa-h">
          <i aria-hidden="true" />
          <b>Add to {list.title}</b>
          <button className="ic" type="button" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <AddTask list={list} user={user} autoFocus onAdded={(t) => toast({ title: 'Task added', description: `“${t}” in ${list.title}` })} />
      </div>
    </div>
  );
}

// The search box, with suggestions under it: matching lists, then matching tasks. Enter or a click opens the list.
function BoardSearch({ query, setQuery, q, results, onOpen }) {
  const input = useRef(null);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const listHits = (results || []).filter((r) => r.titleHit).slice(0, 4).map((r) => ({ key: `l:${r.list.id}`, list: r.list, count: r.tasks.length }));
  const taskHits = (results || []).flatMap((r) => r.tasks.map((t) => ({ key: `t:${r.list.id}/${t.id}`, list: r.list, task: t }))).slice(0, 6);
  const items = [...listHits, ...taskHits];
  const open = focused && !!q;

  useEffect(() => setActive(0), [q]);
  // "/" jumps to the search box
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"], [role="listbox"]')) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const go = (item) => { setFocused(false); input.current?.blur(); onOpen(item.list.id); };
  function onKeyDown(e) {
    if (e.key === 'Escape') {
      if (query) { e.stopPropagation(); setQuery(''); } else input.current?.blur();
    } else if (open && items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
    } else if (open && e.key === 'Enter' && items[active]) {
      e.preventDefault();
      go(items[active]);
    }
  }

  const row = (item, i) => (
    <li key={item.key} id={`bs-${i}`} role="option" aria-selected={i === active} className={i === active ? 'bs-i on' : 'bs-i'}
      onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); go(item); }}>
      <span className="bs-ic" style={item.task ? undefined : { background: colorFor(item.list.id) }} aria-hidden="true">
        {item.task
          ? <span className={item.task.done ? 'bs-box done' : 'bs-box'} />
          : (item.list.title || '?').trim()[0]?.toUpperCase()}
      </span>
      <span className="bs-b">
        <span className={item.task?.done ? 'bs-t done' : 'bs-t'}><Hl text={item.task ? item.task.text : item.list.title} q={q} /></span>
        <span className="bs-m">
          {item.task ? (
            <>
              <i style={{ background: colorFor(item.list.id) }} />{item.list.title}
              {!has(item.task.text, q) && (has(item.task.notes, q) ? ' · in notes' : ' · in links')}
              {item.task.done && ' · done'}
            </>
          ) : (
            <>{item.list.role === 'owner' ? 'Your list' : `Shared by ${shownName(item.list.ownerName, item.list.ownerEmail) || item.list.ownerEmail}`}{item.list.archived ? ' · archived' : ''}</>
          )}
        </span>
      </span>
      <span className="bs-go" aria-hidden="true">↵</span>
    </li>
  );

  return (
    <div className="bsearch">
      <div className={q ? 'cal-search has-q' : 'cal-search'} role="search"
        onMouseDown={(e) => { if (!e.target.closest('input, button')) { e.preventDefault(); input.current?.focus(); } }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          placeholder="Search lists and tasks" aria-label="Search lists and tasks" autoComplete="off" spellCheck={false}
          role="combobox" aria-expanded={open} aria-controls="board-suggest" aria-activedescendant={open && items.length ? `bs-${active}` : undefined} />
        {q ? (
          <button type="button" className="cal-search-x" onClick={() => { setQuery(''); input.current?.focus(); }} aria-label="Clear search" title="Clear (Esc)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        ) : (
          <kbd className="cal-search-k" title="Press / to search">/</kbd>
        )}
      </div>

      {open && (
        <div className="bs-pop" id="board-suggest" role="listbox" aria-label="Suggestions">
          {items.length === 0 ? (
            <p className="bs-empty">No list or task matches “{query.trim()}”.</p>
          ) : (
            <>
              {listHits.length > 0 && <div className="bs-h">Lists</div>}
              <ul>{listHits.map((it, i) => row(it, i))}</ul>
              {taskHits.length > 0 && <div className="bs-h">Tasks</div>}
              <ul>{taskHits.map((it, i) => row(it, listHits.length + i))}</ul>
              <div className="bs-f"><kbd>↑</kbd><kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to clear</div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
