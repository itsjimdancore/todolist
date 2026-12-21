'use client';
// Task alarms (lib/useAlarms.js): the switch on a task ("Alarm"), and the full-screen alarm while one rings,
// with Snooze (a few minutes, or until a time I pick) and Stop.
import { createContext, useContext, useEffect, useState } from 'react';
import { dueLabel, fromMin, minLabel, time12, toMin } from '@/lib/dates';
import { ringWhen } from '@/lib/alarms';
import { useAlarmSound } from '@/lib/useAlarms';
import { colorFor } from '@/lib/people';
import { useTone } from './CallScreen';
import PropIcon from './PropIcon';
import { useToast } from './Toast';

const AlarmCtx = createContext(null);
export const AlarmProvider = ({ api, children }) => <AlarmCtx.Provider value={api}>{children}</AlarmCtx.Provider>;
export const useAlarmApi = () => useContext(AlarmCtx);

const clock = (ms) => { const d = new Date(ms); return minLabel(d.getHours() * 60 + d.getMinutes()); };
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const atLabel = (ms) => (sameDay(ms, Date.now()) ? clock(ms) : `${clock(ms)} tomorrow`);

export function BellIcon({ size = 16, off = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3" />
      {off && <path d="M3 21 21 3" />}
    </svg>
  );
}

// A task's alarm, in its details: on or off for me. Needs a date and a start time (an all-day task has no
// moment to ring at). Anyone who can see the task can set one; it rings only for them.
// page: the phone's task page, where the hint sits under the word Alarm and the switch has the right side to itself
export function AlarmRow({ task: t, list: l, page = false }) {
  const api = useAlarmApi();
  const toast = useToast();
  if (!api || t.archived) return null;
  const when = ringWhen(t);
  const on = api.isOn(l, t);
  const flip = () => api.toggle(l, t, !on)
    .then(() => toast(on ? 'Alarm off' : when ? `Alarm set for ${time12(when.slice(11))}, ${dueLabel(when.slice(0, 10)).toLowerCase()}` : 'Alarm on: it rings once the task has a time'))
    .catch(() => toast("Couldn't change the alarm", 'err'));
  const hint = (
    <span className="alarm-hint">
      {t.done ? 'Done: it won’t ring' : !when ? 'Give it a time to ring at' : on ? `Rings ${dueLabel(when.slice(0, 10)).toLowerCase()} at ${time12(when.slice(11))}` : 'Ring me when it starts'}
    </span>
  );
  return (
    <>
      {page ? (
        <dt className="alarm-dt"><PropIcon name="alarm" /><span className="alarm-l">Alarm{hint}</span></dt>
      ) : <dt>Alarm</dt>}
      <dd className="alarm-row">
        <button type="button" className={on ? 'alarm-sw on' : 'alarm-sw'} role="switch" aria-checked={on} onClick={flip}>
          <BellIcon off={!on} /> {on ? 'On' : 'Off'}
        </button>
        {!page && hint}
      </dd>
    </>
  );
}

const SNOOZES = [5, 10, 15, 30, 60];

// Ringing: over everything, with the time, the task, Snooze and Stop. Rings until one is pressed (or for a few
// minutes, then it stops by itself).
export function AlarmScreen({ api }) {
  const item = api.ringing;
  const toast = useToast();
  const sound = useAlarmSound();
  useTone(!!item && sound, 'alarm');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const [picking, setPicking] = useState(false);
  const [until, setUntil] = useState(() => fromMin(Math.min(toMin(new Date().toTimeString().slice(0, 5)) + 30, 1439)));
  useEffect(() => { setPicking(false); }, [item?.key, item?.at]);
  if (!item) return null;

  const snoozeTo = (at) => {
    api.snooze(item, at);
    toast({ title: `Snoozed until ${atLabel(at)}`, description: `“${item.t.text.slice(0, 80)}”` });
  };
  // a time today, or tomorrow if that time has already gone
  const pickedAt = () => {
    const d = new Date();
    const m = toMin(until);
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d.getTime();
  };
  const stop = () => { api.stop(item); toast({ title: 'Alarm stopped', description: `“${item.t.text.slice(0, 80)}”` }); };

  return (
    <div className="alarm" role="alertdialog" aria-modal="true" aria-labelledby="alarm-task" aria-describedby="alarm-list">
      <div className="alarm-top">
        <div className="alarm-bell"><BellIcon size={44} /></div>
        <p className="alarm-now">{clock(now)}</p>
        <h2 id="alarm-task">{item.t.text}</h2>
        <p id="alarm-list" className="alarm-meta">
          <i style={{ background: colorFor(item.l.id) }} />{item.l.title}
          {item.a.stopped === item.when ? ' · snoozed' : ` · ${time12(item.when.slice(11))}`}
        </p>
        {api.more > 0 && <p className="alarm-more">+{api.more} more ringing</p>}
        {!sound && <p className="alarm-more">Sound off on this device (Notification settings)</p>}
      </div>

      <div className="alarm-acts">
        {picking ? (
          <form className="alarm-pick" onSubmit={(e) => { e.preventDefault(); snoozeTo(pickedAt()); }}>
            <label htmlFor="alarm-until">Snooze until</label>
            <input id="alarm-until" type="time" value={until} onChange={(e) => e.target.value && setUntil(e.target.value)} autoFocus required />
            <span className="alarm-pick-when">{atLabel(pickedAt())}</span>
            <div className="alarm-pick-btns">
              <button type="button" className="alarm-chip" onClick={() => setPicking(false)}>Back</button>
              <button type="submit" className="alarm-chip go">Snooze</button>
            </div>
          </form>
        ) : (
          <div className="alarm-snooze" role="group" aria-label="Snooze for">
            <span className="alarm-snooze-l">Snooze</span>
            {SNOOZES.map((m) => (
              <button key={m} type="button" className="alarm-chip" onClick={() => snoozeTo(Date.now() + m * 60000)}>
                {m < 60 ? `${m} min` : '1 hour'}
              </button>
            ))}
            <button type="button" className="alarm-chip" onClick={() => setPicking(true)}>Pick a time…</button>
          </div>
        )}
        <button type="button" className="alarm-stop" onClick={stop} autoFocus>Stop</button>
      </div>
    </div>
  );
}
