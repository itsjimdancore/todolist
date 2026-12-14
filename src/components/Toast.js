'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

// Toasts: cards with a title, an optional description and an optional action button (e.g. Undo), plus ✕.
// Computers: stacked at the bottom right. Phones: a banner at the top, like the phone's own notifications,
// that can be swiped up or sideways to dismiss; holding it keeps it there.
// A thin bar along the bottom shows how long it has left; hovering (or holding) pauses it.
//   const toast = useToast();
//   toast('List renamed')                                    // just a title
//   toast("Couldn't save", 'err')                           // an error
//   const id = toast({ title: 'Task deleted', description: '“Pack boxes”',
//     action: { label: 'Undo', onClick() { …; toast.close(id); } } });
const Ctx = createContext(null);
const noop = Object.assign(() => 0, { add: () => 0, close: () => {} });
export const useToast = () => useContext(Ctx) || noop;

const MAX = 4; // older ones go when a fifth arrives (phones show the newest 3)
const LIFE = { ok: 4000, info: 5000, err: 6500 };
const SWIPE = 70; // px to throw it away
let seq = 0;

const ICON = {
  ok: <path d="M20 6 9 17l-5-5" />,
  err: <><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></>,
  info: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
};

export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const [paused, setPaused] = useState(false);
  // id → { timeout, start, left }: what's left of each one's time, so a pause picks up where it stopped
  const timers = useRef(new Map());

  const close = useCallback((id, how = '') => {
    const tm = timers.current.get(id);
    clearTimeout(tm?.timeout);
    timers.current.delete(id);
    // play the leave animation, then remove it
    setList((l) => l.map((t) => (t.id === id ? { ...t, leaving: how || true } : t)));
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 220);
  }, []);

  const run = useCallback((id, left) => {
    const tm = timers.current.get(id);
    clearTimeout(tm?.timeout);
    timers.current.set(id, { timeout: setTimeout(() => close(id), left), start: Date.now(), left });
  }, [close]);

  const add = useCallback((input, kind) => {
    const o = typeof input === 'string' ? { title: input, kind } : { ...input };
    const t = {
      id: ++seq,
      title: o.title || '',
      description: o.description || '',
      action: o.action || (o.actionProps ? { label: o.actionProps.children, onClick: o.actionProps.onClick } : null),
      kind: ICON[o.kind || kind] ? o.kind || kind : 'ok',
    };
    t.duration = o.duration || LIFE[t.kind] || LIFE.ok;
    setList((l) => [...l, t].slice(-MAX));
    run(t.id, t.duration);
    return t.id;
  }, [run]);

  useEffect(() => () => timers.current.forEach((tm) => clearTimeout(tm.timeout)), []);

  const api = useMemo(() => Object.assign((input, kind) => add(input, kind), { add, close }), [add, close]);

  const pause = useCallback(() => {
    timers.current.forEach((tm) => {
      if (!tm.timeout) return;
      clearTimeout(tm.timeout);
      tm.left = Math.max(400, tm.left - (Date.now() - tm.start));
      tm.timeout = null;
    });
    setPaused(true);
  }, []);
  const resume = useCallback(() => {
    timers.current.forEach((tm, id) => { if (!tm.timeout) run(id, tm.left); });
    setPaused(false);
  }, [run]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <ol className={paused ? 'toasts paused' : 'toasts'} aria-live="polite"
        onPointerEnter={(e) => e.pointerType === 'mouse' && pause()} onPointerLeave={(e) => e.pointerType === 'mouse' && resume()}>
        {list.map((t) => <Toast key={t.id} t={t} close={close} pause={pause} resume={resume} />)}
      </ol>
    </Ctx.Provider>
  );
}

function Toast({ t, close, pause, resume }) {
  const el = useRef(null);
  const drag = useRef(null);

  // phones: drag it; let go past SWIPE (up, left or right) and it's gone, else it springs back
  const down = (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    el.current.setPointerCapture?.(e.pointerId);
    el.current.style.transition = 'none';
    pause();
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    d.dx = e.clientX - d.x;
    d.dy = Math.min(0, e.clientY - d.y); // only upwards
    const sideways = Math.abs(d.dx) > Math.abs(d.dy);
    const dist = sideways ? Math.abs(d.dx) : -d.dy;
    el.current.style.transform = sideways ? `translateX(${d.dx}px)` : `translateY(${d.dy}px)`;
    el.current.style.opacity = String(Math.max(0.3, 1 - dist / 220));
  };
  const up = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const s = el.current.style;
    s.transition = '';
    if (Math.abs(d.dx) > SWIPE || -d.dy > SWIPE * 0.6) {
      // (left where it is: the leave animation carries on from here)
      close(t.id, Math.abs(d.dx) > -d.dy ? (d.dx > 0 ? 'right' : 'left') : 'up');
    } else {
      s.transform = ''; s.opacity = '';
    }
    resume();
  };

  return (
    <li ref={el} className={`toast ${t.kind}${t.leaving ? ` leaving${typeof t.leaving === 'string' ? ` to-${t.leaving}` : ''}` : ''}`}
      role={t.kind === 'err' ? 'alert' : 'status'} style={{ '--life': `${t.duration}ms` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <span className="toast-ic" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{ICON[t.kind]}</svg>
      </span>
      <div className="toast-b">
        <p className="toast-t">{t.title}</p>
        {t.description && <p className="toast-d">{t.description}</p>}
      </div>
      {t.action && (
        <button type="button" className="toast-a" onClick={() => { t.action.onClick?.(); close(t.id); }}>{t.action.label}</button>
      )}
      <button type="button" className="toast-x" onClick={() => close(t.id)} aria-label="Dismiss">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
      <span className="toast-life" aria-hidden="true" />
    </li>
  );
}
