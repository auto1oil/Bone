'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Card } from '@/lib/time-cards';

// A hauling company's own time clock: its drivers clock in and out from
// their phones (My Tickets), and the company sees the week here and saves
// the time cards as a PDF. None of it is on Bone's time clock.

const fmt = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'America/Denver' });
const dayName = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const shift = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default function HaulerTimeClockPage() {
  const [week, setWeek] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<{ company: string; days: string[]; cards: Card[] } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/haulers/time-cards?week=${week}`, { cache: 'no-store' });
      const json = await res.json();
      if (!json.ok) { setError(json.error || 'Could not load the time cards.'); return; }
      setData(json);
    } catch { setError('Network error — try again.'); }
  }, [week]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h1 className="text-2xl font-semibold">Time clock</h1>
        <a href={`/api/haulers/time-cards?week=${week}&format=pdf`} target="_blank" rel="noopener noreferrer"
          className="px-3 py-2 text-sm bg-brand-700 text-white rounded-md hover:bg-brand-900 font-medium">Save time cards (PDF)</a>
      </div>
      <p className="text-sm text-gray-600">
        Your drivers clock in and out at the top of My Tickets. Times are exact, to the minute. This is your company&apos;s
        clock only; Bone doesn&apos;t see it.
      </p>
      <div className="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-3 py-2">
        <button onClick={() => setWeek(shift(week, -7))} className="px-3 py-1 text-sm hover:bg-gray-100 rounded">← Prev</button>
        <span className="text-sm font-medium">{data ? `${dayName(data.days[0])} – ${dayName(data.days[6])}` : '…'}</span>
        <button onClick={() => setWeek(shift(week, 7))} className="px-3 py-1 text-sm hover:bg-gray-100 rounded">Next →</button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {data && data.cards.length === 0 && <p className="text-sm text-gray-500">No drivers yet.</p>}
      {data?.cards.map((c) => (
        <div key={c.person.id} className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <div className="font-semibold">{c.person.full_name || c.person.email}{c.open && <span className="ml-2 text-xs text-emerald-700">● on the clock</span>}</div>
            <div className="flex items-center gap-3">
              <span className="text-sm tabular-nums"><strong>{c.hours.toFixed(2)}</strong> hrs</span>
              <a href={`/api/haulers/time-cards?week=${week}&format=pdf&person=${c.person.id}`} target="_blank" rel="noopener noreferrer" className="text-xs text-brand-700 underline">PDF</a>
            </div>
          </div>
          <div className="mt-2 text-sm divide-y divide-gray-100">
            {c.days.filter((d) => d.sessions.length > 0).map((d) => (
              <div key={d.date} className="flex justify-between gap-2 py-1">
                <span className="text-gray-600">{dayName(d.date)}</span>
                <span className="tabular-nums text-right">
                  {d.sessions.map((s, i) => <span key={i} className="block">{fmt(s.in)} – {s.out ? fmt(s.out) : 'still in'}</span>)}
                </span>
                <span className="tabular-nums w-14 text-right">{d.hours.toFixed(2)}</span>
              </div>
            ))}
            {c.days.every((d) => d.sessions.length === 0) && <p className="text-xs text-gray-500 py-1">No time this week.</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
