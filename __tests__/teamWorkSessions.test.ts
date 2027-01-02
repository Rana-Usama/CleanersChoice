import {executeWorkSessionOperation} from '../functions/src/workSessions/operations';
import {
  DEFAULT_WORK_SESSION_CONFIG,
  HOUR_MS,
  WorkSession,
} from '../functions/src/workSessions/model';
import {Store} from './helpers/workSessionStore';

const BASE = Date.UTC(2026, 11, 31, 14);
let store: Store;
let now: number;
let ids = 0;
const run = (request: any, uid = 'jess') =>
  executeWorkSessionOperation(
    store as any,
    uid,
    {requestId: `team${String(++ids).padStart(6, '0')}`, ...request},
    () => now,
  );
const clockIn = (uid = 'jess') =>
  run({action: 'clockIn', reportingTimeZone: 'America/New_York'}, uid);
const session = (id: string): WorkSession =>
  store.docs.get(`WorkSessions/${id}`);
const denied = (message: string) => ({
  code: 'permission-denied',
  message: expect.stringContaining(message),
});

beforeEach(() => {
  now = BASE;
  ids = 0;
  store = new Store();
  store.docs.set('AppConfig/workSessions', {
    ...DEFAULT_WORK_SESSION_CONFIG,
    enabled: true,
  });
  // Owner: a subscribed Cleaner. Employees need none of the cleaner onboarding.
  store.docs.set('Users/owner', {
    role: 'Cleaner',
    subscriptionEndDate: BASE + 30 * 24 * HOUR_MS,
  });
  store.docs.set('Users/jess', {
    role: 'Employee',
    name: 'Jessica',
    companyId: 'owner',
  });
  store.docs.set('Companies/owner/Members/jess', {
    uid: 'jess',
    companyId: 'owner',
    role: 'employee',
    status: 'active',
  });
});

it('lets an active employee clock in and out with no job, pay rate or onboarding', async () => {
  const {sessionId} = await clockIn();
  expect(session(sessionId)).toMatchObject({
    cleanerId: 'jess',
    companyId: 'owner',
    jobId: null,
    status: 'active',
    paySnapshot: {
      basis: 'general',
      hourlyRate: null,
      rateSource: 'unavailable',
    },
  });
  now += 8 * HOUR_MS;
  await run({action: 'clockOut', sessionId});
  expect(session(sessionId)).toMatchObject({
    status: 'confirmed',
    durationMs: 8 * HOUR_MS,
  });
});

it("blocks clock-in while the owner's subscription is inactive, but never blocks clock-out", async () => {
  const {sessionId} = await clockIn();
  store.docs.set('Users/owner', {
    role: 'Cleaner',
    subscriptionEndDate: BASE - 1,
  });
  now += HOUR_MS;
  await run({action: 'clockOut', sessionId});
  expect(session(sessionId).status).toBe('confirmed');
  now += HOUR_MS;
  await expect(clockIn()).rejects.toMatchObject(
    denied("company's account is inactive"),
  );
});

it('refuses employees who are removed, have no company, or are blocked', async () => {
  store.docs.set('Companies/owner/Members/jess', {
    role: 'employee',
    status: 'removed',
  });
  await expect(clockIn()).rejects.toMatchObject(
    denied('no longer part of this company'),
  );
  store.docs.set('Users/jess', {role: 'Employee', companyId: null});
  await expect(clockIn()).rejects.toMatchObject(denied('Join a company'));
  store.docs.set('Users/jess', {
    role: 'Employee',
    companyId: 'owner',
    accountStatus: 'suspended',
  });
  await expect(clockIn()).rejects.toMatchObject(denied('not active'));
  store.docs.set('Users/cust', {role: 'Customer'});
  await expect(clockIn('cust')).rejects.toMatchObject({
    code: 'permission-denied',
  });
});

it('keeps manual records, deletes, earnings and jobs for the owner', async () => {
  await expect(
    run({
      action: 'addManual',
      reportingTimeZone: 'America/New_York',
      startedAt: BASE - 2 * HOUR_MS,
      endedAt: BASE - HOUR_MS,
    }),
  ).rejects.toMatchObject(denied('Ask your manager'));
  await expect(
    run({
      action: 'clockIn',
      reportingTimeZone: 'America/New_York',
      jobId: 'job1',
    }),
  ).rejects.toMatchObject({code: 'invalid-argument'});
  const {sessionId} = await clockIn();
  await expect(run({action: 'discard', sessionId})).rejects.toMatchObject(
    denied('Ask your manager'),
  );
  await expect(
    run({
      action: 'editEarnings',
      sessionId,
      expectedEarnings: 10,
      expectedRevision: 1,
    }),
  ).rejects.toMatchObject(denied('Ask your manager'));
});

it('lets an employee correct their own entry only with a reason, and keeps it in history', async () => {
  const {sessionId} = await clockIn();
  now += 4 * HOUR_MS;
  await run({action: 'clockOut', sessionId});
  const times = {startedAt: BASE - 30 * 60000, endedAt: BASE + 4 * HOUR_MS};
  await expect(
    run({action: 'edit', sessionId, ...times}),
  ).rejects.toMatchObject({
    code: 'invalid-argument',
    message: 'Add a reason for this correction.',
  });
  await run({
    action: 'edit',
    sessionId,
    ...times,
    note: 'Forgot to clock in on arrival',
  });
  const saved = session(sessionId);
  expect(saved).toMatchObject({status: 'confirmed', durationMs: 4.5 * HOUR_MS});
  expect(saved.editHistory.at(-1)).toMatchObject({
    action: 'edit',
    actorId: 'jess',
    note: 'Forgot to clock in on arrival',
  });
});

it('auto-stops a forgotten clock-out for review, and the employee sets the real finish', async () => {
  const {sessionId} = await clockIn();
  now += 13 * HOUR_MS;
  await run({action: 'reconcile', sessionId});
  expect(session(sessionId).status).toBe('needsReview');
  await run({
    action: 'confirm',
    sessionId,
    startedAt: BASE,
    endedAt: BASE + 9 * HOUR_MS,
    note: 'Left at 11 PM',
  });
  expect(session(sessionId)).toMatchObject({
    status: 'confirmed',
    durationMs: 9 * HOUR_MS,
  });
});

it('locks records from a company the employee has left', async () => {
  const {sessionId} = await clockIn();
  now += HOUR_MS;
  await run({action: 'clockOut', sessionId});
  store.docs.set('Users/jess', {role: 'Employee', companyId: 'other'});
  store.docs.set('Users/other', {
    role: 'Cleaner',
    subscriptionEndDate: BASE + 30 * 24 * HOUR_MS,
  });
  store.docs.set('Companies/other/Members/jess', {
    role: 'employee',
    status: 'active',
  });
  await expect(
    run({
      action: 'edit',
      sessionId,
      startedAt: BASE,
      endedAt: BASE + HOUR_MS / 2,
      note: 'x',
    }),
  ).rejects.toMatchObject(denied('company you have left'));
  now += HOUR_MS;
  const fresh = await clockIn();
  expect(session(fresh.sessionId).companyId).toBe('other');
});

describe('work details ("what did you work on")', () => {
  it('saves details on clock-out and keeps the change in history', async () => {
    const {sessionId} = await clockIn();
    now += 3 * HOUR_MS;
    await run({
      action: 'clockOut',
      sessionId,
      workDetails: '  Kitchen + 2 baths at 42 Oak St  ',
    });
    const saved = session(sessionId);
    expect(saved).toMatchObject({
      status: 'confirmed',
      workDetails: 'Kitchen + 2 baths at 42 Oak St',
    });
    expect(saved.editHistory.at(-1)).toMatchObject({
      action: 'clockOut',
      beforeWorkDetails: null,
      afterWorkDetails: 'Kitchen + 2 baths at 42 Oak St',
    });
  });

  it('adds details while clocked in, changes them later, and clears them with ""', async () => {
    const {sessionId} = await clockIn();
    await run({
      action: 'setDetails',
      sessionId,
      workDetails: 'Started on windows',
    });
    expect(session(sessionId)).toMatchObject({
      status: 'active',
      workDetails: 'Started on windows',
    });
    now += HOUR_MS;
    await run({action: 'clockOut', sessionId});
    expect(session(sessionId).workDetails).toBe('Started on windows');
    await run({
      action: 'setDetails',
      sessionId,
      workDetails: 'Windows and patio',
      expectedRevision: session(sessionId).revision,
    });
    expect(session(sessionId).editHistory.at(-1)).toMatchObject({
      action: 'setDetails',
      actorId: 'jess',
      beforeWorkDetails: 'Started on windows',
      afterWorkDetails: 'Windows and patio',
    });
    await run({action: 'setDetails', sessionId, workDetails: ''});
    expect(session(sessionId).workDetails).toBeUndefined();
  });

  it('rejects details that are too long or sent with other actions', async () => {
    const {sessionId} = await clockIn();
    await expect(
      run({action: 'setDetails', sessionId, workDetails: 'x'.repeat(501)}),
    ).rejects.toMatchObject({code: 'invalid-argument'});
    await expect(run({action: 'setDetails', sessionId})).rejects.toMatchObject({
      code: 'invalid-argument',
    });
    await expect(
      run({action: 'requestReview', sessionId, workDetails: 'x'}),
    ).rejects.toMatchObject({code: 'invalid-argument'});
  });
});

describe('coworkers\u2019 "on shift" dot', () => {
  const roster = () => store.docs.get('Companies/owner/Roster/jess');
  const {recoverWorkSession} = jest.requireActual(
    '../functions/src/workSessions/recovery',
  );

  it('turns on at clock-in and off at clock-out', async () => {
    store.docs.set('Companies/owner/Roster/jess', {
      uid: 'jess',
      name: 'Jessica',
      joinedAt: 1,
    });
    const {sessionId} = await clockIn();
    expect(roster()).toMatchObject({
      onShiftSince: BASE,
      name: 'Jessica',
      joinedAt: 1,
    });
    now += 2 * HOUR_MS;
    await run({action: 'clockOut', sessionId});
    expect(roster()).toMatchObject({onShiftSince: null});
  });

  it('creates the entry for employees who joined before the roster existed', async () => {
    await clockIn();
    expect(roster()).toMatchObject({
      uid: 'jess',
      name: 'Jessica',
      role: 'employee',
      onShiftSince: BASE,
    });
  });

  it('turns off when the shift stops by itself (reconcile or the scheduled sweep)', async () => {
    const first = await clockIn();
    now += 13 * HOUR_MS;
    await run({action: 'reconcile', sessionId: first.sessionId});
    expect(roster().onShiftSince).toBeNull();

    // Fix it, start again, and let the scheduled recovery stop it instead.
    await run({
      action: 'confirm',
      sessionId: first.sessionId,
      startedAt: BASE,
      endedAt: BASE + HOUR_MS,
    });
    const second = await clockIn();
    expect(roster().onShiftSince).toBe(now);
    now += 13 * HOUR_MS;
    await recoverWorkSession(
      store as any,
      second.sessionId,
      {reason: 'deadline', occurredAt: now - HOUR_MS, eventId: 'sweep-1'},
      () => now,
    );
    expect(session(second.sessionId).status).toBe('needsReview');
    expect(roster().onShiftSince).toBeNull();
  });
});
