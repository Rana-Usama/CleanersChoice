import type {WorkSession} from '../types/workSession';

/**
 * Week maths for the time clock. Days and weeks are the device's local
 * calendar, weeks start on Monday, and a session belongs to the day and week
 * it STARTED in (work past midnight stays with its start day).
 */
export const startOfWorkDay = (time: number): number => {
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

export const startOfWorkWeek = (time: number): number => {
  const day = new Date(startOfWorkDay(time));
  // getDay(): Sunday = 0 … Saturday = 6 → days since Monday.
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day.getTime();
};

/** setDate keeps local midnight across a DST change; adding 7 × 24h would not. */
export const endOfWorkWeek = (weekStart: number): number => {
  const end = new Date(weekStart);
  end.setDate(end.getDate() + 7);
  return end.getTime();
};

/**
 * Confirmed time plus the running session, by start day. Pending review and
 * discarded sessions add nothing: only confirmed work counts.
 */
export const workWeekTotals = (
  sessions: WorkSession[],
  now: number,
): {todayMs: number; weekMs: number} => {
  const today = startOfWorkDay(now);
  const weekStart = startOfWorkWeek(now);
  const weekEnd = endOfWorkWeek(weekStart);
  let todayMs = 0;
  let weekMs = 0;
  for (const session of sessions) {
    if (session.startedAt < weekStart || session.startedAt >= weekEnd) {
      continue;
    }
    const ms =
      session.status === 'confirmed'
        ? session.durationMs
        : session.status === 'active'
        ? Math.max(0, Math.min(now, session.autoStopAt) - session.startedAt)
        : 0;
    weekMs += ms;
    if (session.startedAt >= today) {
      todayMs += ms;
    }
  }
  return {todayMs, weekMs};
};
