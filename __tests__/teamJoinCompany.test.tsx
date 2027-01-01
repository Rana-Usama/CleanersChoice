import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TextInput, TouchableOpacity} from 'react-native';
import JoinCompany from '../src/screens/employeeflow/JoinCompany';

const mockPreview = jest.fn();
const mockAccept = jest.fn();
let mockIds = 0;
jest.mock('../src/services/teamService', () => {
  const actual = jest.requireActual('../src/services/teamService');
  return {
    TeamServiceError: actual.TeamServiceError,
    isRetryableTeamError: actual.isRetryableTeamError,
    createTeamRequestId: () => `request${++mockIds}`,
    previewInvite: (code: string) => mockPreview(code),
    acceptInvite: (input: any) => mockAccept(input),
  };
});
jest.mock('@react-native-firebase/app', () => ({app: () => ({options: {}})}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {uid: 'jess', email: 'jess@mail.com'},
}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
jest.mock('../src/utils/signOut', () => ({signOutUser: jest.fn()}));
jest.mock('../src/utils/ExitApp', () => ({useExitAppOnBack: () => undefined}));
jest.mock('../src/utils/ToastMessage', () => ({showToast: jest.fn()}));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-responsive-fontsize', () => ({
  RFPercentage: (value: number) => value,
}));
jest.mock('react-native-keyboard-aware-scroll-view', () => {
  const {ScrollView} = jest.requireActual('react-native');
  return {KeyboardAwareScrollView: ScrollView};
});
jest.mock('react-native-safe-area-context', () => {
  const {View} = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
  };
});

const {TeamServiceError} = jest.requireActual('../src/services/teamService');
const navigation = {reset: jest.fn()};
let renderer: Renderer.ReactTestRenderer;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
const input = () => renderer.root.findByType(TextInput);
const press = async (label: string) => {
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
const type = async (value: string) => {
  await act(async () => {
    input().props.onChangeText(value);
  });
};

beforeEach(async () => {
  mockIds = 0;
  mockPreview.mockReset().mockResolvedValue({
    companyId: 'owner',
    companyName: 'Sparkle Home Cleaning',
    inviteName: 'Jessica Lee',
    expiresAt: Date.UTC(2027, 0, 6, 12),
  });
  mockAccept.mockReset().mockResolvedValue('owner');
  navigation.reset.mockReset();
  await act(async () => {
    renderer = Renderer.create(<JoinCompany navigation={navigation} />);
  });
});

it('formats the typed code, previews the company, then joins and opens Employee Home', async () => {
  await type('k7pm 4xq2');
  expect(input().props.value).toBe('K7PM-4XQ2');
  await press('Continue');
  expect(mockPreview).toHaveBeenCalledWith('K7PM4XQ2');
  expect(text()).toContain('Sparkle Home Cleaning');
  expect(text()).toContain('Jessica Lee');
  await press('Join team');
  expect(mockAccept).toHaveBeenCalledWith({
    code: 'K7PM4XQ2',
    requestId: 'request1',
  });
  expect(navigation.reset).toHaveBeenCalledWith({
    index: 0,
    routes: [{name: 'EmployeeHome'}],
  });
});

it('shows the server message when a code cannot be previewed', async () => {
  mockPreview.mockRejectedValue(
    new TeamServiceError(
      'failed-precondition',
      'This code has expired. Ask your manager for a new one.',
    ),
  );
  await type('K7PM4XQ2');
  await press('Continue');
  expect(text()).toContain('This code has expired');
  expect(input()).toBeTruthy();
});

it('rejects letters that are never used in codes', async () => {
  await type('K7PM4XQ0');
  await press('Continue');
  expect(mockPreview).not.toHaveBeenCalled();
  expect(text()).toContain('Enter the 8-character code from your manager.');
});

it('retries a failed join with the same request id so it can never join twice', async () => {
  await type('K7PM4XQ2');
  await press('Continue');
  mockAccept.mockRejectedValueOnce(
    new TeamServiceError('unavailable', 'Could not reach the server.'),
  );
  await press('Join team');
  expect(text()).toContain('Could not reach the server.');
  await press('Join team');
  expect(mockAccept.mock.calls.map(call => call[0].requestId)).toEqual([
    'request1',
    'request1',
  ]);
  expect(navigation.reset).toHaveBeenCalledWith({
    index: 0,
    routes: [{name: 'EmployeeHome'}],
  });
});

it('goes back to the code field when the code was used in the meantime', async () => {
  await type('K7PM4XQ2');
  await press('Continue');
  mockAccept.mockRejectedValueOnce(
    new TeamServiceError(
      'failed-precondition',
      'This code has already been used.',
    ),
  );
  await press('Join team');
  expect(text()).toContain('This code has already been used.');
  expect(input().props.value).toBe('K7PM-4XQ2');
  expect(navigation.reset).not.toHaveBeenCalled();
});

it('explains a removal when the navigator sends a removed employee here', async () => {
  await act(async () => {
    renderer.update(
      <JoinCompany navigation={navigation} route={{params: {removed: true}}} />,
    );
  });
  expect(text()).toContain('You were removed from your team');
});

it('says "You left your team" (not "removed") after leaving on purpose', async () => {
  await act(async () => {
    renderer.update(
      <JoinCompany
        navigation={navigation}
        route={{params: {left: true, removed: true}}}
      />,
    );
  });
  expect(text()).toContain('You left your team');
  expect(text()).not.toContain('You were removed');
});
