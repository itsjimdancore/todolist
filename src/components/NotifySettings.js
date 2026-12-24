'use client';
import { useEffect, useRef, useState } from 'react';
import { IN_APP_NOTICES, NOTIFY_GROUPS, PARTNER_NOTICES } from '@/lib/activityText';
import { saveNotifyPref, watchNotifyPrefs } from '@/lib/data';
import { friendlyError } from '@/lib/firebase';
import { sendTestPush } from '@/lib/push';
import { setAlarmSound, useAlarmSound } from '@/lib/useAlarms';
import { useTone } from './CallScreen';
import { BLOCKED_HELP, usePush } from './DevicePush';
import { useToast } from './Toast';
import SheetGrab from './SheetGrab';

// "Also while I'm using the app": kept where the service worker can read it (it decides what to show).
// On unless it was turned off ('0').
const PREF = '/__prefs/while-open';
async function readWhileOpen() {
  try {
    const r = await (await caches.open('todo-prefs')).match(PREF);
    return !r || (await r.text()) !== '0';
  } catch {
    return true;
  }
}
async function saveWhileOpen(on) {
  try { await (await caches.open('todo-prefs')).put(PREF, new Response(on ? '1' : '0')); } catch {}
}

function Switch({ on, onChange, disabled, label }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} className={on ? 'sw on' : 'sw'} disabled={disabled}
      onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}

// tapping anywhere on the row flips its switch (easier on a phone than hitting the switch itself)
function Row({ title, hint, children }) {
  return (
    <div className="ns-row can-tap" onClick={(e) => {
      if (!e.target.closest('button, a, input')) e.currentTarget.querySelector('.sw:not(:disabled)')?.click();
    }}>
      <div className="ns-t"><b>{title}</b>{hint && <span>{hint}</span>}</div>
      {children}
    </div>
  );
}

const NOTES = {
  'ios-needs-home-screen': 'On iPhone and iPad, tap Share → Add to Home Screen, then open the app from there to turn these on.',
  blocked: BLOCKED_HELP,
  unsupported: "This browser can't show device notifications. Try Chrome, Edge, Firefox or Safari.",
  'not-set-up': "Device notifications aren't set up for this app yet.",
};

// Notification settings: device notifications on or off for this device, when they show, and what about.
// page: a page of its own under Notifications (?view=notifications&page=settings), with ‹ Notifications to go back;
// otherwise a dialog.
export default function NotifySettings({ user, onClose, page = false }) {
  const toast = useToast();
  const push = usePush(user);
  const [prefs, setPrefs] = useState(null);
  const [whileOpen, setWhileOpen] = useState(true);
  const [testing, setTesting] = useState(false);
  const box = useRef(null);
  const alarmSound = useAlarmSound();
  // "Try it": the alarm sound, until Stop (or the window closes)
  const [trying, setTrying] = useState(false);
  useTone(trying && alarmSound, 'alarm');

  useEffect(() => watchNotifyPrefs(user.uid, setPrefs), [user.uid]);
  useEffect(() => { readWhileOpen().then(setWhileOpen); }, []);
  useEffect(() => {
    if (page) return undefined;
    const key = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    box.current?.focus();
    return () => document.removeEventListener('keydown', key);
  }, [onClose, page]);

  const deviceOn = push.state === 'on';
  const canToggle = push.state === 'on' || push.state === 'off';
  const note = NOTES[push.state];

  async function test() {
    setTesting(true);
    try {
      const sent = await sendTestPush(user);
      toast(`Test sent to ${sent} device${sent === 1 ? '' : 's'}. Check your notification bar.`);
    } catch (e) {
      toast(e.message, 'err');
    }
    setTesting(false);
  }

  const setGroup = (key, on) => {
    setPrefs((p) => ({ ...p, [key]: on }));
    saveNotifyPref(user.uid, key, on).catch((e) => toast(`Not saved: ${friendlyError(e)}`, 'err'));
  };

  const sections = (
    <>
          <section className="ns-sec">
            <h3>This device</h3>
            <Row title="Device notifications"
              hint="Show them in the notification bar on this phone or computer, in the browser or the installed app, even when it's closed.">
              <Switch on={deviceOn} disabled={!canToggle || push.busy} label="Device notifications on this device"
                onChange={(v) => (v ? push.on() : push.off())} />
            </Row>
            {note && <p className="push-note">{note}</p>}
            {deviceOn && (
              <div className="ns-test">
                <button type="button" className="btn" onClick={test} disabled={testing}>{testing ? 'Sending…' : 'Send a test notification'}</button>
                <span>Notifications come from other people&apos;s changes and from what&apos;s due, so this is the way to try it right away.</span>
              </div>
            )}
            <Row title="Alarm sound"
              hint="Task alarms ring with an alarm-clock sound and vibration until you snooze or stop them. Off: they still pop up, silently.">
              {alarmSound && (
                <button type="button" className="btn ns-try" onClick={() => setTrying((v) => !v)} aria-pressed={trying}>
                  {trying ? 'Stop' : 'Try it'}
                </button>
              )}
              <Switch on={alarmSound} label="Alarm sound on this device" onChange={(v) => { setAlarmSound(v); if (!v) setTrying(false); }} />
            </Row>
            <Row title="Also while I'm using the app" hint="On: they show every time, even while you're looking at the app. Off: just a pop-up inside the app while it's open.">
              <Switch on={whileOpen} disabled={!deviceOn} label="Also while I'm using the app"
                onChange={(v) => { setWhileOpen(v); saveWhileOpen(v); }} />
            </Row>
          </section>

          <section className="ns-sec">
            <h3>Notify me about</h3>
            <p className="ns-sub">For every device you&apos;ve turned on. Everything still shows here on the Notifications page.</p>
            {NOTIFY_GROUPS.map((g) => (
              <Row key={g.key} title={g.label} hint={g.hint}>
                <Switch on={prefs ? prefs[g.key] !== false : true} disabled={!prefs} label={g.label} onChange={(v) => setGroup(g.key, v)} />
              </Row>
            ))}
          </section>

          <section className="ns-sec">
            <h3>Your partner</h3>
            <p className="ns-sub">A pop-up while you&apos;re using the app, in the bell, and on every device you&apos;ve turned on.</p>
            {PARTNER_NOTICES.map((g) => (
              <Row key={g.key} title={g.label} hint={g.hint}>
                <Switch on={prefs ? prefs[g.key] !== false : true} disabled={!prefs} label={g.label} onChange={(v) => setGroup(g.key, v)} />
              </Row>
            ))}
          </section>

          <section className="ns-sec">
            <h3>In the app</h3>
            <p className="ns-sub">Notices that pop up while you&apos;re using the app, on every device.</p>
            {IN_APP_NOTICES.map((g) => (
              <Row key={g.key} title={g.label} hint={g.hint}>
                <Switch on={prefs ? prefs[g.key] !== false : true} disabled={!prefs} label={g.label} onChange={(v) => setGroup(g.key, v)} />
              </Row>
            ))}
          </section>
    </>
  );

  if (page) {
    return (
      <SettingsPage onClose={onClose} prefs={prefs} setGroup={setGroup} push={push} deviceOn={deviceOn} canToggle={canToggle} note={note}
        test={test} testing={testing} alarmSound={alarmSound} trying={trying} setTrying={setTrying}
        whileOpen={whileOpen} setWhileOpen={setWhileOpen} />
    );
  }

  return (
    <div className="scrim ns-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal ns-modal" role="dialog" aria-modal="true" aria-labelledby="ns-h" ref={box} tabIndex={-1}>
        <SheetGrab onClose={onClose} media="(max-width: 560px)" label="settings" />
        <div className="m-h">
          <h2 id="ns-h">Notification settings</h2>
          <button className="ic" type="button" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="m-b">{sections}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The page (?view=notifications&page=settings), laid out like a product's settings: on wide screens a menu of the
// sections beside them (it follows as you scroll); on phones the sections stack as grouped lists, like a phone's
// own settings. On top, whether this device gets notifications, with the one thing to do about it.
// ---------------------------------------------------------------------------
const PAGE_SECTIONS = [
  { id: 'ns-device', label: 'This device', desc: 'Only for this phone or computer. Each device is set up on its own.' },
  { id: 'ns-lists', label: 'Lists and tasks', desc: 'Sent to every device you have turned on. Everything still shows on the Notifications page.', groups: NOTIFY_GROUPS },
  { id: 'ns-partner', label: 'Your partner', desc: "A pop-up while you're using the app, in the bell, and on every device you have turned on.", groups: PARTNER_NOTICES },
  { id: 'ns-app', label: 'In the app', desc: "Notices that pop up while you're using the app, on every device.", groups: IN_APP_NOTICES },
];

function SettingsPage({ onClose, prefs, setGroup, push, deviceOn, canToggle, note, test, testing, alarmSound, trying, setTrying, whileOpen, setWhileOpen }) {
  const body = useRef(null);
  const [active, setActive] = useState(PAGE_SECTIONS[0].id);
  const isOn = (k) => (prefs ? prefs[k] !== false : true);
  const onCount = (g) => g.filter((x) => isOn(x.key)).length;

  // the menu follows the section in view
  useEffect(() => {
    const root = body.current;
    if (!root || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (seen) setActive(seen.target.id);
    }, { root, rootMargin: '0px 0px -60% 0px' });
    PAGE_SECTIONS.forEach((s) => { const el = document.getElementById(s.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);
  const go = (e, id) => {
    e.preventDefault();
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const status = deviceOn
    ? { title: 'Notifications are on for this device', text: 'They show in its notification bar, even when the app is closed.' }
    : { title: 'Notifications are off for this device', text: note || 'Turn them on to hear about changes even when the app is closed.' };

  return (
    <div className="ntp nsx">
      <header className="nsx-head">
        <button type="button" className="back-link" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
          <span>Notifications</span>
        </button>
        <h1>Notification settings</h1>
        <p>Choose what reaches you, and where.</p>
      </header>

      <div className="page-body nsx-body" ref={body}>
        <div className="nsx-wrap">
          <nav className="nsx-nav" aria-label="Settings sections">
            {PAGE_SECTIONS.map((s) => (
              <a key={s.id} href={`#${s.id}`} className={active === s.id ? 'on' : ''} aria-current={active === s.id ? 'true' : undefined}
                onClick={(e) => go(e, s.id)}>
                {s.label}
                {s.groups && <span>{onCount(s.groups)}/{s.groups.length}</span>}
              </a>
            ))}
          </nav>

          <div className="nsx-main">
            <div className={deviceOn ? 'nsx-status on' : 'nsx-status'} role="status">
              <span className="nsx-status-ic" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />{!deviceOn && <path d="M3 3l18 18" />}</svg>
              </span>
              <div className="nsx-status-t"><b>{status.title}</b><span>{status.text}</span></div>
              {deviceOn ? (
                <button type="button" className="btn" onClick={test} disabled={testing}>{testing ? 'Sending…' : 'Send a test'}</button>
              ) : canToggle ? (
                <button type="button" className="btn primary" onClick={() => push.on()} disabled={push.busy}>Turn on</button>
              ) : null}
            </div>

            {PAGE_SECTIONS.map((s) => (
              <section key={s.id} id={s.id} className="nsx-sec" aria-labelledby={`${s.id}-h`}>
                <div className="nsx-sec-h">
                  <div>
                    <h2 id={`${s.id}-h`}>{s.label}</h2>
                    <p>{s.desc}</p>
                  </div>
                  {s.groups && prefs && (
                    <button type="button" className="nsx-all" onClick={() => {
                      const to = onCount(s.groups) < s.groups.length;
                      s.groups.forEach((g) => isOn(g.key) !== to && setGroup(g.key, to));
                    }}>
                      {onCount(s.groups) < s.groups.length ? 'Turn all on' : 'Turn all off'}
                    </button>
                  )}
                </div>
                <div className="nsx-card">
                  {s.groups ? s.groups.map((g) => (
                    <Row key={g.key} title={g.label} hint={g.hint}>
                      <Switch on={isOn(g.key)} disabled={!prefs} label={g.label} onChange={(v) => setGroup(g.key, v)} />
                    </Row>
                  )) : (
                    <>
                      <Row title="Device notifications"
                        hint="Show them in the notification bar on this phone or computer, in the browser or the installed app, even when it's closed.">
                        <Switch on={deviceOn} disabled={!canToggle || push.busy} label="Device notifications on this device"
                          onChange={(v) => (v ? push.on() : push.off())} />
                      </Row>
                      <Row title="Also while I'm using the app" hint="On: they show every time, even while you're looking at the app. Off: just a pop-up inside the app while it's open.">
                        <Switch on={whileOpen} disabled={!deviceOn} label="Also while I'm using the app"
                          onChange={(v) => { setWhileOpen(v); saveWhileOpen(v); }} />
                      </Row>
                      <Row title="Alarm sound"
                        hint="Task alarms ring with an alarm-clock sound and vibration until you snooze or stop them. Off: they still pop up, silently.">
                        {alarmSound && (
                          <button type="button" className="btn ns-try" onClick={() => setTrying((v) => !v)} aria-pressed={trying}>
                            {trying ? 'Stop' : 'Try it'}
                          </button>
                        )}
                        <Switch on={alarmSound} label="Alarm sound on this device" onChange={(v) => { setAlarmSound(v); if (!v) setTrying(false); }} />
                      </Row>
                    </>
                  )}
                </div>
                <p className="nsx-foot">{s.desc}</p>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
