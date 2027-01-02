import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TouchableOpacity} from 'react-native';
import TeamHours from '../src/screens/cleanerflow/team/TeamHours';
import {summarizeTeamWeek, teamHoursRows} from '../src/utils/teamHours';
import {shiftWorkWeek, startOfWorkWeek} from '../src/utils/workWeek';

let mockTeam: any;
const mockWeeks = new Map<number, any[]>();
jest.mock('../src/hooks/useTeam', () => ({useTeam: () => mockTeam}));
jest.mock('../src/hooks/useTeamWeek', () => ({
  useTeamWeek: (_owner: string, weekStart: number) => ({
    sessions: mockWeeks.get(weekStart) ?? [],
    error: '',
  }),
}));
jest.mock('../src/components/work/WorkSessionProvider', () => ({
  useWorkSessions: () => ({now: mockNow}),
}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {uid: 'owner'},
}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

const HOUR = 3600000;
const mockNow = new Date(2026, 11, 30, 10).getTime();
const WEEK = startOfWorkWeek(mockNow);
const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour).getTime();
const shift = (
  id: string,
  who: string,
  start: number,
  hours: number,
  extra: any = {},
) => ({
  id,
  cleanerId: who,
  companyId: 'owner',
  status: 'confirmed',
  startedAt: start,
  endedAt: start + hours * HOUR,
  durationMs: hours * HOUR,
  autoStopAt: start + 12 * HOUR,
  ...extra,
});
const members = [
  {uid: 'jess', name: 'Jessica Brown', status: 'active'},
  {uid: 'mark', name: 'Mark Lee', status: 'active'},
  {uid: 'new', name: 'Aisha Khan', status: 'active'},
  {uid: 'gone', name: 'Sam Ray', status: 'removed'},
  {uid: 'gone2', name: 'Old Timer', status: 'removed'},
];

describe('teamHoursRows', () => {
  it('lists every active employee, removed ones only if they worked, most hours first', () => {
    const summary = summarizeTeamWeek(
      [
        shift('j1', 'jess', at(28, 8), 8),
        shift('j2', 'jess', at(29, 8), 9),
        shift('m1', 'mark', at(28, 9), 6),
        shift('g1', 'gone', at(28, 9), 4),
      ] as any,
      WEEK,
      mockNow,
    );
    const rows = teamHoursRows(summary, members);
    expect(
      rows.map(row => [
        row.name,
        row.weekMs / HOUR,
        row.daysWorked,
        row.removed,
      ]),
    ).toEqual([
      ['Jessica Brown', 17, 2, false],
      ['Mark Lee', 6, 1, false],
      ['Aisha Khan', 0, 0, false],
      ['Sam Ray', 4, 1, true],
    ]);
  });
});

describe('Team Hours screen', () => {
  let renderer: Renderer.ReactTestRenderer;
  const navigation = {navigate: jest.fn(), goBack: jest.fn()};
  const text = () =>
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat(Infinity)
      .join(' ');
  const byLabel = (start: string) =>
    renderer.root
      .findAllByType(TouchableOpacity)
      .find(node =>
        String(node.props.accessibilityLabel || '').startsWith(start),
      )!;

  beforeEach(async () => {
    navigation.navigate.mockReset();
    mockTeam = {allEmployees: members, loading: false};
    mockWeeks.clear();
    mockWeeks.set(WEEK, [
      shift('j1', 'jess', at(28, 8), 8),
      shift('j2', 'jess', mockNow - 2 * HOUR, 0, {
        status: 'active',
        endedAt: null,
        durationMs: 0,
      }),
      shift('m1', 'mark', at(29, 9), 0, {status: 'needsReview'}),
    ]);
    mockWeeks.set(shiftWorkWeek(WEEK, -1), [shift('p1', 'mark', at(22, 9), 7)]);
    await act(async () => {
      renderer = Renderer.create(<TeamHours navigation={navigation} />);
    });
  });
  afterEach(() => act(() => renderer.unmount()));

  it('shows the team total, who is clocked in and who needs review', () => {
    const screen = text();
    expect(screen).toContain('Dec 28 – Jan 3');
    expect(screen).toContain('10h 0m');
    expect(screen).toContain('Team total · 1 clocked in now · 1 to review');
    expect(screen).toContain('Clocked in since 8:00 AM');
    expect(screen).toContain('1 to review');
    expect(screen).toContain('No hours this week');
    expect(screen).not.toContain('Sam Ray');
  });

  it('goes to earlier weeks (no "clocked in now" there) and opens one person', async () => {
    await act(async () => {
      byLabel('Previous week').props.onPress();
    });
    const screen = text();
    expect(screen).toContain('Dec 21 – Dec 27');
    expect(screen).toContain('7h 0m');
    expect(screen).not.toContain('clocked in');
    await act(async () => {
      byLabel('Mark Lee').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TeamMemberHours', {
      workerId: 'mark',
      name: 'Mark Lee',
      weekStart: shiftWorkWeek(WEEK, -1),
    });
  });

  it('opens Manage team', async () => {
    await act(async () => {
      byLabel('Manage team').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('Team');
  });

  it('adds employees from the header and from the actions, with people clocked in', async () => {
    const adds = renderer.root
      .findAllByType(TouchableOpacity)
      .filter(node => node.props.accessibilityLabel === 'Add employee');
    // Header + action card.
    expect(adds).toHaveLength(2);
    for (const add of adds) {
      await act(async () => {
        add.props.onPress();
      });
    }
    expect(
      navigation.navigate.mock.calls.filter(
        (call: any[]) => call[0] === 'AddEmployee',
      ),
    ).toHaveLength(2);
  });
});
