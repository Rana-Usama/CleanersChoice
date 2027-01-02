import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {
  Linking,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
} from 'react-native';
import {Modal} from 'react-native';
import EmployeeProfile from '../src/screens/employeeflow/EmployeeProfile';
import {signOutUser} from '../src/utils/signOut';
import {showToast} from '../src/utils/ToastMessage';
import {EmployeeAccountError} from '../src/services/employeeAccountService';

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
  EmployeeAccountError: class extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  },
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
  (signOutUser as jest.Mock).mockReset();
  (showToast as jest.Mock).mockReset();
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
    'Logout',
    'Delete Account',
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
  await tap('Delete Account');
  expect(mockAlert.mock.calls[1][0].title).toBe('Clock out first');
  expect(mockLeave).not.toHaveBeenCalled();
});

/** Presses a button by its visible text inside the confirmation pop-up. */
// The confirmation pop-up is the fade Modal (the password sheet is another).
const popup = () =>
  renderer.root
    .findAllByType(Modal)
    .find(node => node.props.animationType === 'fade')!;
const pressInPopup = async (label: string) => {
  const target = popup()
    .findAll(node => typeof node.props.onPress === 'function')
    .reverse()
    .find(node =>
      node
        .findAllByType(Text)
        .some(child => [child.props.children].flat().includes(label)),
    );
  if (!target) {
    throw new Error(`No pop-up button "${label}"`);
  }
  await act(async () => {
    await target.props.onPress();
  });
};
const popupOpen = () => popup().props.visible;

it('logs out after the same confirmation as Settings', async () => {
  await tap('Logout');
  expect(popupOpen()).toBe(true);
  expect(text()).toContain(
    'Are you sure you want to log out from your account?',
  );
  await pressInPopup('Cancel');
  expect(popupOpen()).toBe(false);
  expect(signOutUser).not.toHaveBeenCalled();

  await tap('Logout');
  await pressInPopup('Logout');
  expect(signOutUser).toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith(
    expect.objectContaining({title: 'Logged Out'}),
  );
  expect(mockReset).toHaveBeenCalledWith({
    index: 0,
    routes: [{name: 'SignIn'}],
  });
});

it('deletes with the same confirmation as Settings, using the saved password', async () => {
  mockDelete.mockResolvedValue(undefined);
  await tap('Delete Account');
  expect(popupOpen()).toBe(true);
  expect(text()).toContain(
    'Are you sure you want to permanently delete your account?',
  );
  expect(text()).toContain('stay with the company');
  // No password field in the normal flow.
  expect(renderer.root.findAllByType(TextInput)).toHaveLength(0);
  await pressInPopup('Delete');
  expect(mockDelete).toHaveBeenCalledWith({password: '', companyId: 'owner'});
  expect(showToast).toHaveBeenCalledWith(
    expect.objectContaining({title: 'Account Deleted'}),
  );
  expect(mockReset).toHaveBeenCalledWith({
    index: 0,
    routes: [{name: 'OnBoarding'}],
  });
});

it('cancels the delete confirmation without deleting', async () => {
  await tap('Delete Account');
  await pressInPopup('Cancel');
  expect(popupOpen()).toBe(false);
  expect(mockDelete).not.toHaveBeenCalled();
});

it('asks for the password only when none is saved on this phone', async () => {
  mockDelete
    .mockRejectedValueOnce(
      new (EmployeeAccountError as any)(
        'missing-password',
        'Enter your password to continue.',
      ),
    )
    .mockResolvedValueOnce(undefined);
  await tap('Delete Account');
  await pressInPopup('Delete');
  expect(popupOpen()).toBe(false);
  expect(text()).toContain('Confirm your password');
  await act(async () => {
    renderer.root
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === 'Password')!
      .props.onChangeText('secret1');
  });
  // The sheet's button (the profile row has the same label).
  await act(async () => {
    await renderer.root
      .findAllByType(TouchableOpacity)
      .filter(node => node.props.accessibilityLabel === 'Delete Account')
      .at(-1)!
      .props.onPress();
  });
  expect(mockDelete).toHaveBeenLastCalledWith({
    password: 'secret1',
    companyId: 'owner',
  });
  expect(mockReset).toHaveBeenCalledWith({
    index: 0,
    routes: [{name: 'OnBoarding'}],
  });
});

it('explains an out-of-date saved password', async () => {
  mockDelete.mockRejectedValueOnce(
    new (EmployeeAccountError as any)(
      'wrong-password',
      'That password is not right.',
    ),
  );
  await tap('Delete Account');
  await pressInPopup('Delete');
  expect(text()).toContain('Your saved password is out of date');
});

it('shows other failures as a toast and stays signed in', async () => {
  mockDelete.mockRejectedValueOnce(
    new (EmployeeAccountError as any)(
      'network',
      'No connection. Reconnect and try again.',
    ),
  );
  await tap('Delete Account');
  await pressInPopup('Delete');
  expect(showToast).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Delete Failed',
      message: 'No connection. Reconnect and try again.',
    }),
  );
  expect(text()).not.toContain('Confirm your password');
  expect(mockReset).not.toHaveBeenCalled();
});

it('uses dark status bar icons on the white screen', () => {
  expect(renderer.root.findByType(StatusBar).props.barStyle).toBe(
    'dark-content',
  );
});
