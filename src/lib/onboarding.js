'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { fb } from '@/lib/firebase';

// On a phone, signed out, opening the app lands on /welcome first (then /onboarding, or straight to sign in).
// Once they've moved on from it, it isn't shown again until the app is next opened or they sign out (kept for this tab/session only),
// so going back or switching between Sign in and Create account doesn't bring it back.
export const WELCOMED = 'std_welcomed';
export const LOGIN = '/';
export const SIGNUP = '/?auth=signup';
export const WIDE = 1024; // from here up the sign-in page has its desk panel, so no welcome screen

export function markWelcomed() {
  try { sessionStorage.setItem(WELCOMED, '1'); } catch { /* private mode: they'll just see it again */ }
}

// Signing out starts the app over: on a phone the welcome screen comes first again, not the sign-in page
export function forgetWelcomed() {
  try { sessionStorage.removeItem(WELCOMED); } catch { /* private mode: nothing was kept */ }
}

// For the home page, once it knows nobody is signed in: should this visit start at /welcome?
// Not on wide screens, not twice in one opening, and not for links that carry something (a shared list, a reset).
export function needsWelcome() {
  if (window.innerWidth >= WIDE || window.location.search) return false;
  try { return !sessionStorage.getItem(WELCOMED); } catch { return false; }
}

// The welcome and onboarding screens are for signed-out phones only: a wide screen goes to the sign-in page, and a
// signed-in user (Firebase keeps the session in the browser) goes on to the app. Shows straight away on a phone,
// since Firebase can take a moment to answer.
export function useOnboardingGuard() {
  const router = useRouter();
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (window.innerWidth >= WIDE) { router.replace(LOGIN); return undefined; }
    setOk(true);
    const f = fb();
    if (!f) return undefined;
    return onAuthStateChanged(f.auth, (u) => {
      if (u) { markWelcomed(); router.replace(LOGIN); }
    });
  }, [router]);
  return ok;
}
