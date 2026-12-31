import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TouchableOpacity} from 'react-native';
import {WorkClockCard} from '../src/components/work/WorkClockCard';
import {CLEANER_INSTRUCTIONS_VERSION} from '../src/constants/cleanerInstructions';

let mockWork: any;
let mockWeek: ((sessions: any[]) => void) | null = null;
jest.mock('../src/components/work/WorkSessionProvider', () => ({
  useWorkSessions: () => mockWork,
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {uid: 'me'},
}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
jest.mock('../src/services/workSessionService', () => ({
  subscribeWorkSessions: (_range: any, changed: any) => {
    mockWeek = changed;
    return jest.fn();
  },
}));

const NOW = new Date(2026, 11, 30, 10).getTime();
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
    .find(item => item.props.accessibilityLabel === label)!;
const render = async () => {
  await act(async () => {
    renderer = Renderer.create(<WorkClockCard />);
  });
};

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  mockWeek = null;
  mockWork = {
    uid: 'me',
    enabled: true,
    ready: true,
    hasHistory: true,
    now: NOW,
    current: null,
    reviews: [],
    busy: false,
    pending: false,
    error: '',
    user: {
      role: 'Cleaner',
      name: 'Cleaner',
      phone: '+1-321-659-6898',
      serviceLocation: {
        city: 'Austin',
        state: 'TX',
        latitude: 30,
        longitude: -97,
      },
      instructionsAccepted: true,
      instructionsVersionAccepted: CLEANER_INSTRUCTIONS_VERSION,
      subscriptionEndDate: NOW + 86400000,
    },
    clockIn: jest.fn().mockResolvedValue(true),
    stop: jest.fn().mockResolvedValue(true),
    review: jest.fn().mockResolvedValue(true),
    retry: jest.fn(),
  };
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  jest.useRealTimers();
});

it('clocks in with one tap and shows today and this week once loaded', async () => {
  await render();
  expect(text()).toContain('Not clocked in');
  expect(text()).toContain('—');
  await act(async () => {
    mockWeek?.([
      {
        id: 'a',
        cleanerId: 'me',
        status: 'confirmed',
        startedAt: NOW - 3 * HOUR,
        durationMs: 2 * HOUR,
      },
      {
        id: 'b',
        cleanerId: 'me',
        status: 'confirmed',
        startedAt: NOW - 30 * HOUR,
        durationMs: 5 * HOUR,
      },
    ]);
  });
  expect(text()).toContain('2h 0m');
  expect(text()).toContain('7h 0m');
  await act(async () => button('Clock In').props.onPress());
  expect(mockWork.clockIn).toHaveBeenCalledTimes(1);
});

it('shows a live timer and clocks out while working', async () => {
  mockWork.current = {
    id: 'shift',
    cleanerId: 'me',
    status: 'active',
    source: 'clock',
    startedAt: NOW - 90 * 60000,
    autoStopAt: NOW + 10 * HOUR,
  };
  await render();
  expect(text()).toContain('Clocked in at');
  expect(text()).toContain('01:30:00');
  expect(button('Clock In')).toBeUndefined();
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  expect(text()).toContain('01:30:05');
  await act(async () => button('Clock Out').props.onPress());
  expect(mockWork.stop).toHaveBeenCalledTimes(1);
});

it('asks for the real finish of an auto-stopped session before the next clock-in', async () => {
  const stopped = {
    id: 'old',
    cleanerId: 'me',
    status: 'needsReview',
    source: 'clock',
    startedAt: NOW - 30 * HOUR,
    autoStopAt: NOW - 18 * HOUR,
  };
  mockWork.current = stopped;
  mockWork.reviews = [stopped];
  await render();
  expect(text()).toContain("You didn't clock out");
  expect(button('Clock In').props.disabled).toBe(true);
  await act(async () =>
    button('Fix the session you did not clock out of').props.onPress(),
  );
  expect(mockWork.review).toHaveBeenCalledWith(stopped);
});

it('explains why clock-in is unavailable without a subscription', async () => {
  mockWork.user.subscriptionEndDate = NOW - 1000;
  await render();
  expect(button('Clock In').props.disabled).toBe(true);
  expect(text()).toContain('Renew your subscription');
});
