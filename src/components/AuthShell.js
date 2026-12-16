'use client';
import { useState } from 'react';
import { LoaderIcon } from 'lucide-react';
import Emblem from './Emblem';

// Every auth screen (sign in, sign up, forgot password, the emailed reset link): on wide screens a brand panel on the
// left, the form on the right. The panel is a shared desk you can play with: real things from the app (a notebook
// page, a shared list, a sealed love letter, a chat) that settle in once on load, lift when you point at them, and
// tick when you tap them. Ticking the last task on the list makes the chat answer, as it would live.
// Phones get just the form (and, on a first visit, the welcome and onboarding screens, which reuse the desk's pieces).
const NOTE = ['Book the table', 'Ask about the cake', 'Pick a playlist'];
export const TRIP = ['Book the cabin', 'Rent a car', 'Plan the hike route'];
const flipAt = (xs, i) => xs.map((x, j) => (j === i ? !x : x));

// the desk's pieces: decoration (kept out of the tab order); `onTick` makes their boxes tappable
export function DeskNote({ ticks = [true, false, false], onTick, className = '' }) {
  return (
    <div className={`desk-o desk-note ${className}`}>
      <span className="desk-note-date">Sat, 20 Dec</span>
      <b>Brunch plan</b>
      {NOTE.map((x, i) => (
        <button key={x} type="button" tabIndex={-1} className={ticks[i] ? 'desk-tap on' : 'desk-tap'} onClick={() => onTick?.(i)}>
          {ticks[i] ? '☑' : '☐'} {x}
        </button>
      ))}
    </div>
  );
}

export function DeskList({ done = [true, true, false], onTick, className = '', children }) {
  const n = done.filter(Boolean).length;
  return (
    <div className={`desk-o desk-list ${className}`}>
      <div className="desk-list-h">
        <b>Weekend trip</b>
        <span className="desk-avs"><i style={{ background: '#6a4bc4' }}>K</i><i style={{ background: '#b4531e' }}>M</i></span>
      </div>
      <div className="desk-bar"><span style={{ width: `${(n / TRIP.length) * 100}%` }} /></div>
      {TRIP.map((x, i) => (
        <button key={x} type="button" tabIndex={-1} className={done[i] ? 'desk-row done' : 'desk-row'} onClick={() => onTick?.(i)}>
          <span>{done[i] && <Tick />}</span>{x}
        </button>
      ))}
      {children}
    </div>
  );
}

export function DeskLetter({ className = '' }) {
  return (
    <div className={`desk-o desk-letter ${className}`}>
      <span className="desk-paper">I love planning<br />everything with you.</span>
      <span className="desk-env">
        <span className="desk-letter-to">For you</span>
        <span className="desk-seal">♥</span>
      </span>
    </div>
  );
}

export function DeskChat({ answered = false, className = '' }) {
  return (
    <div className={`desk-o desk-chat ${className}`}>
      <span className="desk-bub them">Did you add the cabin?</span>
      <span className="desk-typing"><i /><i /><i /></span>
      <span className="desk-bub me late">Done, and ticked it ✓</span>
      {answered && <span className="desk-bub them pop">That&apos;s the whole trip sorted 🎉</span>}
    </div>
  );
}

export function AuthShell({ children }) {
  const [note, setNote] = useState([true, false, false]);
  const [trip, setTrip] = useState([true, true, false]);
  const allDone = trip.every(Boolean);
  return (
    <div className="auth-split">
      <aside className="auth-brand">
        <div className="auth-logo"><Emblem size={30} />Shared To-Do</div>

        <div className="auth-pitch">
          <h2>The lists, letters and plans you share.</h2>
          <p>Lists, notebooks, love letters and a private chat, with the people you choose. Everything updates live, on every device.</p>
        </div>

        {/* the desk: decoration you can play with (not needed to use the app, so kept out of the tab order) */}
        <div className="desk" aria-hidden="true">
          <DeskNote ticks={note} onTick={(i) => setNote((xs) => flipAt(xs, i))} />
          <DeskList done={trip} onTick={(i) => setTrip((xs) => flipAt(xs, i))}>
            {/* hangs under the list, pointing up at what is left to tick */}
            {!allDone && (
              <span className="desk-hint">
                <svg width="46" height="30" viewBox="0 0 46 30" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <path d="M2 26C14 26 30 20 40 6" /><path d="m33 7 7-1 1 7" />
                </svg>
                go on, tick one
              </span>
            )}
          </DeskList>
          <DeskLetter />
          <DeskChat answered={allDone} />
        </div>

        <p className="auth-private"><Icon name="lock" size={15} />Private by default. Only the people you share with can see a thing.</p>
      </aside>

      <main className="auth-main">
        {/* phones: the wordmark, two-tone */}
        <div className="auth-mobile-brand"><Emblem size={32} /><span><span className="wm-a">Shared</span> To-Do</span></div>
        <div className="auth-card">{children}</div>
      </main>
    </div>
  );
}

function Tick() {
  return (
    <span className="tick" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
    </span>
  );
}

const ICONS = {
  key: <><circle cx="7.5" cy="15.5" r="4.5" /><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14.5 8.5l2 2" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  back: <path d="M19 12H5M11 18l-6-6 6-6" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4" /><path d="m2 2 20 20M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
};

export function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

// The round icon above a step's title (key for "forgot", envelope for "check your email", …)
export function AuthBadge({ icon, tone = 'accent' }) {
  return <span className={`auth-badge ${tone}`}><Icon name={icon} size={24} /></span>;
}

// Error or success message under a form, with an optional action ("Reset your password")
export function Alert({ kind = 'err', children, action }) {
  return (
    <div className={`alert ${kind}`} role={kind === 'err' ? 'alert' : 'status'}>
      <Icon name={kind === 'err' ? 'alert' : 'check'} size={16} />
      <div>
        {children}
        {action && <> <button type="button" className="link" onClick={action.onClick}>{action.label}</button></>}
      </div>
    </div>
  );
}

// Password box with a show/hide eye
export function PasswordInput({ id, value, onChange, autoComplete, autoFocus, invalid, placeholder, describedBy }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input id={id} type={show ? 'text' : 'password'} required minLength={6} value={value} autoComplete={autoComplete}
        autoFocus={autoFocus} placeholder={placeholder} aria-invalid={invalid || undefined} aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="pw-toggle" onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} title={show ? 'Hide password' : 'Show password'}>
        <Icon name={show ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}

// 0 = too short … 4 = strong
export function passwordScore(pw) {
  if (pw.length < 6) return 0;
  let s = 1;
  if (pw.length >= 10) s++;
  if (/[a-z]/i.test(pw) && /\d/.test(pw)) s++;
  if (/[^a-z0-9]/i.test(pw) || (/[a-z]/.test(pw) && /[A-Z]/.test(pw))) s++;
  return Math.min(s, 4);
}

const LEVELS = ['At least 6 characters', 'Weak', 'Fair', 'Good', 'Strong'];

export function Strength({ password }) {
  const score = passwordScore(password);
  return (
    <div className="strength" data-level={password ? score : 0} aria-live="polite">
      <div className="strength-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => <span key={i} className={password && i <= Math.max(score, 1) ? 'on' : ''} />)}
      </div>
      <span>{password ? (score ? LEVELS[score] : 'Too short') : LEVELS[0]}</span>
    </div>
  );
}

// In buttons the text beside it says what's happening, so the icon itself is hidden from screen readers
export function Spinner() {
  return <LoaderIcon width={16} height={16} className="spinner" aria-hidden="true" />;
}
