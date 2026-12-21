'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addTaskLink, deleteTask, removeTaskLink, updateTask } from '@/lib/data';
import { dueLabel, monthLabel, rangeLabel } from '@/lib/dates';
import { friendlyError } from '@/lib/firebase';
import { stepsPatch } from '@/lib/steps';
import { colorFor } from '@/lib/people';
import TaskDetails from './TaskDetails';
import { inDropdown } from './Select';

// What the details popup does to a task (TaskDetails' `on`), saving each change to its list.
// run(promise, ok): saves, then shows `ok` (or why it wasn't saved) · onRemoved: the task was deleted (close the popup)
export function detailsHandlers(list, t, user, run, onRemoved = () => {}) {
  return {
    toggle: () => run(updateTask(list, t, user, { done: !t.done })),
    text: (text) => text !== t.text && run(updateTask(list, t, user, { text }), 'Task renamed'),
    notes: (notes) => (t.notes || '') !== notes && run(updateTask(list, t, user, { notes }), 'Notes saved'),
    location: (location) => (t.location || '') !== location &&
      run(updateTask(list, t, user, { location }), location ? 'Location saved' : 'Location removed'),
    steps: (steps) => run(updateTask(list, t, user, stepsPatch(steps)), 'Saved'),
    // removing the date also removes its time
    due: (due) => run(updateTask(list, t, user, due ? { due, month: null } : { due: null, start: null, mins: null }),
      due ? `Due ${dueLabel(due).toLowerCase()}` : 'Due date removed'),
    until: (until) => (t.until || null) !== until &&
      run(updateTask(list, t, user, { until: until || null }, 'task-due', until || t.due), until ? `Runs ${rangeLabel(t.due, until).toLowerCase()}` : 'Just the one day now'),
    // sometime during a month instead of on a day: no day, no time
    month: (month) => run(updateTask(list, t, user, month ? { month, due: null, start: null, mins: null } : { month: null }),
      month ? `During ${monthLabel(month).toLowerCase()}` : 'Date removed'),
    rounds: (rounds) => run(updateTask(list, t, user, { rounds }, 'task-due'), 'Saved'),
    rating: (rating) => run(updateTask(list, t, user, { rating }), rating ? `Rated ${rating}/10` : 'Rating removed'),
    schedule: (due, start, mins) => {
      const patch = { due, start: start || null, mins: start ? mins : null };
      if ((t.start || null) === patch.start && (t.mins || null) === patch.mins) return;
      run(updateTask(list, t, user, patch), start ? 'Time saved' : 'Set to all day');
    },
    addLink: (link) => run(addTaskLink(list, t, user, link), 'Link added'),
    removeLink: (link) => run(removeTaskLink(list, t, user, link), 'Link removed'),
    // with Undo, which puts it straight back
    archive: () => run(updateTask(list, t, user, { archived: !t.archived }), {
      title: t.archived ? 'Task restored' : 'Task archived',
      description: `“${t.text}”`,
      action: { label: 'Undo', onClick: () => run(updateTask(list, t, user, { archived: !!t.archived })) },
    }),
    remove: () => { onRemoved(); run(deleteTask(list, t, user), 'Task deleted'); },
  };
}

// the usual save: shows `ok` once saved, or why it wasn't
export const runWith = (toast) => (p, ok) =>
  p.then(() => ok && toast(ok)).catch((e) => toast(`Not saved: ${friendlyError(e)}`, 'err'));

const PHONE = '(max-width: 640px)';
let pagesOpen = 0; // task pages showing now (0 or 1)
const isPhone = () => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE).matches;

// A task's details: a popup over the page on computers and tablets, a page of its own on phones
export default function TaskModal({ task, list, write, on, onClose }) {
  const [phone, setPhone] = useState(isPhone);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const ch = () => setPhone(mq.matches);
    mq.addEventListener('change', ch);
    return () => mq.removeEventListener('change', ch);
  }, []);
  // leave the field being typed in first, so its text saves (fields save when you click away)
  const shut = useRef(null);
  shut.current = () => { document.activeElement?.blur?.(); onClose(); };
  // on a phone the page is a step in the history, so the phone's Back (gesture or button) closes it
  const close = useRef(null);
  close.current = () => {
    if (phone && window.history.state?.taskPage) window.history.back(); // its popstate closes the page
    else shut.current();
  };
  useEffect(() => {
    if (!phone) return undefined;
    const st = window.history.state || {};
    if (!st.taskPage) window.history.pushState({ ...st, depth: (st.depth || 0) + 1, taskPage: true }, '', window.location.href);
    const onPop = () => { if (!window.history.state?.taskPage) shut.current(); };
    window.addEventListener('popstate', onPop);
    pagesOpen += 1;
    return () => {
      window.removeEventListener('popstate', onPop);
      pagesOpen -= 1;
      // gone some other way (deleted, say) and not reopened: take its step out of the history too, or the next
      // Back would seem to do nothing. (Checked a moment later, so React's dev-mode remount doesn't count.)
      setTimeout(() => { if (!pagesOpen && window.history.state?.taskPage) window.history.back(); }, 0);
    };
  }, [phone]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !inDropdown(e.target) && close.current();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  if (phone) {
    // straight into <body>: inside a list, a size container (container-type) holds a fixed page to its own width,
    // and the list behind showed down both sides
    return createPortal(
      <div className="task-page" role="dialog" aria-modal="true" aria-label={task.text} style={{ '--lc': colorFor(list.id) }}>
        <TaskDetails page task={task} list={list} write={write} on={on} onClose={() => close.current()} />
      </div>,
      document.body,
    );
  }
  return (
    <div className="scrim task-scrim" onMouseDown={(e) => e.target === e.currentTarget && close.current()}>
      <div className="modal task-modal" role="dialog" aria-modal="true" aria-label={task.text} style={{ '--lc': colorFor(list.id) }}>
        <TaskDetails task={task} list={list} write={write} on={on} onClose={() => close.current()} />
      </div>
    </div>
  );
}
