// GET /api/haulers/time-cards?week=YYYY-MM-DD[&format=pdf][&person=<id>]
//
// A hauling company's own time cards: its people's clock sessions for the
// week holding `week`. Only that company's logins with the hauler role, and
// only that company's people: the clock rows are read with the service role
// (RLS lets each person see only their own), so the company is checked here.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { buildCards, timeCardsPdf, weekOf, type Person, type Session } from '@/lib/time-cards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: 'not signed in' }, { status: 401 });
  const { data: me } = await supabase.from('profiles').select('role, hauler_id').eq('id', user.id).single();
  if (!me || me.role !== 'hauler' || !me.hauler_id) {
    return NextResponse.json({ ok: false, error: 'only the company can see its time cards' }, { status: 403 });
  }

  const url = new URL(req.url);
  const week = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('week') || '') ? url.searchParams.get('week')! : new Date().toISOString().slice(0, 10);
  const days = weekOf(week);
  const db = createAdminClient();
  const [{ data: company }, { data: people }] = await Promise.all([
    db.from('haulers').select('name').eq('id', me.hauler_id).maybeSingle(),
    db.from('profiles').select('id, full_name, email, role').eq('hauler_id', me.hauler_id).order('full_name'),
  ]);
  let crew = (people as Person[]) || [];
  const only = url.searchParams.get('person');
  if (only) crew = crew.filter((p) => p.id === only);
  const ids = crew.map((p) => p.id);
  // A day either side, so a shift that crosses midnight in yard time is caught.
  const from = new Date(`${days[0]}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 1);
  const to = new Date(`${days[6]}T00:00:00Z`); to.setUTCDate(to.getUTCDate() + 2);
  const { data: sessions } = ids.length
    ? await db.from('time_clock').select('id, employee_id, clock_in_at, clock_out_at')
        .in('employee_id', ids).gte('clock_in_at', from.toISOString()).lt('clock_in_at', to.toISOString())
    : { data: [] };
  const cards = buildCards(crew, (sessions as Session[]) || [], days)
    .filter((c) => c.hours > 0 || c.open || c.person.role === 'driver' || only);
  const name = (company as { name: string } | null)?.name || 'Time cards';

  if (url.searchParams.get('format') === 'pdf') {
    const bytes = await timeCardsPdf(name, days, cards.filter((c) => c.hours > 0 || c.open || only));
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="time-cards-${days[0]}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  }
  return NextResponse.json({ ok: true, company: name, days, cards });
}
