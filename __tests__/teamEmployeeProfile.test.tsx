import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Linking, Text, TextInput, TouchableOpacity} from 'react-native';
import EmployeeProfile from '../src/screens/employeeflow/EmployeeProfile';

let mockWork: any;
const mockReset = jest.fn();
const mockLeave = jest.fn();
const mockDelete = jest.fn();
const mockAlert = jest.fn();
jest.mock('../src/components/work/WorkSessionProvider', () => ({
  useWorkSessions: () => mockWork,
}));
jest.mock('../src/hooks/useCompanyName', () => ({
  useCompanyName: () => 'Sparkle Home Cleaning',
}));
jest.mock('../src/components/AlertProvider', () => ({
  useAppAlert: () => ({showAlert: (options: any) => mockAlert(options)}),
}));
jest.mock('../src/services/employeeAccountService', () => ({
  EmployeeAccountError: class extends Error {},
  leaveTeam: (id: string) => mockLeave(id),
  deleteEmployeeAccount: (input: any) => mockDelete(input),
}));
jest.mock('../src/services/teamService', () => {
  class TeamServiceError extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return {
    TeamServiceError,
    createTeamRequestId: () => 'leave0001',
    isRetryableTeamError: (e: any) => e?.code === 'unavailable',
  };
});
jest.mock('../src/utils/signOut', () => ({signOutUser: jest.fn()}));
jest.mock('../src/utils/ToastMessage', () => ({showToast: jest.fn()}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({reset: mockReset}),
}));
jest.mock('@react-native-firebase/auth', () => () => ({currentUser: null}));
jest.mock('react-native-safe-area-context', () => {
  const {View} = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
  };
});

let renderer: Renderer.ReactTestRenderer;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
const tap = async (label: string) => {
  const target = renderer.root
    .findAllByType(TouchableOpacity)
    .find(node => node.props.accessibilityLabel === label);
  if (!target) {
    throw new Error(`No button "${label}"`);
  }
  await act(async () => {
    await target.props.onPress();
  });
};
const pressAlertButton = async (style: string) => {
  const {buttons} = mockAlert.mock.calls.at(-1)[0];
  await act(async () => {
    await buttons.find((b: any) => b.style === style).onPress();
  });
};

beforeEach(async () => {
  [mockReset, mockLeave, mockDelete, mockAlert].forEach(fn => fn.mockReset());
  mockWork = {
    uid: 'jess',
    user: {
      role: 'Employee',
      name: 'Jessica Lee',
      email: 'jess@mail.com',
      companyId: 'owner',
    },
    current: null,
  };
  await act(async () => {
    renderer = Renderer.create(<EmployeeProfile />);
  });
});

it('shows the employee, their company and the account options', () => {
  const screen = text();
  [
    'Jessica Lee',
    'jess@mail.com',
    'Sparkle Home Cleaning',
    'Notifications',
    'Leave company',
    'Sign out',
    'Delete account',
  ].forEach(label => expect(screen).toContain(label));
});

it("opens the phone's notification settings", async () => {
  const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  await tap('Notifications');
  expect(open).toHaveBeenCalled();
});

it('confirms, leaves and opens Join Company with the "left" notice', async () => {
  mockLeave.mockResolvedValue(undefined);
  await tap('Leave company');
  expect(mockAlert.mock.calls[0][0].title).toBe('Leave Sparkle Home Cleaning?');
  await pressAlertButton('destructive');
  expect(mockLeave).toHaveBeenCalledWith('leave0001');
  expect(mockReset).toHaveBeenCalledWith({
    index: 0,
    routes: [{name: 'JoinCompany', params: {left: true}}],
  });
});

it('asks to clock out first before leaving or deleting', async () => {
  mockWork.current = {status: 'active', cleanerId: 'jess'};
  await act(async () => {
    renderer.update(<EmployeeProfile />);
  });
  await tap('Leave company');
  expect(mockAlert.mock.calls[0][0].title).toBe('Clock out first');
  await tap('Delete account');
  expect(mockAlert.mock.calls[1][0].title).toBe('Clock out first');
  expect(mockLeave).not.toHaveBeenCalled();
});

it('deletes the account only with the password, then returns to the start', async () => {
  mockDelete.mockResolvedValue(undefined);
  await tap('Delete account');
  expect(text()).toContain('Delete your account?');
  expect(text()).toContain('stay with the company');
  await act(async () => {
    renderer.root
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === 'Password')!
      .props.onChangeText('secret1');
  });
  await tap('Delete my account');
  expect(mockDelete).toHaveBeenCalledWith({
    password: 'secret1',
    companyId: 'owner',
  });
  expect(mockReset).toHaveBeenCalledWith({
    index: 0,
    routes: [{name: 'OnBoarding'}],
  });
});
