import {deleteEmployeeAccount} from '../src/services/employeeAccountService';

const calls: string[] = [];
const mockReauth = jest.fn();
const mockLeave = jest.fn();
const mockUserDelete = jest.fn();
const mockDocDelete = jest.fn();
const mockSuspend = jest.fn();
const mockResume = jest.fn();
jest.mock('@react-native-firebase/auth', () => {
  const authFn: any = () => ({
    currentUser: {
      uid: 'jess',
      email: 'jess@mail.com',
      reauthenticateWithCredential: (c: any) => mockReauth(c),
      delete: () => mockUserDelete(),
    },
  });
  authFn.EmailAuthProvider = {
    credential: (email: string, password: string) => ({email, password}),
  };
  return {
    __esModule: true,
    default: authFn,
    EmailAuthProvider: authFn.EmailAuthProvider,
  };
});
jest.mock('@react-native-firebase/app', () => ({app: () => ({options: {}})}));
jest.mock('@react-native-firebase/firestore', () => () => ({
  collection: () => ({doc: () => ({delete: () => mockDocDelete()})}),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  multiRemove: async () => undefined,
}));
jest.mock('../src/services/teamService', () => {
  const actual = jest.requireActual('../src/services/teamService');
  return {
    TeamServiceError: actual.TeamServiceError,
    createTeamRequestId: () => 'req00001',
    leaveCompany: (id: string) => mockLeave(id),
  };
});
jest.mock('../src/utils/employeeRoute', () => ({
  markSelfLeave: () => undefined,
  suspendEmployeeGuard: () => mockSuspend(),
  resumeEmployeeGuard: () => mockResume(),
}));
const {TeamServiceError} = jest.requireActual('../src/services/teamService');

beforeEach(() => {
  calls.length = 0;
  [
    mockReauth,
    mockLeave,
    mockUserDelete,
    mockDocDelete,
    mockSuspend,
    mockResume,
  ].forEach(fn => fn.mockReset());
  mockReauth.mockImplementation(async () => calls.push('reauth'));
  mockLeave.mockImplementation(async () => calls.push('leave'));
  mockDocDelete.mockImplementation(async () => calls.push('deleteProfile'));
  mockUserDelete.mockImplementation(async () => calls.push('deleteLogin'));
});

it('re-authenticates, leaves the company, then deletes the profile and the login', async () => {
  await deleteEmployeeAccount({password: 'secret1', companyId: 'owner'});
  expect(mockReauth).toHaveBeenCalledWith({
    email: 'jess@mail.com',
    password: 'secret1',
  });
  expect(calls).toEqual(['reauth', 'leave', 'deleteProfile', 'deleteLogin']);
  expect(mockSuspend).toHaveBeenCalled();
  expect(mockResume).not.toHaveBeenCalled();
});

it('stops before anything is deleted when the password is wrong', async () => {
  mockReauth.mockRejectedValue({code: 'auth/invalid-credential'});
  await expect(
    deleteEmployeeAccount({password: 'nope', companyId: 'owner'}),
  ).rejects.toMatchObject({
    code: 'wrong-password',
    message: 'That password is not right.',
  });
  expect(calls).toEqual([]);
  expect(mockSuspend).not.toHaveBeenCalled();
});

it('goes ahead if the employee had already left, but stops (and resumes the guard) on other errors', async () => {
  mockLeave.mockRejectedValueOnce(
    new TeamServiceError(
      'failed-precondition',
      'You are not part of a company.',
    ),
  );
  await deleteEmployeeAccount({password: 'secret1', companyId: 'owner'});
  expect(calls).toEqual(['reauth', 'deleteProfile', 'deleteLogin']);

  calls.length = 0;
  mockLeave.mockRejectedValueOnce(
    new TeamServiceError('unavailable', 'Could not reach the server.'),
  );
  await expect(
    deleteEmployeeAccount({password: 'secret1', companyId: 'owner'}),
  ).rejects.toMatchObject({
    code: 'unavailable',
  });
  expect(calls).toEqual(['reauth']);
  expect(mockResume).toHaveBeenCalled();
});

it('needs a password when none was saved at sign-in', async () => {
  await expect(
    deleteEmployeeAccount({password: '', companyId: null}),
  ).rejects.toMatchObject({
    code: 'missing-password',
  });
});
