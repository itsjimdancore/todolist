'use client';

import { useEffect, useRef, useState } from 'react';

// Phones: while the keyboard is up, a strip sits right on top of it showing what's being typed in the focused
// box, so the words stay in view even when the box itself is behind the keyboard or scrolled away.
// Touch screens only. Passwords are shown as dots. A box can opt out with data-no-preview (the chat's
// message box already sits on the keyboard).

const SKIP_TYPES = new Set(['checkbox', 'radio', 'range', 'color', 'file', 'hidden', 'button', 'submit', 'reset', 'image',
  'date', 'time', 'datetime-local', 'month', 'week']);

function isTextField(el) {
  if (!el || el.closest?.('[data-no-preview]')) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return !el.readOnly && !el.disabled;
  if (el.tagName === 'INPUT') return !SKIP_TYPES.has((el.type || 'text').toLowerCase()) && !el.readOnly && !el.disabled;
  return false;
}

function labelOf(el) {
  const aria = el.getAttribute('aria-label');
  if (aria) return aria;
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const t = by.split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(' ');
    if (t) return t;
  }
  const lab = el.labels?.[0]?.textContent?.trim();
  if (lab) return lab;
  return el.getAttribute('placeholder') || el.getAttribute('name') || 'Typing';
}

function read(el) {
  if (el.isContentEditable) return { text: el.innerText || '', caret: null };
  let text = el.value || '';
  if (el.type === 'password') text = '•'.repeat(text.length);
  let caret = null;
  try { caret = el.selectionStart; } catch { /* some input types have no selection */ }
  return { text, caret: caret == null ? text.length : caret };
}

export default function TypingPreview() {
  const [state, setState] = useState(null); // { label, text, caret, placeholder }
  const [pos, setPos] = useState(null); // px from the top of the page to the top of the keyboard
  const field = useRef(null);
  const caretEl = useRef(null);

  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return undefined;
    const vv = window.visualViewport;
    let raf = 0;

    const place = () => {
      // the bottom of what's visible: above the keyboard on iPhone (visualViewport) and on Android (resized window)
      setPos(vv ? vv.offsetTop + vv.height : window.innerHeight);
    };
    const refresh = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = field.current;
        if (!el || document.activeElement !== el) { field.current = null; setState(null); return; }
        const { text, caret } = read(el);
        setState({ label: labelOf(el), text, caret, placeholder: el.getAttribute('placeholder') || '' });
        place();
      });
    };
    const onFocusIn = (e) => {
      const el = e.target;
      field.current = isTextField(el) ? el : null;
      refresh();
    };
    const onFocusOut = () => {
      // focus may be moving to another box; check on the next frame
      setTimeout(() => { if (!isTextField(document.activeElement)) { field.current = null; setState(null); } }, 0);
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('input', refresh, true);
    document.addEventListener('selectionchange', refresh);
    document.addEventListener('keyup', refresh, true);
    vv?.addEventListener('resize', place);
    vv?.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    if (isTextField(document.activeElement)) { field.current = document.activeElement; refresh(); }
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('input', refresh, true);
      document.removeEventListener('selectionchange', refresh);
      document.removeEventListener('keyup', refresh, true);
      vv?.removeEventListener('resize', place);
      vv?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, []);

  // keep the caret in view as the text grows
  useEffect(() => { caretEl.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [state?.text, state?.caret]);

  if (!state || pos == null) return null;
  const { label, text, caret } = state;
  return (
    <div className="type-peek" style={{ top: pos }} aria-hidden="true"
      // tapping the strip must not take the focus (and the keyboard) away from the box
      onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
      <span className="type-peek-l">{label}</span>
      <div className="type-peek-t">
        {text ? (
          caret == null ? <>{text}<i ref={caretEl} className="type-peek-c" /></> : (
            <>{text.slice(0, caret)}<i ref={caretEl} className="type-peek-c" />{text.slice(caret)}</>
          )
        ) : (
          <><i ref={caretEl} className="type-peek-c" /><span className="type-peek-ph">{state.placeholder || 'Start typing…'}</span></>
        )}
      </div>
    </div>
  );
}
