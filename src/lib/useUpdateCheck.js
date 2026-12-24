'use client';
// Notices when a newer version of the app has gone live while this one stays open
// (an installed app left in the background, a window that's never closed). The device notification about it
// comes from the server (lib/dueCheck.js), so it arrives with the app closed too.
import { useEffect, useState } from 'react';

const RUNNING = process.env.NEXT_PUBLIC_BUILD_ID;
const EVERY_MS = 15 * 60 * 1000;

async function liveVersion() {
  try {
    const res = await fetch('/api/version', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()).id || null;
  } catch {
    return null; // offline: try again later
  }
}

export default function useUpdateCheck() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!RUNNING || ready) return;
    let stop = false;
    async function check() {
      const id = await liveVersion();
      if (stop || !id || id === RUNNING) return;
      setReady(true);
    }
    const onShow = () => document.visibilityState === 'visible' && check();
    const timer = setInterval(check, EVERY_MS);
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', check);
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', check);
    };
  }, [ready]);

  return ready;
}
