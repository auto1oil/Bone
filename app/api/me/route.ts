// GET /api/me — who is signed in, as the server sees it.
//
// The screens decide what to show from this, not from the browser's own
// Supabase client. On a phone whose in-browser sign-in has stalled, that
// client answers nothing, and a screen that reads "no answer" as "not crew"
// shows a driver the office's form. The server reads the same cookie it
// guards every page with, so its answer is the one the layout must follow.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: 'not signed in' }, { status: 401 });
  const { data: profile } = await supabase
    .from('profiles').select('id, role, full_name, email, hauler_id').eq('id', user.id).maybeSingle();
  if (!profile) return NextResponse.json({ ok: false, error: 'no profile' }, { status: 403 });
  return NextResponse.json({
    ok: true,
    me: { id: profile.id, role: profile.role, full_name: profile.full_name, email: profile.email, hauler_id: profile.hauler_id ?? null },
  }, { headers: { 'Cache-Control': 'no-store' } });
}
