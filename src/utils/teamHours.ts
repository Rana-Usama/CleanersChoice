import type {WorkSession} from '../types/workSession';
import {countedWorkMs, endOfWorkWeek, startOfWorkWeek} from './workWeek';

export interface WorkerWeek {
  workerId: string;
  /** Counted time for shifts that started this week (running ones live). */
  weekMs: number;
  /** The shift running right now, if any (may have started last week). */
  running: WorkSession | null;
  reviewCount: number;
  /** This week's sessions, oldest first (for Employee Hours). */
  sessions: WorkSession[];
}

export interface TeamWeekSummary {
  workers: Map<string, WorkerWeek>;
  totalMs: number;
  clockedInCount: number;
  reviewCount: number;
}

/** Running right now: active and not past its automatic stop. */
export const isRunningNow = (session: WorkSession, now: number) =>
  session.status === 'active' && now < session.autoStopAt;

/**
 * A company's week for Team Hours and the Dashboard Team card. Same rules as
 * My Hours: a shift belongs to the week it started, only confirmed and running
 * time counts, deleted entries add nothing. "Clocked in now" also looks at
 * shifts that started before the week and are still running.
 */
export const summarizeTeamWeek = (
  sessions: WorkSession[],
  weekStart: number,
  now: number,
): TeamWeekSummary => {
  const weekEnd = endOfWorkWeek(weekStart);
  const workers = new Map<string, WorkerWeek>();
  const worker = (id: string) => {
    let entry = workers.get(id);
    if (!entry) {
      entry = {
        workerId: id,
        weekMs: 0,
        running: null,
        reviewCount: 0,
        sessions: [],
      };
      workers.set(id, entry);
    }
    return entry;
  };
  let totalMs = 0;
  let reviewCount = 0;
  for (const session of sessions) {
    const inWeek =
      session.startedAt >= weekStart && session.startedAt < weekEnd;
    // "Clocked in now" only makes sense for the current week.
    const current = startOfWorkWeek(now) === weekStart;
    if (current && isRunningNow(session, now)) {
      worker(session.cleanerId).running = session;
    }
    if (!inWeek) {
      continue;
    }
    const entry = worker(session.cleanerId);
    const ms = countedWorkMs(session, now);
    entry.sessions.push(session);
    entry.weekMs += ms;
    totalMs += ms;
    if (session.status === 'needsReview') {
      entry.reviewCount += 1;
      reviewCount += 1;
    }
  }
  workers.forEach(entry =>
    entry.sessions.sort((a, b) => a.startedAt - b.startedAt),
  );
  const clockedInCount = [...workers.values()].filter(
    entry => entry.running,
  ).length;
  return {workers, totalMs, clockedInCount, reviewCount};
};

export interface TeamHoursRow extends WorkerWeek {
  name: string;
  /** Removed from the team (shown only if they worked that week). */
  removed: boolean;
  daysWorked: number;
}

/**
 * One row per person for Team Hours: every active employee (even with no
 * hours yet), plus removed employees who worked that week. Most hours first.
 */
export const teamHoursRows = (
  summary: TeamWeekSummary,
  members: Array<{uid: string; name: string; status: string}>,
): TeamHoursRow[] => {
  const byId = new Map(members.map(member => [member.uid, member]));
  const ids = new Set<string>([
    ...members
      .filter(member => member.status === 'active')
      .map(member => member.uid),
    ...summary.workers.keys(),
  ]);
  const rows = [...ids].map(id => {
    const week =
      summary.workers.get(id) ??
      ({
        workerId: id,
        weekMs: 0,
        running: null,
        reviewCount: 0,
        sessions: [],
      } as WorkerWeek);
    const member = byId.get(id);
    const days = new Set(
      week.sessions
        .filter(
          session =>
            session.status === 'confirmed' || session.status === 'active',
        )
        .map(session => new Date(session.startedAt).toDateString()),
    );
    return {
      ...week,
      name: member?.name || 'Former employee',
      removed: member?.status !== 'active',
      daysWorked: days.size,
    };
  });
  return rows.sort(
    (a, b) =>
      Number(a.removed) - Number(b.removed) ||
      b.weekMs - a.weekMs ||
      a.name.localeCompare(b.name),
  );
};
