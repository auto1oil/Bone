// Ticket times are kept to the quarter hour, the way a haul ticket is
// written and billed. Client-safe.
//
// - "Arrived at job" (the ticket's start) rounds UP: 6:01 is 6:15. The
//   owner's rule.
// - The end and the other ticket times round to the nearest: 6:07 is 6:00,
//   6:08 is 6:15.
// - The time clock is NOT rounded: a clock-in is the minute it was tapped.
// - Each load's four stamps are never rounded: they are the GPS record.
//
// Rounding is done on the instant itself. Every zone the yard could be in
// sits a whole number of quarter hours from UTC, so the local clock lands on
// :00, :15, :30 or :45 as well.

const QUARTER_MS = 15 * 60 * 1000;

export function roundToQuarter(iso: string): string;
export function roundToQuarter(iso: string | null | undefined): string | null;
export function roundToQuarter(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  return new Date(Math.round(t / QUARTER_MS) * QUARTER_MS).toISOString();
}

// Up to the next quarter hour (a time already on one stays put).
export function ceilToQuarter(iso: string): string;
export function ceilToQuarter(iso: string | null | undefined): string | null;
export function ceilToQuarter(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const minute = 60 * 1000;
  const whole = Math.floor(t / minute) * minute; // seconds don't push it up
  return new Date(Math.ceil(whole / QUARTER_MS) * QUARTER_MS).toISOString();
}

// The ticket's own times, as columns. Each load's four stamps are left to the
// minute: they are the record of where the truck was and when.
export const QUARTER_FIELDS = ['arrived_at', 'start_at', 'stop_at', 'driver_start_at', 'driver_end_at'] as const;

// Round those of the ticket's times that a request is setting.
export function roundTicketTimes<T extends Record<string, unknown>>(patch: T): T {
  for (const k of QUARTER_FIELDS) {
    const v = patch[k];
    if (typeof v === 'string' && v) (patch as Record<string, unknown>)[k] = k === 'arrived_at' ? ceilToQuarter(v) : roundToQuarter(v);
  }
  return patch;
}
