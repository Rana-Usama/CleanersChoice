import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TouchableOpacity} from 'react-native';
import {summarizeTeamWeek} from '../src/utils/teamHours';
import {startOfWorkWeek, shiftWorkWeek} from '../src/utils/workWeek';
import {TeamDashboardCard} from '../src/components/team/TeamDashboardCard';

let mockTeam: any;
let mockWeek: any;
let mockWeekOwner: string | null | undefined;
const mockNavigate = jest.fn();
jest.mock('../src/hooks/useTeam', () => ({useTeam: () => mockTeam}));
jest.mock('../src/hooks/useTeamWeek', () => ({
  useTeamWeek: (owner: string | null) => {
    mockWeekOwner = owner;
    return mockWeek;
  },
}));
jest.mock('../src/components/work/WorkSessionProvider', () => ({
  useWorkSessions: () => ({now: mockNow}),
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
  useNavigation: () => ({navigate: mockNavigate}),
}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {uid: 'owner'},
}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));

const HOUR = 3600000;
// Wednesday Dec 30 2026, 10 AM local; the week starts Monday Dec 28.
const mockNow = new Date(2026, 11, 30, 10).getTime();
const NOW = mockNow;
const WEEK = startOfWorkWeek(NOW);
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
const running = (id: string, who: string, start: number) =>
  shift(id, who, start, 0, {status: 'active', endedAt: null, durationMs: 0});

describe('summarizeTeamWeek', () => {
  const sessions: any[] = [
    shift('j1', 'jess', at(28, 8), 8),
    shift('j2', 'jess', at(29, 8), 9),
    running('j3', 'jess', NOW - 2 * HOUR),
    shift('m1', 'mark', at(28, 9), 6),
    shift('m2', 'mark', at(29, 9), 0, {status: 'needsReview'}),
    shift('m3', 'mark', at(29, 16), 3, {status: 'discarded', durationMs: 0}),
    // Started Sunday night, still running Monday morning: clocked in, but last week's hours.
    running('a1', 'aisha', at(27, 23)),
  ];

  it('totals each employee and the team, with running shifts counted live', () => {
    const now = at(28, 5);
    const early = summarizeTeamWeek(sessions.slice(6), WEEK, now);
    expect(early.clockedInCount).toBe(1);
    expect(early.totalMs).toBe(0);
    expect(early.workers.get('aisha')?.running?.id).toBe('a1');

    const summary = summarizeTeamWeek(sessions, WEEK, NOW);
    expect(summary.workers.get('jess')).toMatchObject({
      weekMs: 19 * HOUR,
      reviewCount: 0,
    });
    expect(summary.workers.get('jess')?.running?.id).toBe('j3');
    expect(summary.workers.get('mark')).toMatchObject({
      weekMs: 6 * HOUR,
      reviewCount: 1,
      running: null,
    });
    expect(summary.totalMs).toBe(25 * HOUR);
    expect(summary.reviewCount).toBe(1);
    // Aisha's shift passed its automatic stop: no longer clocked in.
    expect(summary.clockedInCount).toBe(1);
  });

  it('never shows anyone clocked in on a past week', () => {
    const past = summarizeTeamWeek(
      [running('x', 'jess', NOW - HOUR)] as any,
      shiftWorkWeek(WEEK, -1),
      NOW,
    );
    expect(past.clockedInCount).toBe(0);
  });
});

describe('Dashboard Team card', () => {
  let renderer: Renderer.ReactTestRenderer;
  const text = () =>
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat(Infinity)
      .join(' ');
  const render = async () => {
    await act(async () => {
      renderer = Renderer.create(<TeamDashboardCard />);
    });
  };
  beforeEach(() => {
    mockNavigate.mockReset();
    mockTeam = {employees: [], invites: [], loading: false};
    mockWeek = {sessions: [], error: ''};
  });

  it('invites the owner to add employees when there is no team', async () => {
    await render();
    expect(text()).toContain('Add your employees');
    expect(mockWeekOwner).toBeNull();
  });

  it('shows invites waiting before anyone has joined', async () => {
    mockTeam.invites = [{code: 'A'}, {code: 'B'}];
    await render();
    expect(text()).toContain('Waiting for employees to join');
    expect(text()).toMatch(/2 invites\s+waiting/);
  });

  it("shows this week's team hours, who is clocked in and what needs review", async () => {
    mockTeam.employees = [{uid: 'jess'}, {uid: 'mark'}, {uid: 'aisha'}];
    mockTeam.invites = [{code: 'A'}];
    mockWeek = {
      sessions: [
        shift('j1', 'jess', at(28, 8), 8),
        running('j2', 'jess', NOW - 2 * HOUR),
        shift('m1', 'mark', at(29, 9), 0, {status: 'needsReview'}),
      ],
      error: '',
    };
    await render();
    const card = text();
    expect(card).toContain('10h 0m');
    expect(card).toContain('this week');
    expect(card).toContain(
      '1 clocked in now · 3 employees · 1 to review · 1 invite waiting',
    );
    expect(mockWeekOwner).toBe('owner');
  });

  it('says so when no one is clocked in', async () => {
    mockTeam.employees = [{uid: 'jess'}];
    await render();
    expect(text()).toContain('No one clocked in · 1 employee');
  });
});

describe('Dashboard Team card destination', () => {
  it('opens Team Hours once there are employees, and Team (to add them) before', async () => {
    let renderer: Renderer.ReactTestRenderer;
    const tap = async () => {
      await act(async () => {
        renderer.root
          .findAllByType(TouchableOpacity)
          .find(node => node.props.accessibilityLabel === 'Team')!
          .props.onPress();
      });
    };
    mockNavigate.mockReset();
    mockWeek = {sessions: [], error: ''};
    mockTeam = {employees: [], invites: [], loading: false};
    await act(async () => {
      renderer = Renderer.create(<TeamDashboardCard />);
    });
    await tap();
    expect(mockNavigate).toHaveBeenLastCalledWith('Team');
    mockTeam = {employees: [{uid: 'jess'}], invites: [], loading: false};
    await act(async () => {
      renderer.update(<TeamDashboardCard />);
    });
    await tap();
    expect(mockNavigate).toHaveBeenLastCalledWith('TeamHours');
  });
});

describe('Dashboard Team card: adding people', () => {
  const addButton = (renderer: Renderer.ReactTestRenderer) =>
    renderer.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.accessibilityLabel === 'Add employee');

  it('keeps "Add" one tap away once the team has started', async () => {
    let renderer!: Renderer.ReactTestRenderer;
    mockNavigate.mockReset();
    mockWeek = {sessions: [running('j2', 'jess', NOW - HOUR)], error: ''};
    mockTeam = {employees: [{uid: 'jess'}], invites: [], loading: false};
    await act(async () => {
      renderer = Renderer.create(<TeamDashboardCard />);
    });
    await act(async () => {
      addButton(renderer)!.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith('AddEmployee');
  });

  it('has no separate Add before the first employee (the card itself adds)', async () => {
    let renderer!: Renderer.ReactTestRenderer;
    mockTeam = {employees: [], invites: [], loading: false};
    await act(async () => {
      renderer = Renderer.create(<TeamDashboardCard />);
    });
    expect(addButton(renderer)).toBeUndefined();
  });
});
