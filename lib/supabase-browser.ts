'use client';
import { createBrowserClient } from '@supabase/ssr';

// Session-only auth: no Max-Age on the auth cookies, so they die with the
// browser/app and every fresh open is a fresh sign-in. The middleware and
// server client strip the lifetime the same way — all three writers must
// agree or a refresh would quietly make the login persistent again.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // A sign-in lasts thirty days on the device, so a driver isn't typing a
      // password at the pit every morning. Signing out still ends it at once.
      cookieOptions: { maxAge: 60 * 60 * 24 * 30 },
      // The auth client's default lock is the browser's (navigator.locks),
      // waited on with no time limit. A phone that froze the app while it
      // held that lock leaves it held, and every query after that waits for
      // good: nothing loads, nothing saves, sign-out does nothing. Running
      // the work without that lock can't strand the app; the server
      // refreshes the session on every page anyway.
      auth: { lock: async <R,>(_name: string, _acquireTimeout: number, fn: () => Promise<R>): Promise<R> => fn() },
    }
  );
}
