import {
  endOfWorkWeek,
  startOfWorkDay,
  startOfWorkWeek,
  workWeekTotals,
} from '../src/utils/workWeek';

// Local-time dates, so the tests hold in any machine timezone.
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime(); // December 2026
const HOUR = 3600000;
const NOW = at(30, 10); // Wednesday 30 Dec, 10:00

it('starts the week on Monday at local midnight, including from a Sunday', () => {
  expect(startOfWorkWeek(NOW)).toBe(at(28, 0));
  expect(startOfWorkWeek(at(28, 0))).toBe(at(28, 0));
  expect(startOfWorkWeek(new Date(2027, 0, 3, 23).getTime())).toBe(at(28, 0));
  expect(endOfWorkWeek(at(28, 0))).toBe(new Date(2027, 0, 4).getTime());
  expect(startOfWorkDay(NOW)).toBe(at(30, 0));
});

it('counts confirmed and running time by start day, never pending or discarded time', () => {
  const session = (over: any) => ({
    id: String(Math.random()),
    cleanerId: 'me',
    durationMs: 0,
    autoStopAt: Number.MAX_SAFE_INTEGER,
    ...over,
  });
  const totals = workWeekTotals(
    [
      session({
        status: 'confirmed',
        startedAt: at(30, 6),
        durationMs: 2 * HOUR,
      }),
      session({status: 'active', startedAt: at(30, 9)}), // 1h so far
      session({
        status: 'confirmed',
        startedAt: at(28, 8),
        durationMs: 3 * HOUR,
      }),
      session({
        status: 'needsReview',
        startedAt: at(29, 8),
        durationMs: 5 * HOUR,
      }),
      session({
        status: 'discarded',
        startedAt: at(29, 14),
        durationMs: 2 * HOUR,
      }),
      // Last week's Sunday night shift ran into Monday: it stays last week.
      session({
        status: 'confirmed',
        startedAt: at(27, 22),
        durationMs: 4 * HOUR,
      }),
    ] as any,
    NOW,
  );
  expect(totals).toEqual({todayMs: 3 * HOUR, weekMs: 6 * HOUR});
});

it('stops counting a running session at its automatic stop time', () => {
  const totals = workWeekTotals(
    [{status: 'active', startedAt: at(29, 8), autoStopAt: at(29, 20)}] as any,
    NOW,
  );
  expect(totals.weekMs).toBe(12 * HOUR);
});
