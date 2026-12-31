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
