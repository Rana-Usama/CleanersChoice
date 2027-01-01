import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TextInput} from 'react-native';
import TeamEntryEditor from '../src/screens/cleanerflow/team/TeamEntryEditor';

const mockOperate = jest.fn();
let mockIds = 0;
jest.mock('../src/services/workSessionService', () => {
  class WorkSessionServiceError extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return {
    WorkSessionServiceError,
    createWorkSessionRequestId: () => `owner${++mockIds}`,
    operateWorkSession: (request: any) => mockOperate(request),
  };
});
jest.mock('../src/utils/ToastMessage', () => ({showToast: jest.fn()}));
jest.mock('../src/utils/workSessionFlow', () => ({
  ...jest.requireActual('../src/utils/workSessionFlow'),
  deviceWorkTimeZone: () => 'America/New_York',
}));
jest.mock('@react-native-firebase/auth', () => () => ({}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-date-picker', () => 'DatePicker');
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

const HOUR = 3600000;
const NOW = new Date(2026, 11, 31, 15, 7).getTime();
const navigation = {goBack: jest.fn()};
let renderer: Renderer.ReactTestRenderer;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
const button = (label: string) =>
  renderer.root.findAll(
    (node: any) =>
      node.props.accessibilityLabel === label && node.props.onPress,
  )[0];
const press = async (label: string) => {
  await act(async () => {
    await button(label).props.onPress();
  });
};
const type = async (label: string, value: string) => {
  await act(async () => {
    renderer.root
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === label)!
      .props.onChangeText(value);
  });
};
const open = async (params: any) => {
  await act(async () => {
    renderer = Renderer.create(
      <TeamEntryEditor navigation={navigation} route={{params}} />,
    );
  });
};
const existing = {
  workerId: 'jess',
  workerName: 'Jessica Brown',
  sessionId: 's1',
  revision: 3,
  startedAt: NOW - 9 * HOUR,
  endedAt: NOW - HOUR,
  durationMs: 8 * HOUR,
};

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  mockIds = 0;
  mockOperate
    .mockReset()
    .mockResolvedValue({sessionId: 's1', status: 'confirmed'});
  navigation.goBack.mockReset();
});
afterEach(() => {
  act(() => renderer.unmount());
  jest.useRealTimers();
});

it('adds an entry for the employee without needing a reason', async () => {
  await open({mode: 'add', workerId: 'jess', workerName: 'Jessica Brown'});
  expect(text()).toContain('For Jessica Brown · counts right away');
  await press('Add entry');
  expect(mockOperate).toHaveBeenCalledWith({
    action: 'addManual',
    requestId: 'owner1',
    workerId: 'jess',
    reportingTimeZone: 'America/New_York',
    startedAt: new Date(2026, 11, 31, 11, 0).getTime(),
    endedAt: new Date(2026, 11, 31, 15, 0).getTime(),
    note: '',
  });
  expect(navigation.goBack).toHaveBeenCalled();
});

it('corrects times only with a reason, sending the revision it was based on', async () => {
  await open({mode: 'correct', ...existing});
  expect(button('Save correction').props.disabled).toBe(true);
  await type('Reason', '  She left at 5  ');
  await press('Save correction');
  expect(mockOperate).toHaveBeenCalledWith({
    action: 'edit',
    requestId: 'owner1',
    workerId: 'jess',
    sessionId: 's1',
    note: 'She left at 5',
    expectedRevision: 3,
    startedAt: existing.startedAt,
    endedAt: existing.endedAt,
  });
});

it('sets the finish time of a forgotten clock-out', async () => {
  await open({mode: 'fix', ...existing});
  expect(text()).toContain("didn't clock out");
  await type('Reason', 'He texted me');
  await press('Save finish time');
  expect(mockOperate.mock.calls[0][0]).toMatchObject({
    action: 'confirm',
    note: 'He texted me',
  });
});

it('deletes with a reason and explains what is removed', async () => {
  await open({mode: 'delete', ...existing});
  expect(text()).toMatch(/Removes\s+8h 0m/);
  await type('Reason', 'Duplicate');
  await press('Delete entry');
  expect(mockOperate).toHaveBeenCalledWith({
    action: 'discard',
    requestId: 'owner1',
    workerId: 'jess',
    sessionId: 's1',
    note: 'Duplicate',
    expectedRevision: 3,
  });
});

it('shows the server message and retries with a fresh id once the form changes', async () => {
  const {WorkSessionServiceError} = jest.requireMock(
    '../src/services/workSessionService',
  );
  mockOperate.mockRejectedValueOnce(
    new WorkSessionServiceError(
      'failed-precondition',
      'This record changed while you were editing. Close the form and reload it.',
    ),
  );
  await open({mode: 'delete', ...existing});
  await type('Reason', 'Duplicate');
  await press('Delete entry');
  expect(text()).toContain('This record changed while you were editing');
  expect(navigation.goBack).not.toHaveBeenCalled();
  await type('Reason', 'Duplicate entry');
  await press('Delete entry');
  expect(mockOperate.mock.calls.map(call => call[0].requestId)).toEqual([
    'owner1',
    'owner2',
  ]);
});
