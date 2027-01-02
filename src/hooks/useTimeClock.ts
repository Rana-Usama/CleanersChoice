import {useWorkSessions} from '../components/work/WorkSessionProvider';
import {canStartWork} from '../utils/workSessionFlow';
import {startOfWorkDay, workWeekTotals} from '../utils/workWeek';
import {useWorkTicker} from './useWorkTicker';
import {useWorkWeekSessions} from './useWorkWeekSessions';

export const COMPANY_INACTIVE_MESSAGE =
  "Your company's account is inactive. Ask your manager to renew it to clock in. Your past hours are safe.";

/**
 * Everything a Clock In / Clock Out screen needs, for cleaners and employees:
 * the running session, a stopped-by-itself session to fix first, why Clock In
 * is unavailable, and today's / this week's totals (running time counted live).
 */
export const useTimeClock = () => {
  const work = useWorkSessions();
  const running =
    work.current?.status === 'active' && work.current.cleanerId === work.uid
      ? work.current
      : null;
  const tick = useWorkTicker(!!running);
  const now = running ? tick : work.now;
  const week = useWorkWeekSessions(now);
  const employee = work.user?.role === 'Employee';

  const toReview = work.reviews.find(s => s.source === 'clock') || null;
  const busy = work.busy || work.pending;
  // Employees: wait for the owner's status instead of flashing "inactive".
  const checkingCompany = employee && work.companyActive === null;
  const blockedReason =
    toReview || running || checkingCompany
      ? null
      : employee && work.companyActive === false
      ? COMPANY_INACTIVE_MESSAGE
      : !canStartWork(work.user, work.now, work.companyActive === true)
      ? employee
        ? 'The time clock is not available for your account.'
        : 'Renew your subscription to clock in. Your past hours stay available.'
      : !work.enabled
      ? 'The time clock is currently unavailable.'
      : null;
  const canClockIn =
    !running &&
    !toReview &&
    !blockedReason &&
    !checkingCompany &&
    work.ready &&
    !busy;

  const listed = week.sessions || [];
  const sessions =
    running && !listed.some(s => s.id === running.id)
      ? [...listed, running]
      : listed;

  return {
    work,
    running,
    now,
    toReview,
    busy,
    blockedReason,
    canClockIn,
    loadingTotals: week.sessions === null && !week.error,
    totals: workWeekTotals(sessions, now),
    // Today's shifts, newest first (for the Clock screen's activity list).
    todaySessions: sessions
      .filter(
        s =>
          s.startedAt >= startOfWorkDay(now) &&
          (s.status === 'active' || s.status === 'confirmed'),
      )
      .sort((a, b) => b.startedAt - a.startedAt),
    weekError: week.error,
  };
};
