import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TouchableOpacity} from 'react-native';
import MyHours, {weekRangeLabel} from '../src/screens/employeeflow/MyHours';
import {
  shiftWorkWeek,
  startOfWorkWeek,
  summarizeWorkWeek,
} from '../src/utils/workWeek';

let mockWork: any;
const mockWeeks = new Map<number, any[]>();
const mockNavigate = jest.fn();
jest.mock('../src/components/work/WorkSessionProvider', () => ({
  useWorkSessions: () => mockWork,
}));
jest.mock('../src/hooks/useWorkWeekSessions', () => ({
  useWorkWeekSessions: (weekStart: number) => ({
    available: true,
    sessions: mockWeeks.get(weekStart) ?? [],
    error: '',
  }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: mockNavigate}),
}));
jest.mock('@react-native-firebase/auth', () => () => ({}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

const HOUR = 3600000;
// Thursday Dec 31 2026, 3 PM local; the week starts Monday Dec 28.
const NOW = new Date(2026, 11, 31, 15).getTime();
const WEEK = startOfWorkWeek(NOW);
const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour).getTime();
const entry = (id: string, start: number, hours: number, extra: any = {}) => ({
  id,
  cleanerId: 'jess',
  status: 'confirmed',
  startedAt: start,
  endedAt: start + hours * HOUR,
  durationMs: hours * HOUR,
  autoStopAt: start + 12 * HOUR,
  editHistory: [],
  ...extra,
});

describe('summarizeWorkWeek', () => {
  it('groups by start day (Monday first), totals confirmed time and counts reviews', () => {
    const summary = summarizeWorkWeek(
      [
        entry('tue-pm', at(29, 13), 4),
        entry('mon', at(28, 8), 8),
        entry('tue-am', at(29, 8), 4),
        entry('review', at(30, 8), 0, {status: 'needsReview'}),
        entry('deleted', at(30, 14), 2, {status: 'discarded'}),
        entry('last-week', at(27, 8), 5),
        // Crosses midnight: belongs to Wednesday, the day it started.
        entry('night', at(30, 22), 3),
      ] as any,
      WEEK,
      NOW,
    );
    expect(summary.days.map(day => new Date(day.dayStart).getDate())).toEqual([
      28, 29, 30,
    ]);
    expect(summary.days[1].sessions.map(s => s.id)).toEqual([
      'tue-am',
      'tue-pm',
    ]);
    expect(summary.days[2].totalMs).toBe(3 * HOUR);
    expect(summary.totalMs).toBe(19 * HOUR);
    expect(summary.reviewCount).toBe(1);
  });

  it('labels a week Monday to Sunday', () => {
    expect(weekRangeLabel(WEEK)).toBe('Dec 28 – Jan 3');
  });
});

describe('My Hours', () => {
  let renderer: Renderer.ReactTestRenderer;
  const text = () =>
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat(Infinity)
      .join(' ');
  const byLabel = (label: string) =>
    renderer.root
      .findAllByType(TouchableOpacity)
      .find(node =>
        String(node.props.accessibilityLabel || '').startsWith(label),
      )!;

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    mockNavigate.mockReset();
    mockWeeks.clear();
    mockWeeks.set(WEEK, [
      entry('mon', at(28, 8), 8, {workDetails: 'Deep clean at 42 Oak St'}),
      entry('review', at(30, 8), 0, {
        status: 'needsReview',
        endedAt: at(30, 20),
      }),
    ]);
    mockWeeks.set(shiftWorkWeek(WEEK, -1), [entry('old', at(22, 9), 6)]);
    mockWork = {uid: 'jess', now: NOW, current: null};
    await act(async () => {
      renderer = Renderer.create(<MyHours />);
    });
  });
  afterEach(() => {
    act(() => renderer.unmount());
    jest.useRealTimers();
  });

  it("shows this week's total, days, details and entries to review", () => {
    const screen = text();
    expect(screen).toContain('Dec 28 – Jan 3');
    expect(screen).toContain('This week');
    expect(screen).toContain('8h 0m');
    expect(screen).toContain('to review');
    expect(screen).toContain('Deep clean at 42 Oak St');
    expect(screen).toContain('Needs review');
    expect(byLabel('Next week').props.disabled).toBe(true);
  });

  it('goes back a week and opens an entry', async () => {
    await act(async () => {
      byLabel('Previous week').props.onPress();
    });
    expect(text()).toContain('Dec 21 – Dec 27');
    expect(text()).toContain('6h 0m');
    expect(byLabel('Next week').props.disabled).toBe(false);
    await act(async () => {
      byLabel('9:00 AM').props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith('WorkSessionDetails', {
      sessionId: 'old',
    });
  });

  it('counts a running shift live', async () => {
    mockWork = {
      uid: 'jess',
      now: NOW,
      current: {
        ...entry('live', NOW - 2 * HOUR, 0),
        status: 'active',
        endedAt: null,
      },
    };
    await act(async () => {
      renderer.update(<MyHours />);
    });
    expect(text()).toContain('10h 0m');
    expect(text()).toContain('Running');
  });

  it('shows an empty week clearly', async () => {
    await act(async () => {
      byLabel('Previous week').props.onPress();
    });
    await act(async () => {
      byLabel('Previous week').props.onPress();
    });
    expect(text()).toMatch(/No hours\s+this week/);
  });
});
