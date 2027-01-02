import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TextInput, TouchableOpacity} from 'react-native';
import EmployeeClock from '../src/screens/employeeflow/EmployeeClock';

let mockWork: any;
let mockWeek: any[] | null = [];
jest.mock('../src/components/work/WorkSessionProvider', () => ({
  useWorkSessions: () => mockWork,
}));
jest.mock('../src/hooks/useWorkWeekSessions', () => ({
  useWorkWeekSessions: () => ({available: true, sessions: mockWeek, error: ''}),
}));
jest.mock('../src/hooks/useCompanyName', () => ({
  useCompanyName: () => 'Sparkle Home Cleaning',
}));
jest.mock('../src/utils/ExitApp', () => ({useExitAppOnBack: () => undefined}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: mockNavigate}),
}));
jest.mock('@react-native-firebase/auth', () => () => ({}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

const NOW = new Date(2026, 11, 31, 9, 30).getTime();
const HOUR = 3600000;
let renderer: Renderer.ReactTestRenderer;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
const button = (label: string) =>
  renderer.root
    .findAllByType(TouchableOpacity)
    .find(node => node.props.accessibilityLabel === label)!;
const pressText = async (label: string) => {
  const target = renderer.root
    .findAllByType(TouchableOpacity)
    .find(node =>
      node
        .findAllByType(Text)
        .some(child => [child.props.children].flat().includes(label)),
    );
  if (!target) {
    throw new Error(`No button "${label}"`);
  }
  await act(async () => {
    await target.props.onPress();
  });
};
const render = async () => {
  await act(async () => {
    renderer = Renderer.create(<EmployeeClock />);
  });
};
const running = (extra: any = {}) => ({
  id: 's1',
  cleanerId: 'jess',
  companyId: 'owner',
  status: 'active',
  source: 'clock',
  startedAt: NOW - 2 * HOUR,
  autoStopAt: NOW + 10 * HOUR,
  ...extra,
});

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  mockWeek = [
    {status: 'confirmed', startedAt: NOW - 24 * HOUR, durationMs: 3 * HOUR},
  ];
  mockWork = {
    uid: 'jess',
    user: {role: 'Employee', name: 'Jessica Lee', companyId: 'owner'},
    enabled: true,
    ready: true,
    companyActive: true,
    current: null,
    reviews: [],
    busy: false,
    pending: false,
    error: '',
    now: NOW,
    clockIn: jest.fn().mockResolvedValue(true),
    stop: jest.fn().mockResolvedValue(true),
    setDetails: jest.fn().mockResolvedValue(true),
    review: jest.fn(),
    retry: jest.fn(),
  };
});
afterEach(() => {
  mockNavigate.mockClear();
  act(() => renderer?.unmount());
  jest.useRealTimers();
});

it('greets the employee with the company name and clocks in with one tap', async () => {
  await render();
  expect(text()).toContain('Sparkle Home Cleaning');
  expect(text()).toContain('Good morning');
  expect(text()).toContain('Jessica');
  expect(text()).toContain('Not clocked in');
  expect(text()).toContain('3h 0m');
  await act(async () => {
    await button('Clock in').props.onPress();
  });
  expect(mockWork.clockIn).toHaveBeenCalled();
});

it('asks what was worked on at clock-out, and saves it with the clock-out', async () => {
  mockWork.current = running();
  await render();
  expect(text()).toContain('Clocked in at');
  expect(text()).toContain('02:00:00');
  await act(async () => {
    await button('Clock out').props.onPress();
  });
  expect(text()).toContain('What did you work on?');
  await act(async () => {
    renderer.root
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === 'Work details')!
      .props.onChangeText('Kitchen and 2 bathrooms');
  });
  await pressText('Save & clock out');
  expect(mockWork.stop).toHaveBeenCalledWith(mockWork.current, {
    workDetails: 'Kitchen and 2 bathrooms',
  });
});

it('lets the employee skip details and still clock out', async () => {
  mockWork.current = running();
  await render();
  await act(async () => {
    await button('Clock out').props.onPress();
  });
  await pressText('Skip and clock out');
  expect(mockWork.stop).toHaveBeenCalledWith(mockWork.current, undefined);
});

it('adds details while clocked in', async () => {
  mockWork.current = running();
  await render();
  await pressText("Add what you're working on");
  await act(async () => {
    renderer.root
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === 'Work details')!
      .props.onChangeText('Windows first');
  });
  await pressText('Save details');
  expect(mockWork.setDetails).toHaveBeenCalledWith(
    mockWork.current,
    'Windows first',
  );
});

it("blocks clock-in with a clear notice while the company's account is inactive", async () => {
  mockWork.companyActive = false;
  await render();
  expect(text()).toContain("Your company's account is inactive");
  expect(button('Clock in').props.disabled).toBe(true);
});

it('does not flash the inactive notice while the company status is loading', async () => {
  mockWork.companyActive = null;
  await render();
  expect(text()).not.toContain('inactive');
  expect(button('Clock in').props.disabled).toBe(true);
});

it('asks to fix a forgotten clock-out before clocking in again', async () => {
  mockWork.reviews = [
    running({status: 'needsReview', startedAt: NOW - 30 * HOUR}),
  ];
  await render();
  expect(text()).toContain("You didn't clock out on");
  expect(button('Clock in').props.disabled).toBe(true);
  await act(async () => {
    await button('Fix the session you did not clock out of').props.onPress();
  });
  expect(mockWork.review).toHaveBeenCalledWith(mockWork.reviews[0]);
});

it('opens the Company tab from the company name', async () => {
  await render();
  await act(async () => {
    await button('Company details').props.onPress();
  });
  expect(mockNavigate).toHaveBeenCalledWith('EmployeeCompany');
});

it('keeps the header inside the scroll view so the status pill is never clipped', async () => {
  await render();
  const {ScrollView} = jest.requireActual('react-native');
  const scroll = renderer.root.findByType(ScrollView);
  expect(scroll.findAllByType('LinearGradient' as any)).toHaveLength(1);
  expect(
    scroll
      .findAllByType(Text)
      .some(node => node.props.children === 'Not clocked in'),
  ).toBe(true);
});

it("lists today's shifts, newest first, with the running one live", async () => {
  mockWeek = [
    {status: 'confirmed', startedAt: NOW - 24 * HOUR, durationMs: 3 * HOUR},
    {
      id: 'a',
      status: 'confirmed',
      startedAt: NOW - 3 * HOUR, // 6:30 AM
      endedAt: NOW - 2.5 * HOUR, // 7:00 AM
      durationMs: 0.5 * HOUR,
      workDetails: 'Kitchen prep',
    },
  ];
  mockWork.current = running({startedAt: NOW - HOUR}); // 8:30 AM
  await render();
  const screen = text();
  expect(screen).toContain("Today's activity");
  expect(screen).toMatch(/8:30 AM\s+–\s+now/);
  expect(screen).toMatch(/6:30 AM\s+–\s+7:00 AM/);
  expect(screen).toContain('Kitchen prep');
  expect(screen).toContain('0h 30m');
  expect(screen.indexOf('8:30 AM')).toBeLessThan(screen.indexOf('6:30 AM'));
  // Yesterday's shift is not in today's list.
  expect(screen).not.toContain('No shifts yet today');
});

it('shows an empty state, and links to My Hours and Profile', async () => {
  await render();
  expect(text()).toContain('No shifts yet today');
  await pressText('See all hours');
  await act(async () => {
    await button('This week hours').props.onPress();
    await button('Your profile').props.onPress();
  });
  expect(mockNavigate.mock.calls.map(call => call[0])).toEqual([
    'EmployeeHours',
    'EmployeeHours',
    'EmployeeProfile',
  ]);
  expect(text()).toContain('JL'); // initials avatar
});
