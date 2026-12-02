'use client';
import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase-browser';

// Employee self clock-in/out from their phone. Sends the phone's position
// when it has one and lets the server decide: drivers clock from anywhere,
// shop staff need to be at a work site. The position is the office's record
// of where the clock was used.

type Open = { id: string; clock_in_at: string; clock_in_site_id: string | null };

const clockTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// variant "box" is the same clock drawn as one of the time boxes at the top
// of a driver's ticket: the day's start, apart from the job's.
export default function SelfClock({ variant = 'card' }: { variant?: 'card' | 'box' }) {
  const supabase = createClient();
  const [open, setOpen] = useState<Open | null>(null);
  const [siteName, setSiteName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [now, setNow] = useState(() => Date.now());
  // The first clock-in of today, which stays on show after clocking out.
  const [dayStart, setDayStart] = useState<string | null>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('time_clock')
      .select('id, clock_in_at, clock_in_site_id')
      .eq('employee_id', user.id).is('clock_out_at', null)
      .order('clock_in_at', { ascending: false }).limit(1).maybeSingle();
    const o = (data as Open) || null;
    setOpen(o);
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const { data: first } = await supabase.from('time_clock')
      .select('clock_in_at').eq('employee_id', user.id)
      .gte('clock_in_at', new Date(midnight.getTime() - 8 * 60 * 1000).toISOString())
      .order('clock_in_at', { ascending: true }).limit(1).maybeSingle();
    setDayStart((first as { clock_in_at: string } | null)?.clock_in_at ?? o?.clock_in_at ?? null);
    if (o?.clock_in_site_id) {
      const { data: s } = await supabase.from('work_sites').select('name').eq('id', o.clock_in_site_id).maybeSingle();
      setSiteName((s as { name: string } | null)?.name ?? null);
    } else setSiteName(o ? 'off-site' : null);
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  function getPos(): Promise<{ lat: number; lng: number } | null> {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) { resolve(null); return; }
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
      );
    });
  }

  async function toggle() {
    setBusy(true); setErr(''); setMsg('');
    const action = open ? 'out' : 'in';
    // No fix is not a refusal here: the server knows who may clock without one.
    const pos = await getPos();
    try {
      const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } })();
      const res = await fetch('/api/time-clock/self', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, lat: pos?.lat ?? null, lng: pos?.lng ?? null, tz }),
      });
      const j = await res.json();
      if (!res.ok || !j.ok) setErr(j.error || `Could not clock ${action}.`);
      else setMsg(`${action === 'in' ? 'Clocked in' : 'Clocked out'}${j.site ? ` at ${j.site}` : ''}.`);
    } catch { setErr('Network error.'); }
    await load();
    setBusy(false);
  }

  const elapsed = open ? (() => {
    // A clock-in rounds to the quarter hour, so it can sit a few minutes ahead.
    const m = Math.max(0, Math.floor((now - new Date(open.clock_in_at).getTime()) / 60_000));
    const h = Math.floor(m / 60);
    return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
  })() : '';

  if (variant === 'box') {
    return (
      <div className={`rounded-lg border px-3 py-2 ${dayStart ? 'border-emerald-200 bg-emerald-50' : 'border-dashed border-gray-300'}`}>
        <div className="text-[10px] uppercase tracking-wide text-gray-500">Day start</div>
        {dayStart ? (
          <div className="text-lg font-bold tabular-nums">{clockTime(dayStart)}</div>
        ) : (
          <button type="button" onClick={toggle} disabled={busy}
            className="mt-1 w-full py-2 text-sm rounded-md font-semibold text-white bg-green-600 hover:bg-green-700 disabled:opacity-50">
            {busy ? '…' : 'Clock in'}
          </button>
        )}
        <div className="text-[10px] text-gray-500">
          {open ? `clocked in · on the clock ${elapsed}` : dayStart ? 'clocked out' : 'for the office · not on the ticket'}
        </div>
        {dayStart && (
          <button type="button" onClick={toggle} disabled={busy}
            className={`mt-1 text-xs underline decoration-dotted underline-offset-2 disabled:opacity-50 ${open ? 'text-red-600' : 'text-brand-700'}`}>
            {busy ? '…' : open ? 'Clock out' : 'Clock in again'}
          </button>
        )}
        {msg && <p className="text-[11px] text-emerald-700 mt-1">{msg}</p>}
        {err && <p className="text-[11px] text-red-600 mt-1">{err}</p>}
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-semibold text-sm">Time clock</h2>
          {open ? (
            <p className="text-xs text-gray-600">Clocked in {clockTime(open.clock_in_at)} · on the clock {elapsed}{siteName ? ` · ${siteName}` : ''}</p>
          ) : (
            <p className="text-xs text-gray-500">You&apos;re clocked out.</p>
          )}
        </div>
        <button onClick={toggle} disabled={busy}
          className={`px-4 py-2 text-sm rounded-full font-semibold text-white disabled:opacity-50 ${open ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}`}>
          {busy ? '…' : open ? '● Clock out' : 'Clock in'}
        </button>
      </div>
      {msg && <p className="text-xs text-emerald-700 mt-2">{msg}</p>}
      {err && <p className="text-xs text-red-600 mt-2">{err}</p>}
      <p className="text-[11px] text-gray-400 mt-2">
        Your location is saved with each clock in and out for the office. Drivers can clock in from anywhere; shop staff
        need to be at a work site. Times are kept to the nearest 15 minutes.
      </p>
    </div>
  );
}
