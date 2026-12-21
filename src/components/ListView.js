'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { friendlyError } from '@/lib/firebase';
import {
  addTaskLink,
  deleteTask,
  groupIntoList,
  groupIntoNewList,
  isUnplaced,
  removeTaskLink,
  renameList,
  ungroupToUnplaced,
  ungroupTask,
  updateTask,
  watchComments,
  watchTasks,
} from '@/lib/data';
import { PERMISSIONS, canComment, canWrite, roleLabel } from '@/lib/permissions';
import { colorFor, nickOf, shownName } from '@/lib/people';
import PeopleStack from './PeopleStack';
import BackLink from './BackLink';
import { byDue, dueLabel, monthLabel } from '@/lib/dates';
import { useToast } from './Toast';
import AddTask from './AddTask';
import TaskItem from './TaskItem';
import GroupTasks from './GroupTasks';
import Feedback from './Feedback';
import Comments from './Comments';
import { unreadCount, useCommentsSeen } from '@/lib/useCommentsSeen';
import ShareModal from './ShareModal';
import Loading from './Loading';
import TaskModal, { detailsHandlers } from './TaskPopup';
import SearchBox, { has, norm } from './SearchBox';

// lists: my open lists (from My List), so a task can be grouped into one of them, or ungrouped back to where it was
// meAs: what my partner saved me as ({ by: their email, name }), for the line under a list's name on phones
// unplacedExists: I already have an Unplaced list (where a task that wasn't grouped goes when it's ungrouped)
export default function ListView({ list, role, user, contacts, back, meAs = null, lists = [], unplacedExists = false, focusComments = null, onLeave, onDelete, onArchive, menu }) {
  const toast = useToast();
  const write = canWrite(role);
  const comment = canComment(role);
  const isOwner = role === 'owner';

  const [tasks, setTasks] = useState(null);
  const [comments, setComments] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [pane, setPane] = useState('tasks'); // phones show Tasks or Comments, one at a time
  // opened from a comment notification: show the comments (the phone tab too), with the box ready to reply
  useEffect(() => { if (focusComments && comment) setPane('comments'); }, [focusComments, comment]);
  const [shareOpen, setShareOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(list.title);
  const [openId, setOpenId] = useState(null); // the task whose details popup is open
  const [groupFrom, setGroupFrom] = useState(null); // the task whose "Group into a list" dialog is open
  const [query, setQuery] = useState(''); // search this list's tasks

  useEffect(() => setTitle(list.title), [list.title]);

  // People with access come straight from the list document, so they update live
  const members = useMemo(
    () => Object.entries(list.roles || {}).map(([email, permission]) => ({ email, permission })).sort((a, b) => a.email.localeCompare(b.email)),
    [list.roles],
  );

  // ---- tell the owner when someone leaves while they're looking at the list
  const left = useMemo(() => list.leftEmails || [], [list.leftEmails]);
  const prevLeft = useRef(left);
  useEffect(() => {
    if (isOwner) left.filter((e) => !prevLeft.current.includes(e)).forEach((e) => toast(`${e} left “${list.title}”`));
    prevLeft.current = left;
  }, [left, isOwner, list.title, toast]);

  // ---- live tasks
  useEffect(
    () => watchTasks(list.id, setTasks, (e) => { setTasks([]); toast(friendlyError(e), 'err'); }),
    [list.id, toast],
  );

  // ---- live comments, only for roles that can see them
  useEffect(() => {
    if (!comment) return setComments([]);
    return watchComments(list.id, setComments, () => setComments([]));
  }, [list.id, comment]);
  const seenComments = useCommentsSeen(list.id, user.uid);
  const unread = unreadCount(comments, user.uid, seenComments.seen);

  // Firestore shows changes on screen immediately and syncs them in the background.
  // If the database refuses a change, it's undone automatically and we show why.
  const run = (promise, okMsg) =>
    promise.then(() => okMsg && toast(okMsg)).catch((e) => toast(`Not saved: ${friendlyError(e)}`, 'err'));


  async function saveTitle(e) {
    e?.preventDefault();
    const t = title.trim();
    setRenaming(false);
    if (!t || t === list.title) return setTitle(list.title);
    run(renameList(list, user, t));
  }

  const ownerPerson = { email: list.ownerEmail, displayName: list.ownerName };
  // sorted by due date (see byDue): setting or changing a date moves the task into place
  const active = (tasks || []).filter((t) => !t.archived).sort(byDue);
  const archived = (tasks || []).filter((t) => t.archived);
  // the ring beside the name on phones: the same one the list has on My List
  const doneN = active.filter((t) => t.done).length;
  const leftN = active.length - doneN;
  const pct = active.length ? Math.round((doneN / active.length) * 100) : 0;
  // searching: a task's text, its notes (every step's text), location and links
  const q = norm(query);
  const matches = (t) => !q || has(t.text, q) || has(t.notes, q) || has(t.location, q) ||
    (t.links || []).some((l) => has(l.title, q) || has(l.url, q));
  const shownActive = active.filter(matches);
  const shownArchived = archived.filter(matches);
  const archOpen = showArchived || (!!q && shownArchived.length > 0); // archived matches show without opening Archived
  const someoneCanComment = members.some((m) => canComment(m.permission));
  const named = Object.fromEntries((contacts || []).map((c) => [c.email, c]));
  // the line under the name on phones: who's on the list, by the names we saved each other as (the nickname I gave
  // my partner, the one they gave me), else first names: "Honey & Babe", "You, Wanja & Kim", "Only you"
  const myEmail = (user.email || '').toLowerCase();
  const others = [...(isOwner ? [] : [list.ownerEmail]), ...members.map((m) => m.email)].filter((e) => e && e.toLowerCase() !== myEmail);
  const firstOf = (e) => nickOf(e) || (named[e]?.displayName || (e === list.ownerEmail ? list.ownerName : '') || '').split(' ')[0] || e.split('@')[0];
  const meName = meAs && others.some((e) => e.toLowerCase() === meAs.by.toLowerCase()) ? meAs.name : 'You';
  const whoLine = !others.length ? 'Only you'
    : others.length === 1 ? `${meName} & ${firstOf(others[0])}`
    : others.length === 2 ? `${meName}, ${firstOf(others[0])} & ${firstOf(others[1])}`
    : `${meName}, ${firstOf(others[0])} + ${others.length - 1} more`;
  const everyone = [ownerPerson, ...members.map((m) => ({ email: m.email, displayName: named[m.email]?.displayName }))];

  // the lists a task here can be grouped into: my other open lists that I can change
  const groupLists = lists.filter((l) => l.id !== list.id && canWrite(l.role) && !l.archived && !isUnplaced(l));
  // where a grouped task goes back to when it's ungrouped: the list it came from, if it's still there to change
  const originOf = (t) => (t.fromListId ? lists.find((l) => l.id === t.fromListId && canWrite(l.role) && !l.archived) || null : null);

  const taskProps = (t) => ({
    task: t,
    list,
    write,
    me: user.uid,
    onOpen: () => setOpenId(t.id),
    onToggle: () => run(updateTask(list, t, user, { done: !t.done })),
    onEdit: (text) => run(updateTask(list, t, user, { text })),
    // removing the date also removes its time
    onDue: (due) => run(updateTask(list, t, user, due ? { due, month: null } : { due: null, start: null, mins: null }),
      due ? `Due ${dueLabel(due).toLowerCase()}` : 'Due date removed'),
    // sometime during a month instead of on a day: no day, no time
    onMonth: (month) => run(updateTask(list, t, user, month ? { month, due: null, start: null, mins: null } : { month: null }),
      month ? `During ${monthLabel(month).toLowerCase()}` : 'Date removed'),
    // with Undo, which puts it straight back
    onArchive: () => run(updateTask(list, t, user, { archived: !t.archived }), {
      title: t.archived ? 'Task restored' : 'Task archived',
      description: `“${t.text}”`,
      action: { label: 'Undo', onClick: () => run(updateTask(list, t, user, { archived: !!t.archived })) },
    }),
    onDelete: () => run(deleteTask(list, t, user), 'Task deleted'),
    onAddLink: (link) => run(addTaskLink(list, t, user, link), 'Link added'),
    onRemoveLink: (link) => run(removeTaskLink(list, t, user, link), 'Link removed'),
    onGroup: () => setGroupFrom(t),
    // back to the list it came from (with Undo, which groups it here again)
    // takes it out of this list: back to the list it was grouped from, or (if it wasn't grouped, or that list is
    // gone) into Unplaced on My List, from where it can be put in a list again
    onUngroup: isUnplaced(list) ? null : () => {
      const origin = originOf(t);
      if (origin) {
        return run(ungroupTask(list, t, origin, user), { title: 'Ungrouped', description: `“${t.text}” is back in “${origin.title}”` });
      }
      if (openId === t.id) setOpenId(null);
      return run(ungroupToUnplaced(list, t, user, unplacedExists), {
        title: 'Ungrouped',
        description: `“${t.text}” is out of “${list.title}”, in Unplaced on My List`,
      });
    },
    ungroupTo: originOf(t)?.title || (isUnplaced(list) ? '' : 'Unplaced'),
    // rate the experience, say how it was, reply to each other: whoever can comment on the list
    feedback: comment ? () => <Feedback list={list} task={t} user={user} isOwner={isOwner} lists={lists} canFile={write} /> : null,
  });

  // resolves true once saved, so the dialog can close (or stay open after it failed)
  const group = async (to, newTitle) => {
    const t = groupFrom;
    try {
      const where = to ? (await groupIntoList(list, t, to, user), to) : await groupIntoNewList(list, t, newTitle, user);
      if (openId === t.id) setOpenId(null);
      toast({ title: 'Grouped', description: `“${t.text}” moved to “${where.title}”` });
      return true;
    } catch (e) {
      toast(`Not saved: ${friendlyError(e)}`, 'err');
      return false;
    }
  };

  // the popup follows the live task, and goes away if the task is deleted
  const openTask = openId ? (tasks || []).find((t) => t.id === openId) : null;
  const detailsOn = (t) => detailsHandlers(list, t, user, run, () => setOpenId(null));

  return (
    <div className="list-wrap" style={{ '--lc': colorFor(list.id) }}>
      <header className="bar lv-bar">
        <div className="bar-left">
          <BackLink back={back} />
          <span className={leftN === 0 && active.length ? 'lv-ring is-done' : 'lv-ring'} style={{ '--p': pct }}
            role="img" aria-label={tasks === null ? 'Loading' : active.length ? `${doneN} of ${active.length} done` : 'No tasks yet'}>
            <b aria-hidden="true">{tasks === null || !active.length ? '' : leftN === 0 ? '✓' : leftN}</b>
          </span>
          {renaming ? (
            <form onSubmit={saveTitle} className="rename">
              <input id="list-title" autoFocus maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle} />
            </form>
          ) : (
            <h1 onDoubleClick={() => isOwner && setRenaming(true)} title={isOwner ? 'Double-click to rename' : undefined}>{list.title}</h1>
          )}
          <div className="meta">
            {/* phones: a short version that fits the one-line header */}
            <span className="meta-s">{whoLine}</span>
            <span className="meta-l">
            {isOwner ? 'Owned by you' : `Owned by ${shownName(list.ownerName, list.ownerEmail) || list.ownerEmail}`} ·{' '}
            {members.length ? `shared with ${members.length} ${members.length === 1 ? 'person' : 'people'}` : 'not shared yet'}
            {isOwner && left.length > 0 && ` · ${left.length} left`}
            </span>
          </div>
        </div>
        <div className="bar-right">
          <PeopleStack people={everyone} me={user} />
          {isOwner ? (
            <>
              {/* on phones Rename lives in the ⋮ menu ("Edit name") */}
              <button className="btn lv-rename" type="button" onClick={() => setRenaming(true)}>Rename</button>
              <button className="btn primary" type="button" onClick={() => setShareOpen(true)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6" /></svg>
                Share
              </button>
            </>
          ) : role === 'partner' ? null : (
            <button className="btn" type="button" onClick={() => onLeave(list)}>Leave list</button>
          )}
          {menu}
        </div>
      </header>

      {list.archived && (
        <div className="banner archived-banner">
          <span>This list is archived. It&apos;s kept with everything in it, just out of the way.</span>
          {isOwner && <button className="btn" type="button" onClick={() => onArchive(list)}>Unarchive</button>}
        </div>
      )}

      {!isOwner && (
        <div className="banner">
          {role === 'partner' ? (
            <>Your partner <b>{shownName(list.ownerName, list.ownerEmail) || list.ownerEmail}</b>&apos;s list. You can change everything in it; only they can delete, rename or share it.</>
          ) : (
            <>You have <b>{roleLabel(role)}</b> access. {PERMISSIONS[role]?.desc}</>
          )}
        </div>
      )}

      {/* phones: Tasks and Comments as two tabs instead of one long page */}
      {comment && (
        <div className="seg lv-tabs" role="tablist" aria-label="List sections">
          <button type="button" role="tab" aria-selected={pane === 'tasks'} className={pane === 'tasks' ? 'on' : ''} onClick={() => setPane('tasks')}>
            Tasks <span>{tasks ? `${active.filter((t) => t.done).length}/${active.length}` : '…'}</span>
          </button>
          <button type="button" role="tab" aria-selected={pane === 'comments'} className={pane === 'comments' ? 'on' : ''} onClick={() => setPane('comments')}>
            Comments <span>{comments.length}</span>{unread > 0 && <i className="lv-dot" aria-label={`${unread} new`} />}
          </button>
        </div>
      )}

      <div className="page-body">
      <div className={`${comment ? 'grid' : 'grid solo'} show-${pane}`}>
        <section className="panel lv-tasks">
          {/* the heading and "Add a task" stay pinned while the tasks scroll under them */}
          <div className="lv-tasks-top">
            <div className="panel-h">
              <h2>Tasks</h2>
              <span className="count">{tasks ? `${active.filter((t) => t.done).length}/${active.length} done` : ''}</span>
            </div>

            {tasks?.length > 0 && (
              <div className="lv-search">
                <SearchBox value={query} onChange={setQuery} placeholder="Search this list"
                  found={shownActive.length + shownArchived.length} />
              </div>
            )}

            {write && (
              <AddTask list={list} user={user} />
            )}
          </div>

          <ul className="tasks">
            {tasks === null && <li className="empty"><Loading hint="Getting your tasks" /></li>}
            {tasks && active.length === 0 && !q && <li className="empty">No open tasks.{write ? ' Add one above.' : ''}</li>}
            {q && shownActive.length === 0 && (
              <li className="empty">
                No open task matches “{query.trim()}”.{shownArchived.length > 0 && ' Some archived ones do, below.'}
              </li>
            )}
            {shownActive.map((t) => <TaskItem key={t.id} {...taskProps(t)} />)}
          </ul>

          <button className="arch-toggle" type="button" onClick={() => setShowArchived((s) => !s)} aria-expanded={archOpen}>
            {archOpen ? '▾' : '▸'} Archived ({q ? `${shownArchived.length} of ${archived.length}` : archived.length})
          </button>
          {archOpen && (
            <ul className="tasks">
              {shownArchived.length === 0 && <li className="empty">{q ? 'No archived task matches.' : 'Nothing archived.'}</li>}
              {shownArchived.map((t) => <TaskItem key={t.id} {...taskProps(t)} />)}
            </ul>
          )}
        </section>

        {comment && (
          <Comments
            focus={focusComments}
            list={list}
            comments={comments}
            user={user}
            isOwner={isOwner}
            seen={seenComments.seen}
            seenReady={seenComments.ready}
            onSeen={seenComments.markSeen}
            hint={isOwner && !someoneCanComment ? 'Only you can see this thread until you share with Comment only or Read & write access.' : null}
          />
        )}
      </div>

      {isOwner && (
        <div className="danger-zone">
          <button className="ic del" type="button" onClick={() => onDelete(list)}>Delete this list…</button>
        </div>
      )}
      </div>

      {openTask && (
        <TaskModal task={openTask} list={list} write={write} on={detailsOn(openTask)} onClose={() => setOpenId(null)} />
      )}

      {groupFrom && (
        <GroupTasks task={groupFrom} list={list} lists={groupLists} onGroup={group} onClose={() => setGroupFrom(null)}
          onUngroup={taskProps(groupFrom).onUngroup} ungroupTo={taskProps(groupFrom).ungroupTo} />
      )}

      {shareOpen && (
        <ShareModal list={list} members={members} contacts={contacts} user={user} onClose={() => setShareOpen(false)} />
      )}
    </div>
  );
}
