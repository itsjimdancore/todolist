'use client';
import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { appUrl } from '@/lib/appUrl';
import { fb, friendlyError } from '@/lib/firebase';
import { Alert, AuthBadge, AuthShell, Icon, PasswordInput, Spinner, Strength } from './AuthShell';

const NARROW = '(max-width: 1023px)';
const RESEND_WAIT = 30; // seconds before "Resend email" works again

// Good morning / afternoon / evening, by the clock on this device
const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

// Sign in, create an account, forgot password → check your email. Each is its own step.
export default function Login() {
  // ?auth=forgot or ?auth=signup opens that step (the onboarding's last slide goes to /signup → /?auth=signup)
  const [view, setView] = useState(() => {
    const a = new URLSearchParams(window.location.search).get('auth');
    return a === 'forgot' || a === 'signup' ? a : 'signin';
  });
  const [moved, setMoved] = useState(false); // after the first step change, focus the new step's first box
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(null); // null | 'email' | 'google'
  const [msg, setMsg] = useState(null); // { kind: 'err' | 'ok', text, action?, field? } (field: the box the error is about)
  // below 1024px the page is the phone layout (globals.css): a few words differ there ("Log in", "Enter your email")
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const m = window.matchMedia(NARROW);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  const [wait, setWait] = useState(0); // resend countdown
  const invited = new URLSearchParams(window.location.search).has('list');

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  function go(next) {
    setView(next);
    setMoved(true);
    setMsg(null);
    if (next !== 'signin' && next !== 'signup') setPassword('');
  }

  // After resetting the password from the email, come back to the app (Vercel, or localhost when
  // testing) on the same list (?list=…). The reset page itself is /auth/action, see README step 10.
  const continueUrl = () => {
    const q = new URLSearchParams(window.location.search);
    q.delete('auth');
    const s = q.toString();
    return { url: appUrl(`/${s ? `?${s}` : ''}`) };
  };

  async function submit(e) {
    e.preventDefault();
    const { auth } = fb();
    setBusy('email');
    setMsg(null);
    try {
      if (view === 'signin') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) await updateProfile(user, { displayName: name.trim() });
      }
    } catch (err) {
      const wrong = ['auth/invalid-credential', 'auth/wrong-password'].includes(err?.code);
      const taken = err?.code === 'auth/email-already-in-use';
      const field = ['auth/invalid-email', 'auth/user-not-found', 'auth/email-already-in-use'].includes(err?.code) ? 'email'
        : err?.code === 'auth/weak-password' ? 'password' : null;
      setMsg({
        kind: 'err',
        field,
        text: friendlyError(err),
        action: wrong ? { label: 'Reset your password', onClick: () => go('forgot') }
          : taken ? { label: 'Sign in instead', onClick: () => go('signin') } : null,
      });
    }
    setBusy(null);
  }

  async function sendReset(e) {
    e?.preventDefault();
    const { auth } = fb();
    setBusy('email');
    setMsg(null);
    try {
      await sendPasswordResetEmail(auth, email.trim(), continueUrl()).catch(() => sendPasswordResetEmail(auth, email.trim()));
      setWait(RESEND_WAIT);
      if (view === 'sent') setMsg({ kind: 'ok', text: 'Sent again. It can take a minute to arrive.' });
      else go('sent');
    } catch (err) {
      setMsg({ kind: 'err', text: friendlyError(err) });
    }
    setBusy(null);
  }

  async function google() {
    setBusy('google');
    setMsg(null);
    try {
      await signInWithPopup(fb().auth, new GoogleAuthProvider());
    } catch (err) {
      setMsg({ kind: 'err', text: friendlyError(err) });
    }
    setBusy(null);
  }

  // an error about one box: under that box on phones (wide screens show it in the alert above the button)
  const fieldErr = (f) => msg?.kind === 'err' && msg.field === f && (
    <p className="field-err auth-narrow" id={`${f}-err`}>
      {msg.text}{msg.action && <> <button type="button" className="link" onClick={msg.action.onClick}>{msg.action.label}</button></>}
    </p>
  );
  // the general error, above the button (on phones only when it isn't about one box)
  const alert = msg && (
    <div className={msg.field ? 'auth-wide' : undefined}><Alert kind={msg.kind} action={msg.action}>{msg.text}</Alert></div>
  );
  const bad = (f) => msg?.kind === 'err' && msg.field === f;

  const emailBox = (focus) => (
    <div className="field">
      <label htmlFor="email">Email</label>
      <div className="inp">
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          autoComplete="email" inputMode="email" placeholder={narrow ? 'Enter your email' : 'you@example.com'} autoFocus={focus}
          aria-invalid={bad('email') || undefined} aria-describedby={bad('email') ? 'email-err' : undefined} />
        <Mail className="inp-ico" size={18} aria-hidden="true" />
      </div>
      {fieldErr('email')}
    </div>
  );
  const emailField = emailBox(moved);

  const googleButton = (
    <>
      <button className="btn block google" type="button" onClick={google} disabled={!!busy}>
        {busy === 'google' ? <Spinner /> : (
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
            <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
            <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
          </svg>
        )}
        Continue with Google
      </button>
      <div className="or"><span><span className="auth-wide">or continue with email</span><span className="auth-narrow">or</span></span></div>
    </>
  );

  // Sign in / Create account, side by side at the top of the card
  const tabs = (
    <div className="auth-tabs" role="tablist" aria-label="Sign in or create an account">
      <button type="button" role="tab" aria-selected={view === 'signin'} onClick={() => view !== 'signin' && go('signin')}>Sign in</button>
      <button type="button" role="tab" aria-selected={view === 'signup'} onClick={() => view !== 'signup' && go('signup')}>Create account</button>
      <span className={view === 'signup' ? 'auth-tabs-on right' : 'auth-tabs-on'} aria-hidden="true" />
    </div>
  );

  const inviteNote = invited && (
    <div className="auth-invite">
      <Icon name="mail" size={16} />
      <span>You were invited to a list. Use the email address it was shared with.</span>
    </div>
  );

  return (
    <AuthShell>
      {(view === 'signin' || view === 'signup') && tabs}
      <div className="auth-view" key={view}>
        {view === 'signin' && (
          <>
            <div className="auth-title">
              <h1><span className="auth-wide">{greeting()}</span><span className="auth-narrow">Welcome back.</span></h1>
              <p><span className="auth-wide">Sign in to pick up where you both left off.</span><span className="auth-narrow">pick up where you left off</span></p>
            </div>
            {inviteNote}
            {googleButton}
            <form className="auth-form" onSubmit={submit}>
              {emailField}
              <div className="field">
                <div className="field-top">
                  <label htmlFor="password">Password</label>
                  <button type="button" className="link auth-wide" onClick={() => go('forgot')}>Forgot password?</button>
                </div>
                <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password"
                  placeholder={narrow ? 'Enter your password' : undefined} describedBy={bad('password') ? 'password-err' : undefined}
                  invalid={msg?.kind === 'err' && (!msg.field || msg.field === 'password')} />
                {fieldErr('password')}
                <button type="button" className="link auth-forgot auth-narrow" onClick={() => go('forgot')}>Forgot password?</button>
              </div>
              {alert}
              <button className="btn primary block" type="submit" disabled={!!busy}>
                {busy === 'email' ? <><Spinner />{narrow ? 'Logging in…' : 'Signing in…'}</> : narrow ? 'Log in' : 'Sign in'}
              </button>
            </form>
            <p className="auth-alt auth-narrow">
              Don&apos;t have an account? <button type="button" className="link" onClick={() => go('signup')}>Sign up</button>
            </p>
          </>
        )}

        {view === 'signup' && (
          <>
            <div className="auth-title">
              <h1><span className="auth-wide">Make your shared space</span><span className="auth-narrow">A fresh page.</span></h1>
              <p><span className="auth-wide">Start a list, a notebook or a letter, and share it in seconds.</span><span className="auth-narrow">for the plans you share</span></p>
            </div>
            {inviteNote}
            {googleButton}
            <form className="auth-form" onSubmit={submit}>
              <div className="field">
                <label htmlFor="name">{narrow ? 'Name' : 'Full name'}</label>
                <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name"
                  placeholder={narrow ? 'Enter your name' : 'e.g. Joseph Ndirangu'} autoFocus={moved} />
              </div>
              {emailBox(false)}
              <div className="field">
                <label htmlFor="password">Password</label>
                <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password"
                  placeholder={narrow ? 'Create a password' : undefined} invalid={bad('password')}
                  describedBy={bad('password') ? 'password-err' : undefined} />
                {fieldErr('password')}
                <Strength password={password} />
              </div>
              {alert}
              <button className="btn primary block" type="submit" disabled={!!busy}>
                {busy === 'email' ? <><Spinner />Creating account…</> : 'Create account'}
              </button>
            </form>
            <p className="auth-alt auth-narrow">
              Already have an account? <button type="button" className="link" onClick={() => go('signin')}>Log in</button>
            </p>
          </>
        )}

        {view === 'forgot' && (
          <>
            <button type="button" className="auth-back" onClick={() => go('signin')}>
              <Icon name="back" size={16} />Back to sign in
            </button>
            <AuthBadge icon="key" />
            <div className="auth-title">
              <h1>Forgot your password?</h1>
              <p>No problem. Enter the email you sign in with and we&apos;ll send you a link to choose a new one.</p>
            </div>
            <form className="auth-form" onSubmit={sendReset}>
              {emailField}
              {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
              <button className="btn primary block" type="submit" disabled={!!busy}>
                {busy ? <><Spinner />Sending…</> : 'Send reset link'}
              </button>
            </form>
          </>
        )}

        {view === 'sent' && (
          <>
            <AuthBadge icon="mail" tone="ok" />
            <div className="auth-title">
              <h1>Check your email</h1>
              <p>
                If an account uses <b className="auth-email">{email.trim()}</b>, a link to reset your password is on its way.
                It expires in 1 hour.
              </p>
            </div>
            <ul className="auth-tips">
              <li>Can&apos;t find it? Look in your spam or promotions folder.</li>
              <li>The link opens a page where you choose a new password, then signs you straight in.</li>
            </ul>
            {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
            <button className="btn primary block" type="button" onClick={() => go('signin')}>Back to sign in</button>
            <p className="auth-alt">
              Didn&apos;t get it?{' '}
              <button type="button" className="link" onClick={() => sendReset()} disabled={!!busy || wait > 0}>
                {wait > 0 ? `Resend in ${wait}s` : busy ? 'Sending…' : 'Resend email'}
              </button>
              {' · '}
              <button type="button" className="link" onClick={() => go('forgot')}>Use a different email</button>
            </p>
          </>
        )}
      </div>
    </AuthShell>
  );
}
