import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TouchableOpacity} from 'react-native';
import TeamMemberHours from '../src/screens/cleanerflow/team/TeamMemberHours';
import {entryTag} from '../src/components/work/WeekHoursList';
import {shiftWorkWeek, startOfWorkWeek} from '../src/utils/workWeek';

const mockWeeks = new Map<number, any[]>();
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
  source: 'clock',
  startedAt: start,
  endedAt: start + hours * HOUR,
  durationMs: hours * HOUR,
  autoStopAt: start + 12 * HOUR,
  editHistory: [],
  ...extra,
});

describe('entryTag', () => {
  const edit = (actorRole?: string) => ({action: 'edit', actorRole});
  it('names who added or changed an entry, from the viewer’s side', () => {
    const added = shift('a', 'jess', 0, 1, {source: 'manualOwner'}) as any;
    const mine = shift('b', 'jess', 0, 1, {editHistory: [edit()]}) as any;
    const theirs = shift('c', 'jess', 0, 1, {
      editHistory: [edit(), edit('owner')],
    }) as any;
    expect(entryTag(added)).toBe('Added by manager');
    expect(entryTag(added, 'owner')).toBe('Added by you');
    expect(entryTag(mine)).toBe('Edited');
    expect(entryTag(mine, 'owner')).toBe('Edited by employee');
    expect(entryTag(theirs)).toBe('Edited by manager');
    expect(entryTag(theirs, 'owner')).toBe('Edited by you');
    expect(entryTag(shift('d', 'jess', 0, 1) as any)).toBeNull();
  });
});

describe("One employee's hours (owner)", () => {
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
    mockWeeks.clear();
    mockWeeks.set(WEEK, [
      shift('j1', 'jess', at(28, 8), 8, {
        workDetails: 'Deep clean at 42 Oak St',
      }),
      shift('j2', 'jess', at(29, 9), 4, {source: 'manualOwner'}),
      shift('j3', 'jess', mockNow - 2 * HOUR, 0, {
        status: 'active',
        endedAt: null,
        durationMs: 0,
      }),
      shift('m1', 'mark', at(28, 9), 6),
    ]);
    mockWeeks.set(shiftWorkWeek(WEEK, -1), [shift('p1', 'jess', at(22, 9), 7)]);
    await act(async () => {
      renderer = Renderer.create(
        <TeamMemberHours
          navigation={navigation}
          route={{
            params: {workerId: 'jess', name: 'Jessica Brown', weekStart: WEEK},
          }}
        />,
      );
    });
  });
  afterEach(() => act(() => renderer.unmount()));

  it("shows only this person's week, what they did and who added entries", () => {
    const screen = text();
    expect(screen).toContain('Jessica Brown');
    expect(screen).toContain('14h 0m');
    expect(screen).toContain('3 days worked');
    expect(screen).toMatch(/Clocked in since\s+8:00 AM/);
    expect(screen).toContain('Deep clean at 42 Oak St');
    expect(screen).toContain('Added by you');
    expect(screen).not.toContain('6h 0m');
  });

  it('adds an entry for this person from the header', async () => {
    await act(async () => {
      byLabel('Add entry').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TeamEntryEditor', {
      mode: 'add',
      workerId: 'jess',
      workerName: 'Jessica Brown',
    });
  });

  it('opens an entry in team view and moves between weeks', async () => {
    await act(async () => {
      byLabel('8:00 AM – 4:00 PM').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('WorkSessionDetails', {
      sessionId: 'j1',
      team: true,
      workerName: 'Jessica Brown',
    });
    await act(async () => {
      byLabel('Previous week').props.onPress();
    });
    expect(text()).toContain('7h 0m');
    expect(text()).not.toContain('Clocked in since');
  });
});
