'use client';
import { useState } from 'react';
import { updateTask } from '@/lib/data';
import { dueLabel, isOverdue, monthLabel, rangeLabel, todayKey } from '@/lib/dates';
import { friendlyError } from '@/lib/firebase';
import { canWrite } from '@/lib/permissions';
import { colorFor } from '@/lib/people';
import TaskModal, { detailsHandlers, runWith } from './TaskPopup';
import { useToast } from './Toast';

// My List: "Not met", every task past its date that isn't done yet, from all my lists (and the ones shared with
// me), gathered in one place. The tasks stay in their own lists: this only shows them together. Ticking one off,
// or giving it today's date, takes it out of here; once none are left, the whole section goes away by itself.
// lists: every list I can see · tasksByList: { listId: tasks } · onOpen(listId): open a list · unplacedId: my Unplaced list
export default function NotMet({ lists, tasksByList, user, onOpen, unplacedId = null }) {
  const toast = useToast();
  const [openKey, setOpenKey] = useState(null); // the task whose details popup is open: 'listId/taskId'
  const rows = [];
  for (const l of lists || []) {
    if (l.kind === 'letter' || l.archived) continue;
    for (const t of tasksByList?.[l.id] || []) {
      if (!t.archived && isOverdue(t)) rows.push({ t, l });
    }
  }
  // the popup follows the live task. It stays open while the task is being fixed (given a new date, ticked off),
  // even though that takes it out of Not met, and goes away only if the task is deleted.
  const opened = (() => {
    if (!openKey) return null;
    const [lid, tid] = openKey.split('/');
    const l = (lists || []).find((x) => x.id === lid);
    const t = l && (tasksByList?.[lid] || []).find((x) => x.id === tid);
    return t ? { t, l } : null;
  })();
  const popup = opened && (
    <TaskModal task={opened.t} list={opened.l.id === unplacedId ? { ...opened.l, title: 'Unplaced' } : opened.l}
      write={canWrite(opened.l.role)} onClose={() => setOpenKey(null)}
      on={detailsHandlers(opened.l, opened.t, user, runWith(toast), () => setOpenKey(null))} />
  );
  if (!rows.length) return popup || null;
  // the longest-missed first
  const lastDue = ({ t }) => {
    const r = (Array.isArray(t.rounds) ? t.rounds : []).filter((x) => x.due).pop();
    return (r?.until || r?.due) || t.until || t.due || `${t.month || '9999-99'}-99`;
  };
  rows.sort((a, b) => lastDue(a).localeCompare(lastDue(b)));

  const today = todayKey();
  const run = (p, ok) => p.then(() => ok && toast(ok)).catch((e) => toast(`Not saved: ${friendlyError(e)}`, 'err'));
  const was = (t) => {
    if (t.due) return `Was due ${rangeLabel(t.due, t.until).replace(/^Yesterday/, 'yesterday')}`;
    if (t.month) return `Was for ${monthLabel(t.month)}`;
    return 'Past its date';
  };

  return (
    <section className="notmet" aria-labelledby="notmet-h">
      <div className="notmet-h">
        <h2 id="notmet-h">Not met <span className="count">{rows.length}</span></h2>
        <p>Tasks past their date that aren&apos;t done yet. Tick one off once it&apos;s met, or move it to today. When none are left, this goes away.</p>
      </div>
      <ul className="notmet-rows">
        {rows.map(({ t, l }) => {
          const write = canWrite(l.role);
          const plain = !(Array.isArray(t.rounds) && t.rounds.length); // a re-done task keeps its rounds' dates
          return (
            <li key={`${l.id}/${t.id}`} className="nm-r">
              <input type="checkbox" checked={false} disabled={!write}
                onChange={() => run(updateTask(l, t, user, { done: true }), `“${t.text}” met`)}
                aria-label={`Mark “${t.text}” as met`} title={write ? 'Mark as met' : "You can't change this list"} />
              <div className="nm-b">
                <button type="button" className="t-open nm-t" onClick={() => setOpenKey(`${l.id}/${t.id}`)} title="Open the task's details">{t.text}</button>
                <span className="nm-m">
                  <span className="late-txt">{was(t)}</span>
                  {l.id === unplacedId ? <span className="nm-l">Unplaced</span> : (
                    <button type="button" className="nm-l" onClick={() => onOpen(l.id)} title={`Open “${l.title}”`}>
                      <i style={{ background: colorFor(l.id) }} />{l.title}
                    </button>
                  )}
                </span>
              </div>
              {write && plain && t.due && (
                <button type="button" className="btn small nm-today"
                  onClick={() => run(updateTask(l, t, user, { due: today }), `“${t.text}” moved to ${dueLabel(today).toLowerCase()}`)}>
                  Move to today
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {popup}
    </section>
  );
}
