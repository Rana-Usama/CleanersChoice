import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Share, Text, TextInput, TouchableOpacity} from 'react-native';
import Team from '../src/screens/cleanerflow/team/Team';
import AddEmployee from '../src/screens/cleanerflow/team/AddEmployee';
import {inviteExpiryLabel, inviteShareMessage} from '../src/utils/teamInvite';

const DAY = 24 * 3600000;
const NOW = Date.UTC(2026, 11, 31, 12);
const listeners: Record<string, (value: any) => void> = {};
const mockRemove = jest.fn();
const mockResend = jest.fn();
const mockCancel = jest.fn();
const mockCreate = jest.fn();
let mockIds = 0;
jest.mock('../src/services/teamService', () => {
  const actual = jest.requireActual('../src/services/teamService');
  const listen = (key: string) => (_owner: string, onData: any) => {
    listeners[key] = onData;
    return () => undefined;
  };
  return {
    TeamServiceError: actual.TeamServiceError,
    isRetryableTeamError: actual.isRetryableTeamError,
    createTeamRequestId: () => `request${++mockIds}`,
    subscribeCompany: listen('company'),
    subscribeMembers: listen('members'),
    subscribeOpenInvites: listen('invites'),
    removeEmployee: (input: any) => mockRemove(input),
    resendInvite: (input: any) => mockResend(input),
    cancelInvite: (input: any) => mockCancel(input),
    createInvite: (input: any) => mockCreate(input),
    getCompanyName: async () => 'Sparkle Home Cleaning',
  };
});
jest.mock('@react-native-firebase/app', () => ({app: () => ({options: {}})}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {uid: 'owner'},
}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
// Confirm dialogs: press the destructive button straight away.
jest.mock('../src/components/AlertProvider', () => ({
  useAppAlert: () => ({
    showAlert: ({buttons}: any) =>
      buttons.find((b: any) => b.style === 'destructive')?.onPress?.(),
  }),
}));
jest.mock('../src/utils/ToastMessage', () => ({showToast: jest.fn()}));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-responsive-fontsize', () => ({
  RFPercentage: (value: number) => value,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

const navigation = {navigate: jest.fn(), goBack: jest.fn()};
let renderer: Renderer.ReactTestRenderer;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
const byLabel = (label: string) =>
  renderer.root.findAll(
    node => node.props.accessibilityLabel === label && node.props.onPress,
  )[0];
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
const push = async (key: string, value: any) => {
  await act(async () => {
    listeners[key](value);
  });
};
const member = (uid: string, name: string) => ({
  uid,
  name,
  companyId: 'owner',
  role: 'employee',
  status: 'active',
  joinedAt: NOW - DAY,
  inviteCode: 'AAAA2222',
  removedAt: null,
  removedBy: null,
  updatedAt: NOW,
});
const invite = (code: string, name: string, expiresAt = NOW + 6 * DAY) => ({
  code,
  name,
  companyId: 'owner',
  email: null,
  phone: '+15551234567',
  status: 'open',
  createdAt: NOW - DAY,
  expiresAt,
  acceptedBy: null,
  acceptedAt: null,
  cancelledAt: null,
  replacesCode: null,
});

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  mockIds = 0;
  [
    mockRemove,
    mockResend,
    mockCancel,
    mockCreate,
    navigation.navigate,
    navigation.goBack,
  ].forEach(fn => fn.mockReset());
  jest
    .spyOn(Share, 'share')
    .mockResolvedValue({action: Share.sharedAction} as any);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('invite helpers', () => {
  it('labels expiry and writes a share message with the formatted code', () => {
    expect(
      inviteExpiryLabel({status: 'open', expiresAt: NOW + DAY}, NOW),
    ).toMatch(/^Expires /);
    expect(inviteExpiryLabel({status: 'open', expiresAt: NOW}, NOW)).toBe(
      'Expired',
    );
    const message = inviteShareMessage({
      name: 'Jessica Lee',
      companyName: 'Sparkle',
      code: 'K7PM4XQ2',
      expiresAt: NOW,
    });
    expect(message).toContain('Hi Jessica, join Sparkle on CleanersChoice');
    expect(message).toContain('Enter code K7PM-4XQ2');
    expect(message).toContain('Employee / Join My Team');
    expect(message).toContain(
      'iPhone: https://apps.apple.com/app/cleaners-choice/id6752724129',
    );
    expect(message).toContain(
      'Android: https://play.google.com/store/apps/details?id=com.cleanerschoice',
    );
  });
});

describe('Team screen', () => {
  const render = async () => {
    await act(async () => {
      renderer = Renderer.create(<Team navigation={navigation} />);
    });
  };

  it('shows the empty state with a way to add the first employee', async () => {
    await render();
    await push('company', null);
    await push('members', []);
    await push('invites', []);
    expect(text()).toContain('Build your team');
    await pressText('Add employee');
    expect(navigation.navigate).toHaveBeenCalledWith('AddEmployee');
  });

  it('links to Team Hours once there are employees', async () => {
    await render();
    await push('company', {name: 'Sparkle'});
    await push('members', [member('jess', 'Jessica Lee')]);
    await push('invites', []);
    await act(async () => {
      byLabel('Team Hours').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TeamHours');
  });

  it('lists active employees and open invites, hiding removed members and the owner', async () => {
    await render();
    await push('company', {name: 'Sparkle Home Cleaning'});
    await push('members', [
      member('jess', 'Jessica Lee'),
      {...member('gone', 'Gone'), status: 'removed'},
      {...member('owner', 'Harrison'), role: 'owner'},
    ]);
    await push('invites', [
      invite('K7PM4XQ2', 'Sam'),
      invite('ZZZZ2222', 'Old', NOW - 1),
    ]);
    const screen = text();
    expect(screen).toMatch(/Employees ·\s+1/);
    expect(screen).toContain('Jessica Lee');
    expect(screen).not.toContain('Gone');
    expect(screen).not.toContain('Harrison');
    expect(screen).toMatch(/Invited ·\s+2/);
    expect(screen).toContain('K7PM-4XQ2');
    expect(screen).toContain('Waiting to join');
    expect(screen).toContain('Expired');
  });

  it('flags an employee who used another invite and marks email-locked invites', async () => {
    await render();
    await push('company', {name: 'Sparkle'});
    await push('members', [
      {...member('sam', 'Sam Ray'), invitedAs: 'Jessica Lee'},
      {...member('jess', 'Jessica Lee'), invitedAs: 'Jessica'},
    ]);
    await push('invites', [
      {...invite('K7PM4XQ2', 'Ann'), email: 'ann@mail.com'},
    ]);
    const screen = text();
    expect(screen.match(/Used the invite for/g)).toHaveLength(1);
    expect(screen).toContain('Jessica Lee');
    expect(screen).toMatch(/Only\s+ann@mail.com\s+can use this code/);
    await pressText('Share');
    expect((Share.share as jest.Mock).mock.calls[0][0].message).toContain(
      '2. Sign up with ann@mail.com',
    );
  });

  it('shares, resends, cancels and removes with one request id per action', async () => {
    await render();
    await push('company', {name: 'Sparkle Home Cleaning'});
    await push('members', [member('jess', 'Jessica Lee')]);
    await push('invites', [
      invite('K7PM4XQ2', 'Sam'),
      invite('ZZZZ2222', 'Old', NOW - 1),
    ]);

    await pressText('Share');
    expect((Share.share as jest.Mock).mock.calls[0][0].message).toContain(
      'Enter code K7PM-4XQ2',
    );

    mockResend.mockResolvedValue({});
    await pressText('New code');
    expect(mockResend).toHaveBeenCalledWith({
      requestId: 'request1',
      code: 'ZZZZ2222',
    });

    mockCancel.mockResolvedValue({});
    await act(async () => {
      await byLabel('Cancel invite for Sam').props.onPress();
    });
    expect(mockCancel).toHaveBeenCalledWith({
      requestId: 'request2',
      code: 'K7PM4XQ2',
    });

    mockRemove.mockResolvedValue({});
    await act(async () => {
      await byLabel('Remove Jessica Lee').props.onPress();
    });
    expect(mockRemove).toHaveBeenCalledWith({
      requestId: 'request3',
      memberId: 'jess',
    });
  });

  it('reuses the request id when a remove fails on the network', async () => {
    const {TeamServiceError} = jest.requireActual(
      '../src/services/teamService',
    );
    await render();
    await push('company', {name: 'Sparkle'});
    await push('members', [member('jess', 'Jessica Lee')]);
    await push('invites', []);
    mockRemove
      .mockRejectedValueOnce(new TeamServiceError('unavailable', 'offline'))
      .mockResolvedValue({});
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        await byLabel('Remove Jessica Lee').props.onPress();
      });
    }
    expect(mockRemove.mock.calls.map(call => call[0].requestId)).toEqual([
      'request1',
      'request1',
    ]);
  });
});

describe('Add employee sheet', () => {
  const render = async () => {
    await act(async () => {
      renderer = Renderer.create(<AddEmployee navigation={navigation} />);
    });
  };
  const type = async (label: string, value: string) => {
    const input = renderer.root
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === label)!;
    await act(async () => {
      input.props.onChangeText(value);
    });
  };

  it('needs a name and a valid optional email before creating', async () => {
    await render();
    await pressText('Create invite');
    expect(mockCreate).not.toHaveBeenCalled();
    expect(text()).toContain("Enter the employee's name.");
    await type('Full name', 'Jessica Lee');
    await type('Email (optional)', 'not-an-email');
    await pressText('Create invite');
    expect(mockCreate).not.toHaveBeenCalled();
    expect(text()).toContain('Enter a valid email or leave it empty.');
  });

  it('creates the invite, shows the code and shares it', async () => {
    mockCreate.mockResolvedValue(invite('K7PM4XQ2', 'Jessica Lee'));
    await render();
    await type('Full name', '  Jessica Lee ');
    await type('Phone (optional)', '+1 555 123 4567');
    await pressText('Create invite');
    expect(mockCreate).toHaveBeenCalledWith({
      requestId: 'request1',
      name: '  Jessica Lee ',
      phone: '+1 555 123 4567',
      email: null,
    });
    expect(text()).toContain('Invite ready');
    expect(text()).toContain('K7PM-4XQ2');
    await pressText('Share invite');
    expect((Share.share as jest.Mock).mock.calls[0][0].message).toContain(
      'join Sparkle Home Cleaning',
    );
    await pressText('Done');
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows the server message, e.g. a lapsed subscription', async () => {
    const {TeamServiceError} = jest.requireActual(
      '../src/services/teamService',
    );
    mockCreate.mockRejectedValue(
      new TeamServiceError(
        'permission-denied',
        'Renew your subscription to add employees.',
      ),
    );
    await render();
    await type('Full name', 'Jessica');
    await pressText('Create invite');
    expect(text()).toContain('Renew your subscription to add employees.');
  });
});
