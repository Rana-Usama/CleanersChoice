import {
  acceptInvite,
  isRetryableTeamError,
  previewInvite,
  TeamServiceError,
} from '../src/services/teamService';

jest.mock('@react-native-firebase/app', () => ({
  app: () => ({options: {projectId: 'demo'}}),
}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {getIdToken: async () => 'token'},
}));
jest.mock('@react-native-firebase/firestore', () => () => ({
  collection: () => ({doc: () => ({id: 'generated'})}),
}));

const reply = (status: number, body: any) =>
  jest
    .fn()
    .mockResolvedValue({ok: status < 300, status, json: async () => body});

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it('posts to teamOperation with the ID token and returns the preview', async () => {
  const preview = {
    companyId: 'owner',
    companyName: 'Sparkle',
    inviteName: 'Jess',
    expiresAt: 1,
  };
  global.fetch = reply(200, {result: {action: 'previewInvite', preview}});
  expect(await previewInvite('K7PM4XQ2')).toEqual(preview);
  const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe('https://us-central1-demo.cloudfunctions.net/teamOperation');
  expect(init.headers.Authorization).toBe('Bearer token');
  expect(JSON.parse(init.body)).toEqual({
    action: 'previewInvite',
    requestId: 'generated',
    code: 'K7PM4XQ2',
  });
});

it('passes the server error through and marks it as not retryable', async () => {
  global.fetch = reply(409, {
    error: {
      code: 'failed-precondition',
      message: 'This code has already been used.',
    },
  });
  const error = await acceptInvite({
    code: 'K7PM4XQ2',
    requestId: 'req00001',
  }).catch(e => e);
  expect(error).toBeInstanceOf(TeamServiceError);
  expect(error).toMatchObject({
    code: 'failed-precondition',
    message: 'This code has already been used.',
  });
  expect(isRetryableTeamError(error)).toBe(false);
});

it('turns network failures and unexpected replies into retryable errors', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
  const offline = await acceptInvite({
    code: 'K7PM4XQ2',
    requestId: 'req00001',
  }).catch(e => e);
  expect(offline.code).toBe('unavailable');
  expect(isRetryableTeamError(offline)).toBe(true);
  global.fetch = reply(200, {result: {action: 'createInvite'}});
  const wrong = await acceptInvite({
    code: 'K7PM4XQ2',
    requestId: 'req00001',
  }).catch(e => e);
  expect(wrong.code).toBe('unavailable');
});
