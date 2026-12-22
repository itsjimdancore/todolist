'use client';
import { useEffect, useRef, useState } from 'react';
import Sheet from './Sheet';
import { shownName, timeAgo } from '@/lib/people';
import { isRanged } from '@/lib/dates';
import { currentWhen } from '@/lib/rounds';
import { ringWhen } from '@/lib/alarms';
import { BellIcon, useAlarmApi } from './Alarm';
import DuePicker from './DuePicker';
import { AddLink, LinkChips } from './TaskLinks';
import { StepLines } from './TaskDetails';

export default function TaskItem({ task, list = null, write, me, onOpen, onToggle, onEdit, onDue, onMonth, onArchive, onDelete, onAddLink, onRemoveLink, onGroup, onUngroup, ungroupTo = '', feedback = null }) {
  const [editing, setEditing] = useState(false);
  const [fbOpen, setFbOpen] = useState(false); // the feedback under the task (feedback: draws it, if I can see it)
  const [linking, setLinking] = useState(false); // the "add a link" form under the task
  const [text, setText] = useState(task.text);
  const alarms = useAlarmApi();
  const alarmOn = !!(list && alarms?.isOn(list, task)) && !task.done && !!ringWhen(task);

  function save() {
    const v = text.trim();
    setEditing(false);
    if (v && v !== task.text) onEdit(v);
    else setText(task.text);
  }
  const startEdit = () => { setText(task.text); setEditing(true); };

  const by = task.createdBy === me ? 'you' : (shownName(task.createdByName, task.createdBy) || 'someone').split(/[\s@]/)[0];
  const edited =
    task.updatedBy && task.updatedBy !== task.createdBy
      ? ` · last changed by ${task.updatedBy === me ? 'you' : shownName(task.updatedByName, task.updatedBy) || 'someone'}`
      : '';

  return (
    <li className={['task', task.done && 'done', isRanged(currentWhen(task)) && 'ranged'].filter(Boolean).join(' ')}>
      <input type="checkbox" checked={task.done} disabled={!write} onChange={onToggle} aria-label="Mark complete" />
      <div className="t">
        {editing ? (
          <input
            id={`edit-${task.id}`}
            autoFocus
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save();
              if (e.key === 'Escape') { setText(task.text); setEditing(false); }
            }}
          />
        ) : (
          // links sit on the same line as the task, wrapping after it when there's no room
          <span className="t-line">
            <button type="button" className="t-open" onClick={onOpen} title="Open the task's details">{task.text}</button>
            {alarmOn && <span className="t-alarm" title="Alarm on: it rings for you when it starts" aria-label="Alarm on"><BellIcon size={14} /></span>}
            {task.rating > 0 &&<span className="t-rate" title="Overall experience">★ {task.rating}/10</span>}
            {task.fromListId && ungroupTo && ungroupTo !== 'Unplaced' && <span className="t-from" title={`Grouped here from “${ungroupTo}”`}>⧉ from {ungroupTo}</span>}
            <LinkChips links={task.links} canEdit={write && !task.archived} onRemove={onRemoveLink} />
          </span>
        )}
        {!editing && <StepLines task={task} />}
        {!editing && feedback && (
          <button type="button" className={fbOpen ? 't-fb-btn t-fb-in on' : 't-fb-btn t-fb-in'} onClick={() => setFbOpen((o) => !o)} aria-expanded={fbOpen}>
            <ChatIcon /> Feedback
          </button>
        )}
        {!editing && linking && write && !task.archived && (
          <div className="task-links"><AddLink links={task.links} onAdd={onAddLink} setAdding={setLinking} /></div>
        )}
      </div>
      {/* the date, and on phones Feedback beside it: one line of chips that wraps when the date is long.
          (display: contents on computers, so the date sits in the row as before) */}
      <div className="t-meta">
        <DuePicker value={task.due || null} month={task.month || null} task={task} canEdit={write && !task.archived}
          onChange={onDue} onMonth={onMonth} time={task.start || null} until={task.until || null} />
        {/* phones: the same Feedback button as above, here (the one above is hidden there) */}
        {!editing && feedback && (
          <button type="button" className={fbOpen ? 't-fb-btn t-fb-meta on' : 't-fb-btn t-fb-meta'} onClick={() => setFbOpen((o) => !o)}
            aria-expanded={fbOpen}>
            <ChatIcon /> Feedback
          </button>
        )}
      </div>
      <span className="by" title={`Updated ${timeAgo(task.updatedAt)}${edited}`}>{by}</span>
      {write && (
        <TaskMenu task={task} onEdit={startEdit} onOpen={onOpen} onLink={() => setLinking(true)} onArchive={onArchive} onDelete={onDelete}
          onGroup={onGroup} onUngroup={onUngroup} ungroupTo={ungroupTo} />
      )}
      {fbOpen && feedback && <div className="t-fb">{feedback()}</div>}
    </li>
  );
}

function ChatIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z" />
    </svg>
  );
}

// The ⋯ on a task opens the same kind of menu as a list's ⋮ (phones and desktop)
// onGroup: put it in another list; onUngroup: take it out of this list, to ungroupTo (where it was grouped from, or Unplaced)
function TaskMenu({ task, onEdit, onOpen, onLink, onArchive, onDelete, onGroup, onUngroup, ungroupTo }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  useEffect(() => { if (!open) setConfirm(false); }, [open]);

  const item = (label, fn, cls = '') => (
    <button type="button" role="menuitem" className={`menu-i ${cls}`} onClick={() => { setOpen(false); fn(); }}>{label}</button>
  );

  return (
    <div className="menu task-menu" ref={box}>
      <button className="task-more" type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        aria-label={`Options for ${task.text}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      </button>
      {open && (
        <Sheet onClose={() => setOpen(false)}>
        <div className="menu-p" role="menu">
          {item('🔍 Open details', onOpen)}
          {!task.archived && item('✎ Edit task', onEdit)}
          {!task.archived && item('🔗 Add link', onLink)}
          {!task.archived && onGroup && item('⧉ Group into a list…', onGroup)}
          {!task.archived && onUngroup && item(ungroupTo === 'Unplaced' ? '⇱ Ungroup (out of this list)' : ungroupTo ? `⇱ Ungroup (back to ${ungroupTo})` : '⇱ Ungroup', onUngroup)}
          {item(task.archived ? '↩ Restore' : '🗄 Archive', onArchive)}
          {confirm
            ? item('🗑 Confirm delete', onDelete, 'danger')
            : <button type="button" role="menuitem" className="menu-i danger" onClick={() => setConfirm(true)}>🗑 Delete</button>}
        </div>
        </Sheet>
      )}
    </div>
  );
}
