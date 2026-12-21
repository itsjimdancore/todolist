'use client';
import { useRef, useState } from 'react';

const EASE = 'cubic-bezier(.2, .8, .2, 1)';

// The small bar at the top of a sheet that comes up from the bottom, made to be moved by hand. Put it first
// inside the sheet; it moves its parent, the sheet, which opens as it always has:
//   pulled up, it opens fully (nearly the whole screen, when there's more in it than shows) ·
//   pulled down, it goes back to how it opened, and from there off the screen, which closes it ·
//   a flick does the same in its direction · a tap (or Enter) switches between the two.
// media: where the sheet is a sheet (its CSS breakpoint); elsewhere there's no bar. Leave it out for a sheet
// that's one at every size.
export default function SheetGrab({ onClose, media = null, label = 'sheet' }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const moved = useRef(false); // the last press was a drag, so the click that ends it isn't a tap
  const [full, setFull] = useState(false);
  const on = typeof window !== 'undefined' && (!media || window.matchMedia(media).matches);

  const sheet = () => ref.current?.parentElement;

  // base: how tall it is when it opens (its own CSS) · top: fully open, all its content, up to near the top of the screen
  function sizes() {
    const el = sheet();
    const keep = [el.style.height, el.style.maxHeight, el.style.transform];
    el.style.height = '';
    el.style.maxHeight = '';
    el.style.transform = '';
    const base = el.getBoundingClientRect().height;
    el.style.maxHeight = 'none';
    const room = window.innerHeight - 12; // a sliver of the dimmed page stays above it
    const top = Math.max(base, Math.min(el.getBoundingClientRect().height, room));
    [el.style.height, el.style.maxHeight, el.style.transform] = keep;
    return { base, top };
  }

  function animate(el, props = 'height, transform') {
    el.style.transition = props.split(', ').map((p) => `${p} .26s ${EASE}`).join(', ');
  }

  // back to how it opened: once there, its CSS sizes it again (so it still fits what's in it as that changes)
  function toBase(el, base) {
    animate(el);
    el.style.transform = '';
    el.style.height = `${base}px`;
    setFull(false);
    setTimeout(() => { if (!drag.current && !el.dataset.full) { el.style.height = ''; el.style.maxHeight = ''; } }, 280);
    delete el.dataset.full;
  }

  function toTop(el, top) {
    animate(el);
    el.style.maxHeight = 'none';
    el.style.transform = '';
    el.style.height = `${top}px`;
    el.dataset.full = '1';
    setFull(true);
  }

  function close() {
    const el = sheet();
    if (!el) return onClose();
    animate(el, 'transform');
    el.style.transform = `translateY(${el.offsetHeight + 24}px)`;
    setTimeout(onClose, 190);
  }

  const onPointerDown = (e) => {
    moved.current = false;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = sheet();
    if (!el) return;
    const { base, top } = sizes();
    const now = performance.now();
    drag.current = { y: e.clientY, startH: el.getBoundingClientRect().height, base, top, last: e.clientY, lastT: now, v: 0 };
    el.style.transition = 'none';
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* keeps working without it */ }
  };

  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dy = e.clientY - d.y;
    if (Math.abs(dy) > 4) moved.current = true;
    if (!moved.current) return;
    const now = performance.now();
    if (now > d.lastT) d.v = (e.clientY - d.last) / (now - d.lastT); // px per ms, + is down
    d.last = e.clientY;
    d.lastT = now;
    const el = sheet();
    const h = d.startH - dy;
    el.style.maxHeight = 'none';
    if (h > d.top) { // past fully open it gives a little, then stops
      el.style.height = `${d.top + (h - d.top) * 0.2}px`;
      el.style.transform = '';
    } else if (h >= d.base) {
      el.style.height = `${h}px`;
      el.style.transform = '';
    } else { // below how it opened, the whole sheet slides down
      el.style.height = `${d.base}px`;
      el.style.transform = `translateY(${d.base - h}px)`;
    }
  };

  const onPointerUp = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !moved.current) return; // a tap: the click switches it
    const el = sheet();
    const h = d.startH - (e.clientY - d.y);
    const wasFull = d.startH > d.base + 8;
    const canGrow = d.top > d.base + 8;
    const dist = d.startH - h; // + is down
    // flicked down (fast, and far enough to mean it)
    if (d.v > 0.5 && dist > 40) return wasFull && h > d.base * 0.6 ? toBase(el, d.base) : close();
    if (d.v < -0.5 && dist < -24) return canGrow ? toTop(el, d.top) : toBase(el, d.base); // flicked up
    if (h < d.base - Math.min(120, d.base * 0.3)) return close();
    return canGrow && h > (d.base + d.top) / 2 ? toTop(el, d.top) : toBase(el, d.base);
  };

  const onPointerCancel = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const el = sheet();
    if (d.startH > d.base + 8) toTop(el, d.top); else toBase(el, d.base);
  };

  const onClick = () => {
    if (moved.current) { moved.current = false; return; }
    const el = sheet();
    if (!el) return;
    const { base, top } = sizes();
    if (full) toBase(el, base);
    else if (top > base + 8) toTop(el, top);
  };

  if (!on) return null;
  return (
    <button type="button" ref={ref} className="sheet-grab" onClick={onClick} title="Drag up to open, down to close"
      aria-label={full ? `Make the ${label} smaller` : `Open the ${label} fully`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} />
  );
}
