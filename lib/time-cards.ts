// Time cards: a week of clock sessions per person, and the same as a PDF.
// Used by a hauling company's Time Clock tab for its own people. Times are
// read in yard time (America/Denver) and are exact, never rounded.

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { YARD_TIME_ZONE, yardClock } from '@/lib/yard-time';

export type Session = { id: string; employee_id: string; clock_in_at: string; clock_out_at: string | null };
export type Person = { id: string; full_name: string | null; email: string | null; role: string };
export type Card = {
  person: Person;
  days: { date: string; sessions: { in: string; out: string | null; hours: number }[]; hours: number }[];
  hours: number;
  open: boolean; // clocked in now
};

export function yardDay(iso: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: YARD_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

// The Monday of the week holding `ymd`, and the seven days from it.
export function weekOf(ymd: string): string[] {
  const d = new Date(`${ymd}T12:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d); x.setUTCDate(d.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

const hoursBetween = (a: string, b: string | null) => (b ? Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000) : 0);

export function buildCards(people: Person[], sessions: Session[], days: string[]): Card[] {
  const inWeek = new Set(days);
  return people.map((person) => {
    const mine = sessions.filter((s) => s.employee_id === person.id && inWeek.has(yardDay(s.clock_in_at)))
      .sort((a, b) => a.clock_in_at.localeCompare(b.clock_in_at));
    const byDay = days.map((date) => {
      const ss = mine.filter((s) => yardDay(s.clock_in_at) === date)
        .map((s) => ({ in: s.clock_in_at, out: s.clock_out_at, hours: hoursBetween(s.clock_in_at, s.clock_out_at) }));
      return { date, sessions: ss, hours: ss.reduce((n, s) => n + s.hours, 0) };
    });
    return { person, days: byDay, hours: byDay.reduce((n, d) => n + d.hours, 0), open: mine.some((s) => !s.clock_out_at) };
  });
}

const dayName = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const safe = (s: string) => s.replace(/[^\x20-\x7e]/g, '');

export async function timeCardsPdf(company: string, days: string[], cards: Card[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.1); const dim = rgb(0.45, 0.45, 0.45); const rule = rgb(0.82, 0.82, 0.82);
  for (const card of cards) {
    const page = doc.addPage([612, 792]);
    let y = 740;
    const t = (s: string, x: number, size = 10, f = font, c = ink) => page.drawText(safe(s), { x, y, size, font: f, color: c });
    t('TIME CARD', 48, 20, bold); y -= 22;
    t(company, 48, 12, bold); y -= 16;
    t(card.person.full_name || card.person.email || 'Employee', 48, 12); y -= 16;
    t(`Week of ${dayName(days[0])} - ${dayName(days[6])}, ${days[6].slice(0, 4)}`, 48, 10, font, dim); y -= 28;
    t('Day', 48, 9, bold, dim); t('In', 200, 9, bold, dim); t('Out', 300, 9, bold, dim); t('Hours', 480, 9, bold, dim); y -= 8;
    page.drawLine({ start: { x: 48, y }, end: { x: 564, y }, thickness: 0.8, color: rule }); y -= 16;
    for (const d of card.days) {
      if (d.sessions.length === 0) { t(dayName(d.date), 48); t('-', 200, 10, font, dim); y -= 18; continue; }
      d.sessions.forEach((s, i) => {
        if (i === 0) t(dayName(d.date), 48);
        t(yardClock(s.in), 200); t(s.out ? yardClock(s.out) : 'still in', 300, 10, font, s.out ? ink : dim);
        t(s.hours.toFixed(2), 480); y -= 16;
      });
      if (d.sessions.length > 1) { t(`day ${d.hours.toFixed(2)}`, 480, 8, font, dim); y -= 12; }
      y -= 4;
    }
    page.drawLine({ start: { x: 48, y: y + 6 }, end: { x: 564, y: y + 6 }, thickness: 0.8, color: rule }); y -= 12;
    t('Total hours', 300, 11, bold); t(card.hours.toFixed(2), 480, 11, bold); y -= 60;
    t('Employee signature ______________________________', 48, 10); y -= 28;
    t('Approved by _____________________________________', 48, 10);
    page.drawText(safe('Times are as clocked, exact to the minute, in Mountain time.'), { x: 48, y: 40, size: 8, font, color: dim });
  }
  if (cards.length === 0) doc.addPage([612, 792]).drawText('No one on the clock this week.', { x: 48, y: 740, size: 12, font });
  return doc.save();
}
