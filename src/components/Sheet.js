'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SheetGrab from './SheetGrab';

export const PHONE = '(max-width: 640px)'; // where menus and small popups are sheets (globals.css goes by it too)

export function useMedia(query) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return on;
}

// The dimmed page behind a sheet: a tap on it closes the sheet. Only a tap that began on it counts, so the
// press that opened the sheet (a long press, a tap on the week grid) can't close it again as the finger lifts.
export function Scrim({ onClose, className = 'sheet-scrim' }) {
  const pressed = useRef(false);
  return (
    <div className={className} aria-hidden="true" onPointerDown={() => { pressed.current = true; }}
      onClick={() => { if (pressed.current) onClose(); }} />
  );
}

const stop = (e) => e.stopPropagation();

// Put around a menu or a small popup: on phones it comes up from the bottom as a sheet, with the page dimmed behind
// it and the bar to drag; on anything wider it's left exactly as it is. The sheet is drawn straight into <body>:
// inside a list (a size container) a fixed box is placed against the list and not the screen. Presses in it stay in
// it, so what's behind doesn't take them for its own (a row opening, or a menu closing on "a tap elsewhere").
export default function Sheet({ onClose, label = 'menu', media = PHONE, children }) {
  const phone = useMedia(media);
  if (!phone) return children;
  return createPortal(
    <div className="sheet-root" onClick={stop} onContextMenu={stop} onMouseDown={stop} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop}
      onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop}>
      <Scrim onClose={onClose} />
      <div className="sheet-p">
        <SheetGrab onClose={onClose} label={label} />
        {children}
      </div>
    </div>,
    document.body,
  );
}
