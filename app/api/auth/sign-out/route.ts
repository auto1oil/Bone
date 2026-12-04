// POST /api/auth/sign-out — end the sign-in from the server's side.
//
// The browser's own sign-out can stall or fail; this one can't be argued
// with. It ends the session and expires every Supabase cookie on the reply,
// whatever state the page's JavaScript is in.

import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try { await createClient().auth.signOut({ scope: 'local' }); } catch { /* the cookies go either way */ }
  const res = NextResponse.json({ ok: true });
  for (const c of cookies().getAll()) {
    if (c.name.startsWith('sb-')) res.cookies.set(c.name, '', { path: '/', maxAge: 0 });
  }
  return res;
}
