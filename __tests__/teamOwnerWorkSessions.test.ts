import {executeWorkSessionOperation} from '../functions/src/workSessions/operations';
import {
  DEFAULT_WORK_SESSION_CONFIG,
  HOUR_MS,
  WorkSession,
} from '../functions/src/workSessions/model';
import {Store} from './helpers/workSessionStore';

const BASE = Date.UTC(2026, 11, 31, 14);
const DAY = 24 * HOUR_MS;
let store: Store;
let now: number;
let ids = 0;
const run = (uid: string, request: any) =>
  executeWorkSessionOperation(
    store as any,
    uid,
    {requestId: `own${String(++ids).padStart(6, '0')}`, ...request},
    () => now,
  );
const zone = {reportingTimeZone: 'America/New_York'};
const session = (id: string): WorkSession =>
  store.docs.get(`WorkSessions/${id}`);
const member = (status = 'active') => ({role: 'employee', status});
/** Jess clocks a shift herself: 8 hours ending an hour ago. */
const jessShift = async () => {
  now = BASE - 9 * HOUR_MS;
  const {sessionId} = await run('jess', {action: 'clockIn', ...zone});
  now = BASE - HOUR_MS;
  await run('jess', {action: 'clockOut', sessionId});
  now = BASE;
  return sessionId;
};
const add = (extra: any = {}) =>
  run('owner', {
    action: 'addManual',
    workerId: 'jess',
    ...zone,
    startedAt: BASE - 2 * DAY,
    endedAt: BASE - 2 * DAY + 6 * HOUR_MS,
    note: 'Forgot her phone',
    ...extra,
  });

beforeEach(() => {
  now = BASE;
  ids = 0;
  store = new Store();
  store.docs.set('AppConfig/workSessions', {
    ...DEFAULT_WORK_SESSION_CONFIG,
    enabled: true,
  });
  // The owner has a personal rate; it must never be copied onto employee entries.
  store.docs.set('Users/owner', {
    role: 'Cleaner',
    subscriptionEndDate: BASE + 30 * DAY,
    defaultHourlyRate: 25,
  });
  store.docs.set('Users/rival', {
    role: 'Cleaner',
    subscriptionEndDate: BASE + 30 * DAY,
  });
  store.docs.set('Users/jess', {role: 'Employee', companyId: 'owner'});
  store.docs.set('Users/sam', {role: 'Employee', companyId: 'rival'});
  store.docs.set('Companies/owner/Members/jess', member());
  store.docs.set('Companies/rival/Members/sam', member());
});

it("adds a counted entry to an employee's hours, marked as the owner's", async () => {
  const {sessionId, status} = await add();
  expect(status).toBe('confirmed');
  expect(session(sessionId)).toMatchObject({
    cleanerId: 'jess',
    companyId: 'owner',
    source: 'manualOwner',
    status: 'confirmed',
    durationMs: 6 * HOUR_MS,
    note: 'Forgot her phone',
    paySnapshot: {
      basis: 'general',
      hourlyRate: null,
      rateSource: 'unavailable',
    },
  });
  expect(session(sessionId).editHistory.at(-1)).toMatchObject({
    action: 'addManual',
    actorId: 'owner',
    actorRole: 'owner',
  });
  // The employee's lock, not the owner's, is the one that changed.
  expect(store.docs.get('WorkSessionLocks/jess')).toMatchObject({
    cleanerId: 'jess',
  });
  expect(store.docs.get('WorkSessionLocks/owner')).toBeUndefined();
});

it('limits added entries to the last 31 days and to times that do not overlap', async () => {
  await expect(
    add({startedAt: BASE - 32 * DAY, endedAt: BASE - 32 * DAY + HOUR_MS}),
  ).rejects.toMatchObject({
    code: 'invalid-argument',
    message: 'Entries can be added for the last 31 days.',
  });
  await jessShift();
  await expect(
    add({startedAt: BASE - 3 * HOUR_MS, endedAt: BASE - 2 * HOUR_MS}),
  ).rejects.toMatchObject({
    code: 'already-exists',
  });
});

it("corrects an employee's entry only with a reason, and records the owner as the editor", async () => {
  const sessionId = await jessShift();
  const times = {startedAt: BASE - 9 * HOUR_MS, endedAt: BASE - 2 * HOUR_MS};
  await expect(
    run('owner', {action: 'edit', workerId: 'jess', sessionId, ...times}),
  ).rejects.toMatchObject({
    message: 'Add a reason for this change.',
  });
  await run('owner', {
    action: 'edit',
    workerId: 'jess',
    sessionId,
    ...times,
    note: 'Left at 5, not 6',
  });
  expect(session(sessionId)).toMatchObject({
    durationMs: 7 * HOUR_MS,
    note: 'Left at 5, not 6',
  });
  expect(session(sessionId).editHistory.at(-1)).toMatchObject({
    action: 'edit',
    actorId: 'owner',
    actorRole: 'owner',
    note: 'Left at 5, not 6',
  });
});

it('fixes a forgotten clock-out, which lets the employee clock in again', async () => {
  now = BASE - 20 * HOUR_MS;
  const {sessionId} = await run('jess', {action: 'clockIn', ...zone});
  now = BASE;
  await run('jess', {action: 'reconcile', sessionId});
  expect(session(sessionId).status).toBe('needsReview');
  await expect(run('jess', {action: 'clockIn', ...zone})).rejects.toMatchObject(
    {code: 'failed-precondition'},
  );
  await run('owner', {
    action: 'confirm',
    workerId: 'jess',
    sessionId,
    startedAt: BASE - 20 * HOUR_MS,
    endedAt: BASE - 12 * HOUR_MS,
    note: 'She texted me she left at 6',
  });
  expect(session(sessionId)).toMatchObject({
    status: 'confirmed',
    durationMs: 8 * HOUR_MS,
  });
  const next = await run('jess', {action: 'clockIn', ...zone});
  expect(next.status).toBe('active');
});

it('deletes an entry with a reason, but never a shift that is still running', async () => {
  const done = await jessShift();
  await expect(
    run('owner', {action: 'discard', workerId: 'jess', sessionId: done}),
  ).rejects.toMatchObject({
    message: 'Add a reason for this change.',
  });
  await run('owner', {
    action: 'discard',
    workerId: 'jess',
    sessionId: done,
    note: 'Duplicate entry',
  });
  expect(session(done)).toMatchObject({status: 'discarded', durationMs: 0});
  expect(session(done).editHistory.at(-1)).toMatchObject({
    action: 'discard',
    actorRole: 'owner',
  });

  const {sessionId: live} = await run('jess', {action: 'clockIn', ...zone});
  await expect(
    run('owner', {
      action: 'discard',
      workerId: 'jess',
      sessionId: live,
      note: 'x',
    }),
  ).rejects.toMatchObject({
    message: 'This shift is still running. Delete it after it ends.',
  });
});

it("never clocks an employee in or out, or rewrites the employee's own details", async () => {
  const {sessionId} = await run('jess', {action: 'clockIn', ...zone});
  for (const request of [
    {action: 'clockIn', ...zone},
    {action: 'clockOut', sessionId},
    {action: 'setDetails', sessionId, workDetails: 'x'},
  ]) {
    await expect(
      run('owner', {...request, workerId: 'jess'}),
    ).rejects.toMatchObject({
      code: 'permission-denied',
      message: 'The employee makes this change from their own app.',
    });
  }
});

it("keeps every owner to their own team, but lets them fix a removed employee's old records", async () => {
  const sessionId = await jessShift();
  const fix = {
    startedAt: BASE - 9 * HOUR_MS,
    endedAt: BASE - 3 * HOUR_MS,
    note: 'x',
  };
  await expect(
    run('rival', {action: 'edit', workerId: 'jess', sessionId, ...fix}),
  ).rejects.toMatchObject({
    message: 'This person is not part of your team.',
  });
  await expect(add({workerId: 'sam'})).rejects.toMatchObject({
    message: 'This person is not part of your team.',
  });
  store.docs.set('Companies/owner/Members/jess', member('removed'));
  await run('owner', {action: 'edit', workerId: 'jess', sessionId, ...fix});
  expect(session(sessionId).durationMs).toBe(6 * HOUR_MS);
});

it("refuses a record from the employee's previous company", async () => {
  const sessionId = await jessShift();
  // Jess moves to the rival company; the rival adds her as a member.
  store.docs.set('Users/jess', {role: 'Employee', companyId: 'rival'});
  store.docs.set('Companies/rival/Members/jess', member());
  await expect(
    run('rival', {
      action: 'edit',
      workerId: 'jess',
      sessionId,
      startedAt: BASE - 9 * HOUR_MS,
      endedAt: BASE - 3 * HOUR_MS,
      note: 'x',
    }),
  ).rejects.toMatchObject({
    message: "This record is not part of your team's hours.",
  });
});

it('does not let employees or customers act for anyone else', async () => {
  const sessionId = await jessShift();
  store.docs.set('Companies/owner/Members/ann', member());
  store.docs.set('Users/ann', {role: 'Employee', companyId: 'owner'});
  await expect(
    run('ann', {action: 'discard', workerId: 'jess', sessionId, note: 'x'}),
  ).rejects.toMatchObject({code: 'permission-denied'});
  store.docs.set('Users/cust', {role: 'Customer'});
  await expect(
    run('cust', {action: 'discard', workerId: 'jess', sessionId, note: 'x'}),
  ).rejects.toMatchObject({code: 'permission-denied'});
  expect(session(sessionId).status).toBe('confirmed');
});

describe('telling the employee', () => {
  it("writes an 'hours updated' notice for the employee with the owner's reason", async () => {
    store.docs.set('Users/owner', {
      ...store.docs.get('Users/owner'),
      name: 'Harrison',
    });
    const sessionId = await jessShift();
    await run('owner', {
      action: 'edit',
      workerId: 'jess',
      sessionId,
      startedAt: BASE - 9 * HOUR_MS,
      endedAt: BASE - 2 * HOUR_MS,
      note: 'Left at 5, not 6',
    });
    const notices = [...store.docs.entries()].filter(([path]) =>
      path.startsWith('Notifications/work-owner-change-'),
    );
    expect(notices).toHaveLength(1);
    expect(notices[0][1]).toMatchObject({
      type: 'work_owner_change',
      fromUserId: 'owner',
      toUserId: 'jess',
      workSessionId: sessionId,
      action: 'edit',
      title: 'Your hours were updated',
      body: 'Harrison corrected your hours for Thu, Dec 31: Left at 5, not 6',
      read: false,
    });
  });

  it('does not notify anyone for the employee’s own changes', async () => {
    await jessShift();
    expect(
      [...store.docs.keys()].some(path =>
        path.startsWith('Notifications/work-owner-change-'),
      ),
    ).toBe(false);
  });
});

describe('ownerChangeMessage', () => {
  const {ownerChangeMessage} = jest.requireActual(
    '../functions/src/workSessions/model',
  );
  it('says what changed, on which day, with or without a reason', () => {
    const base = {
      ownerName: 'Harrison',
      startedAt: Date.UTC(2026, 11, 30, 15),
      timeZone: 'America/New_York',
    };
    expect(
      ownerChangeMessage({...base, action: 'discard', note: 'Duplicate'}).body,
    ).toBe('Harrison deleted your entry for Wed, Dec 30: Duplicate');
    expect(
      ownerChangeMessage({...base, action: 'addManual', ownerName: ''}).body,
    ).toBe('Your manager added an entry to your hours for Wed, Dec 30.');
  });
});
