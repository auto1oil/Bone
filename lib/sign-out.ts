'use client';
// Signing out, so that it always ends with the person signed out.
//
// Supabase's default sign-out tells the server to end the session first and
// only then forgets it on the phone; with no signal at a pit, or a session
// the server has already dropped, that can fail and leave the person signed
// in. So a failed sign-out falls back to forgetting the session on this
// device, and the trip to /login is a full page load, which the installed
// app can't answer from a stale screen.

import type { SupabaseClient } from '@supabase/supabase-js';

export async function signOutHere(supabase: SupabaseClient): Promise<void> {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: 'local' });
  } catch {
    try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* nothing left to forget */ }
  }
  window.location.assign('/login');
}
