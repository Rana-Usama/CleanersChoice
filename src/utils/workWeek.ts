import type {WorkSession} from '../types/workSession';
import {cachedDateFormatter} from './intlCache';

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

/** Time a session adds to totals: confirmed, or running up to now/auto-stop. */
export const countedWorkMs = (session: WorkSession, now: number): number =>
  session.status === 'confirmed'
    ? session.durationMs
    : session.status === 'active'
    ? Math.max(0, Math.min(now, session.autoStopAt) - session.startedAt)
    : 0;

/** Monday of the week `weeks` before (negative) or after the given one. */
export const shiftWorkWeek = (weekStart: number, weeks: number): number => {
  const day = new Date(weekStart);
  day.setDate(day.getDate() + weeks * 7);
  return day.getTime();
};

export interface WorkWeekDay {
  dayStart: number;
  /** Oldest first, as worked. */
  sessions: WorkSession[];
  totalMs: number;
}

export interface WorkWeekSummary {
  /** Only days with entries, Monday first. */
  days: WorkWeekDay[];
  totalMs: number;
  /** Entries waiting for real times (forgot to clock out, etc.). */
  reviewCount: number;
}

/**
 * One week for My Hours (and the owner's Employee Hours): entries grouped by
 * the day they started, with day and week totals. Discarded entries stay in
 * the list (shown as deleted) but add nothing.
 */
export const summarizeWorkWeek = (
  sessions: WorkSession[],
  weekStart: number,
  now: number,
): WorkWeekSummary => {
  const weekEnd = endOfWorkWeek(weekStart);
  const byDay = new Map<number, WorkWeekDay>();
  let totalMs = 0;
  let reviewCount = 0;
  for (const session of sessions) {
    if (session.startedAt < weekStart || session.startedAt >= weekEnd) {
      continue;
    }
    const dayStart = startOfWorkDay(session.startedAt);
    const day = byDay.get(dayStart) ?? {dayStart, sessions: [], totalMs: 0};
    const ms = countedWorkMs(session, now);
    day.sessions.push(session);
    day.totalMs += ms;
    totalMs += ms;
    if (session.status === 'needsReview') {
      reviewCount += 1;
    }
    byDay.set(dayStart, day);
  }
  const days = [...byDay.values()].sort((a, b) => a.dayStart - b.dayStart);
  days.forEach(day => day.sessions.sort((a, b) => a.startedAt - b.startedAt));
  return {days, totalMs, reviewCount};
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
    const ms = countedWorkMs(session, now);
    weekMs += ms;
    if (session.startedAt >= today) {
      todayMs += ms;
    }
  }
  return {todayMs, weekMs};
};

const monthDay = (time: number) =>
  cachedDateFormatter('en-US', {month: 'short', day: 'numeric'}).format(
    new Date(time),
  );

/** "Dec 29 – Jan 4": the Sunday that ends the week, not the next Monday. */
export const weekRangeLabel = (weekStart: number) => {
  const lastDay = new Date(endOfWorkWeek(weekStart));
  lastDay.setDate(lastDay.getDate() - 1);
  return `${monthDay(weekStart)} – ${monthDay(lastDay.getTime())}`;
};
