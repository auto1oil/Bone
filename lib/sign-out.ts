'use client';
// Signing out, so that it always ends with the person signed out.
//
// Three things can go wrong with the browser's own sign-out: no signal, a
// session the server has already dropped, or an in-browser sign-in that has
// stalled and answers nothing at all. So it is given a moment, then the
// server is asked to end the session and expire the cookies, then whatever
// is left on this device is cleared by hand, and the trip to /login is a
// full page load that a stale screen can't answer.

import type { SupabaseClient } from '@supabase/supabase-js';

const wait = (ms: number) => new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), ms));

export async function signOutHere(supabase: SupabaseClient): Promise<void> {
  try {
    await Promise.race([
      supabase.auth.signOut({ scope: 'local' }).catch(() => null),
      wait(2500),
    ]);
  } catch { /* on to the server */ }
  try {
    await Promise.race([fetch('/api/auth/sign-out', { method: 'POST', cache: 'no-store' }).catch(() => null), wait(4000)]);
  } catch { /* cleared by hand below */ }
  try {
    for (const part of document.cookie.split(';')) {
      const name = part.split('=')[0].trim();
      if (name.startsWith('sb-')) document.cookie = `${name}=; path=/; max-age=0`;
    }
    for (const k of Object.keys(localStorage)) if (k.startsWith('sb-')) localStorage.removeItem(k);
  } catch { /* nothing left to forget */ }
  window.location.assign('/login');
}
