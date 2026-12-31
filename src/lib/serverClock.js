// The time by the server's clock, so two phones whose own clocks disagree still reach midnight together.
let offset = 0; // the server's clock minus this device's (ms)
let good = Infinity; // the round trip it was measured with: shorter is truer
let at = 0; // when it was last measured
let busy = null;
// while developing: ?at=2026-12-31T23:59:40 starts the clock at that moment
let shift = null;
function pretend() {
  if (shift !== null) return shift;
  shift = 0;
  if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
    const t = new Date(new URLSearchParams(window.location.search).get('at') || '').getTime();
    if (t) shift = t - Date.now();
  }
  return shift;
}

export const now = () => Date.now() + (pretend() || offset);

// Ask a few times and keep the answer that came back quickest. Without the network, the device's own clock is used.
export function syncClock(tries = 4) {
  busy ||= (async () => {
    let best = Infinity;
    let found = 0;
    for (let i = 0; i < tries; i += 1) {
      try {
        const sent = performance.now();
        const res = await fetch('/api/version', { cache: 'no-store' });
        const { now: server } = await res.json();
        const trip = performance.now() - sent;
        if (Number.isFinite(server) && trip < best) { best = trip; found = server + trip / 2 - Date.now(); }
      } catch { /* offline: keep what we have */ }
    }
    // a much slower answer than last time's is a worse one, unless that was long ago (clocks drift)
    if (best < Infinity && (best < good * 2 || Date.now() - at > 10 * 60 * 1000)) { offset = found; good = best; at = Date.now(); }
  })().finally(() => { busy = null; });
  return busy;
}
