/**
 * Shared weekly pass schedule for team rooms. A slot is minutes after Monday 00:00 UTC; null = off,
 * which keeps the old behaviour where each pass runs its own period from the day points were removed.
 * slotStart and passEndsAt mirror pass_slot_start / pass_ends_at in the database.
 */
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK_MIN = 7 * 24 * 60;
/** Monday 1970-01-05 00:00 UTC. */
const MONDAY = 4 * DAY;
/** Plays reach the site a little late, so a day only closes an hour after it ends. */
const DAY_CLOSE_GRACE = HOUR;

export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export type PassSchedule = { slot: number | null; offset: number };

/** Curator's local day (0 = Monday) and hour to a UTC slot. */
export function toSlot(day: number, hour: number, offset: number): number {
  const m = (day * 24 + hour - offset) * 60;
  return ((m % WEEK_MIN) + WEEK_MIN) % WEEK_MIN;
}

export function fromSlot(slot: number, offset: number): { day: number; hour: number } {
  const h = (((slot / 60 + offset) % 168) + 168) % 168;
  return { day: Math.floor(h / 24), hour: h % 24 };
}

const step = (periodDays: number) => (periodDays === 1 ? DAY : 7 * DAY);

/** Latest scheduled time at or before `at`. */
export function slotStart(slot: number, periodDays: number, at: number): number {
  const base = MONDAY + slot * 60_000;
  const s = step(periodDays);
  return base + Math.floor((at - base) / s) * s;
}

export function nextCheckAt(slot: number, periodDays: number, now = Date.now()): number {
  return slotStart(slot, periodDays, now) + step(periodDays);
}

/** A pass is never shorter than its period and always ends at the room's shared time. */
export function passEndsAt(lastPassAt: string, periodDays: number, slot: number | null): number {
  const end = new Date(lastPassAt).getTime() + periodDays * DAY;
  if (slot === null) return end;
  const due = end - (periodDays === 1 ? 2 * HOUR : periodDays === 30 ? 60 * HOUR : DAY);
  const at = slotStart(slot, periodDays, due);
  return at === due ? at : at + step(periodDays);
}

export function hasPass(
  lastPassAt: string | null | undefined,
  periodDays: number,
  slot: number | null = null,
  now = Date.now(),
): boolean {
  return !!lastPassAt && now < passEndsAt(lastPassAt, periodDays, slot);
}

/** The OSG balance shortcut needs fresh listening too; an old wallet is not a renewed pass. */
export function teamMemberHasPass(m: {
  kind: "room" | "team" | "osg";
  lastPassAt: string | null;
  periodDays: number;
  slot: number | null;
  points: number;
  min: number;
  recentStreams: number;
  now?: number;
}): boolean {
  return hasPass(m.lastPassAt, m.periodDays, m.slot, m.now ?? Date.now()) ||
    (m.kind === "osg" && m.min > 0 && m.points >= m.min && m.recentStreams >= m.min);
}

/** Red stars: days (1–7) a member has gone without a pass. */
export function noPassStars(
  lastPassAt: string | null,
  joinedAt: string | null,
  periodDays: number,
  slot: number | null = null,
  now = Date.now(),
): number {
  const starts = [now - 7 * DAY];
  if (lastPassAt) starts.push(passEndsAt(lastPassAt, periodDays, slot));
  if (joinedAt) starts.push(new Date(joinedAt).getTime());
  const since = Math.max(...starts.filter((n) => isFinite(n)));
  return Math.min(7, Math.max(1, Math.ceil((now - since) / DAY)));
}

/** Days the minimum is spread over: one rest day a week. */
const paceDays = (periodDays: number) => (periodDays === 1 ? 1 : periodDays === 30 ? 26 : 6);

export function dailyTarget(min: number, periodDays: number): number {
  return Math.ceil(min / paceDays(periodDays));
}

/** Where the current pace week starts. Daily rooms look back over the last two full days. */
export function paceStart(slot: number, periodDays: number, now = Date.now()): number {
  return periodDays === 1
    ? slotStart(slot, 1, now - DAY_CLOSE_GRACE) - 2 * DAY
    : slotStart(slot, periodDays, now);
}

/**
 * Missed days only count in a week that opened with a points check. After a curator turns the schedule on or
 * moves it mid-week, counting begins at the next check, so nobody loses tracks for days before the rule applied.
 */
export function missedDaysCount(start: number, periodDays: number, lastRunAt: string | null): boolean {
  if (periodDays === 1) return true;
  const ran = lastRunAt ? new Date(lastRunAt).getTime() : NaN;
  return ran >= start && ran < start + DAY;
}

/**
 * How a member is doing against the daily target this week.
 * `ahead` requires enough current-week streams AND available points; stale balances never shelter overdue passes.
 */
export function paceStatus(m: {
  points: number;
  min: number;
  periodDays: number;
  start: number;
  joinedAt: string | null;
  /** Streams per 24-hour day counted from `start`. */
  streamsByDay: Map<number, number>;
  now?: number;
}): { ahead: boolean; daysUnder: number } {
  const now = m.now ?? Date.now();
  const target = dailyTarget(m.min, m.periodDays);
  const closed = Math.max(0, Math.floor((now - DAY_CLOSE_GRACE - m.start) / DAY));
  // The day someone joins is not a full day, so it never counts against them.
  const joined = m.joinedAt ? new Date(m.joinedAt).getTime() : 0;
  const first = Math.max(0, Math.ceil((joined - m.start) / DAY));
  let daysUnder = 0;
  for (let d = first; d < closed; d++) if ((m.streamsByDay.get(d) ?? 0) < target) daysUnder++;
  const days = Math.min(paceDays(m.periodDays), Math.max(1, closed - first));
  const earnedThisWeek = Array.from(m.streamsByDay.entries())
    .filter(([day]) => day >= 0)
    .reduce((sum, [, streams]) => sum + streams, 0);
  return { ahead: Math.min(m.points, earnedThisWeek) >= target * days, daysUnder };
}
