import {executeTeamOperation} from '../functions/src/team/operations';
import {
  CompanyInvite,
  INVITE_TTL_MS,
  TEAM_LIMITS,
} from '../functions/src/team/model';
import {Store} from './helpers/workSessionStore';

const NOW = Date.UTC(2026, 11, 31, 12);
const DAY = 24 * 3600000;
let store: Store;
let now: number;
let seq: number;
let ids: number;
const emails: Record<string, string> = {
  jess: 'jess@mail.com',
  sam: 'sam@mail.com',
};
const run = (uid: string, request: any) =>
  executeTeamOperation(
    store as any,
    uid,
    {requestId: `req${String(++ids).padStart(5, '0')}`, ...request},
    {
      clock: () => now,
      pick: max => seq++ % max,
      callerEmail: emails[uid] ?? null,
    },
  );
const doc = (path: string) => store.docs.get(path);
const invite = async (name = 'Jessica Lee', extra: any = {}) =>
  (await run('owner', {action: 'createInvite', name, ...extra}))
    .invite as CompanyInvite;

beforeEach(() => {
  now = NOW;
  seq = 0;
  ids = 0;
  store = new Store();
  store.docs.set('Users/owner', {
    role: 'Cleaner',
    name: 'Harrison',
    subscriptionEndDate: NOW + 30 * DAY,
  });
  store.docs.set('CleanerServices/owner', {name: 'Sparkle Home Cleaning'});
  store.docs.set('Users/jess', {role: 'Employee', name: 'Jessica Lee'});
  store.docs.set('Users/sam', {role: 'Employee', name: 'Sam'});
  store.docs.set('Users/cust', {role: 'Customer', name: 'Customer'});
});

it('creates the company, the owner member and an open 7-day invite on first use', async () => {
  const created = await invite('  Jessica   Lee ', {
    email: ' Jess@Mail.com ',
    phone: '',
  });
  expect(created).toMatchObject({
    companyId: 'owner',
    name: 'Jessica Lee',
    email: 'jess@mail.com',
    phone: null,
    status: 'open',
    expiresAt: NOW + INVITE_TTL_MS,
  });
  expect(created.code).toHaveLength(8);
  expect(doc('Companies/owner')).toMatchObject({
    ownerId: 'owner',
    name: 'Sparkle Home Cleaning',
    weekStartsOn: 'monday',
  });
  expect(doc('Companies/owner/Members/owner')).toMatchObject({
    role: 'owner',
    status: 'active',
    name: 'Harrison',
  });
  expect(doc(`CompanyInvites/${created.code}`)).toEqual(created);
});

it('returns the same invite when the same request is retried', async () => {
  const request = {
    action: 'createInvite',
    name: 'Jess',
    requestId: 'retry0001',
  };
  const opts = {clock: () => now, pick: (max: number) => seq++ % max};
  const first = await executeTeamOperation(
    store as any,
    'owner',
    request,
    opts,
  );
  const again = await executeTeamOperation(
    store as any,
    'owner',
    request,
    opts,
  );
  expect(again).toEqual(first);
  expect(
    [...store.docs.keys()].filter(p => p.startsWith('CompanyInvites/')),
  ).toHaveLength(1);
  await expect(
    executeTeamOperation(
      store as any,
      'owner',
      {...request, name: 'Other'},
      opts,
    ),
  ).rejects.toMatchObject({code: 'already-exists'});
});

it('only lets a subscribed cleaner invite, with a valid name and contact', async () => {
  await expect(
    run('jess', {action: 'createInvite', name: 'X'}),
  ).rejects.toMatchObject({code: 'permission-denied'});
  await expect(
    run('cust', {action: 'createInvite', name: 'X'}),
  ).rejects.toMatchObject({code: 'permission-denied'});
  await expect(
    run('owner', {action: 'createInvite', name: '  '}),
  ).rejects.toMatchObject({code: 'invalid-argument'});
  await expect(
    run('owner', {action: 'createInvite', name: 'X', email: 'bad'}),
  ).rejects.toMatchObject({code: 'invalid-argument'});
  await expect(
    run('owner', {action: 'createInvite', name: 'X', extra: 1}),
  ).rejects.toMatchObject({code: 'invalid-argument'});
  store.docs.set('Users/owner', {
    ...doc('Users/owner'),
    subscriptionEndDate: NOW - 1,
  });
  await expect(
    run('owner', {action: 'createInvite', name: 'X'}),
  ).rejects.toMatchObject({code: 'permission-denied'});
});

it('caps open invites but ignores expired ones', async () => {
  for (let i = 0; i < TEAM_LIMITS.openInvites; i++) {
    await invite(`E${i}`);
  }
  await expect(invite('One more')).rejects.toMatchObject({
    code: 'resource-exhausted',
  });
  now += INVITE_TTL_MS;
  store.docs.set('Users/owner', {
    ...doc('Users/owner'),
    subscriptionEndDate: now + DAY,
  });
  expect((await invite('After expiry')).status).toBe('open');
});

it('previews and accepts a code typed in any format, linking the employee to the company', async () => {
  const {code} = await invite();
  const typed = `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`;
  const {preview} = await run('jess', {action: 'previewInvite', code: typed});
  expect(preview).toEqual({
    companyId: 'owner',
    companyName: 'Sparkle Home Cleaning',
    inviteName: 'Jessica Lee',
    expiresAt: NOW + INVITE_TTL_MS,
  });
  expect(await run('jess', {action: 'acceptInvite', code: typed})).toEqual({
    action: 'acceptInvite',
    companyId: 'owner',
  });
  expect(doc('Users/jess')).toEqual({
    role: 'Employee',
    name: 'Jessica Lee',
    companyId: 'owner',
  });
  expect(doc('Companies/owner/Members/jess')).toMatchObject({
    role: 'employee',
    status: 'active',
    inviteCode: code,
  });
  expect(doc(`CompanyInvites/${code}`)).toMatchObject({
    status: 'accepted',
    acceptedBy: 'jess',
    acceptedAt: NOW,
  });
});

it('rejects used, expired, cancelled, unknown and malformed codes with clear messages', async () => {
  const used = await invite('A');
  await run('jess', {action: 'acceptInvite', code: used.code});
  await expect(
    run('sam', {action: 'acceptInvite', code: used.code}),
  ).rejects.toMatchObject({
    code: 'failed-precondition',
    message: 'This code has already been used.',
  });
  const cancelled = await invite('B');
  await run('owner', {action: 'cancelInvite', code: cancelled.code});
  await expect(
    run('sam', {action: 'previewInvite', code: cancelled.code}),
  ).rejects.toMatchObject({code: 'not-found'});
  await expect(
    run('sam', {action: 'previewInvite', code: 'ZZZZZZZZ'}),
  ).rejects.toMatchObject({code: 'not-found'});
  await expect(
    run('sam', {action: 'previewInvite', code: 'abc'}),
  ).rejects.toMatchObject({code: 'invalid-argument'});
  const old = await invite('C');
  now += INVITE_TTL_MS;
  await expect(
    run('sam', {action: 'acceptInvite', code: old.code}),
  ).rejects.toMatchObject({
    message: 'This code has expired. Ask your manager for a new one.',
  });
});

it('only lets an employee without a company join', async () => {
  const {code} = await invite();
  await expect(
    run('cust', {action: 'acceptInvite', code}),
  ).rejects.toMatchObject({code: 'permission-denied'});
  await expect(
    run('owner', {action: 'previewInvite', code}),
  ).rejects.toMatchObject({code: 'permission-denied'});
  store.docs.set('Users/sam', {...doc('Users/sam'), companyId: 'other'});
  await expect(
    run('sam', {action: 'acceptInvite', code}),
  ).rejects.toMatchObject({code: 'failed-precondition'});
  expect(doc(`CompanyInvites/${code}`).status).toBe('open');
});

it('resend replaces the code and the old one stops working', async () => {
  const first = await invite();
  now += 8 * DAY;
  store.docs.set('Users/owner', {
    ...doc('Users/owner'),
    subscriptionEndDate: now + DAY,
  });
  const {invite: next} = await run('owner', {
    action: 'resendInvite',
    code: first.code,
  });
  expect(next).toMatchObject({
    name: 'Jessica Lee',
    status: 'open',
    replacesCode: first.code,
    expiresAt: now + INVITE_TTL_MS,
  });
  expect(next!.code).not.toBe(first.code);
  expect(doc(`CompanyInvites/${first.code}`).status).toBe('cancelled');
  await expect(
    run('jess', {action: 'acceptInvite', code: first.code}),
  ).rejects.toMatchObject({code: 'not-found'});
  await run('jess', {action: 'acceptInvite', code: next!.code});
  await expect(
    run('owner', {action: 'resendInvite', code: next!.code}),
  ).rejects.toMatchObject({code: 'failed-precondition'});
});

it('does not let one owner cancel or resend another company invite', async () => {
  const {code} = await invite();
  store.docs.set('Users/other', {
    role: 'Cleaner',
    subscriptionEndDate: NOW + DAY,
  });
  await expect(
    run('other', {action: 'cancelInvite', code}),
  ).rejects.toMatchObject({code: 'not-found'});
  await expect(
    run('other', {action: 'resendInvite', code}),
  ).rejects.toMatchObject({code: 'not-found'});
});

it('owner removes an employee, who can then join again with a new code', async () => {
  await run('jess', {action: 'acceptInvite', code: (await invite()).code});
  await expect(
    run('owner', {action: 'removeEmployee', memberId: 'owner'}),
  ).rejects.toMatchObject({code: 'invalid-argument'});
  await expect(
    run('owner', {action: 'removeEmployee', memberId: 'sam'}),
  ).rejects.toMatchObject({code: 'not-found'});
  // Removing works even with a lapsed subscription.
  store.docs.set('Users/owner', {
    ...doc('Users/owner'),
    subscriptionEndDate: NOW - 1,
  });
  await run('owner', {action: 'removeEmployee', memberId: 'jess'});
  expect(doc('Companies/owner/Members/jess')).toMatchObject({
    status: 'removed',
    removedBy: 'owner',
    removedAt: NOW,
  });
  expect(doc('Users/jess').companyId).toBeNull();
  store.docs.set('Users/owner', {
    ...doc('Users/owner'),
    subscriptionEndDate: NOW + DAY,
  });
  await run('jess', {action: 'acceptInvite', code: (await invite()).code});
  expect(doc('Companies/owner/Members/jess').status).toBe('active');
});

it('employee leaves the company', async () => {
  await run('jess', {action: 'acceptInvite', code: (await invite()).code});
  await run('jess', {action: 'leaveCompany'});
  expect(doc('Companies/owner/Members/jess')).toMatchObject({
    status: 'removed',
    removedBy: 'jess',
  });
  expect(doc('Users/jess').companyId).toBeNull();
  await expect(run('jess', {action: 'leaveCompany'})).rejects.toMatchObject({
    code: 'failed-precondition',
  });
});

it('keeps the company name in step with the business name', async () => {
  await invite();
  store.docs.set('CleanerServices/owner', {name: 'Sparkle Pro'});
  await invite('Sam');
  expect(doc('Companies/owner').name).toBe('Sparkle Pro');
});

it('locks an invite to its email for both preview and join', async () => {
  const {code} = await invite('Jessica Lee', {email: 'Jess@Mail.com'});
  const locked = {
    code: 'permission-denied',
    message: expect.stringContaining('only for j•••s@mail.com'),
  };
  await expect(
    run('sam', {action: 'previewInvite', code}),
  ).rejects.toMatchObject(locked);
  await expect(
    run('sam', {action: 'acceptInvite', code}),
  ).rejects.toMatchObject(locked);
  expect(doc(`CompanyInvites/${code}`).status).toBe('open');
  await run('jess', {action: 'previewInvite', code});
  await run('jess', {action: 'acceptInvite', code});
  expect(doc('Users/jess').companyId).toBe('owner');
});

it('records the invite name and notifies the owner, flagging a code used by someone else', async () => {
  const forJess = await invite('Jessica Lee');
  await run('sam', {action: 'acceptInvite', code: forJess.code});
  expect(doc('Companies/owner/Members/sam')).toMatchObject({
    name: 'Sam',
    invitedAs: 'Jessica Lee',
  });
  expect(doc(`Notifications/team-join-${forJess.code}`)).toMatchObject({
    type: 'team_member_joined',
    toUserId: 'owner',
    memberId: 'sam',
    inviteCode: forJess.code,
    title: 'New team member',
    body: 'Sam joined your team using the invite for Jessica Lee.',
    read: false,
  });
  const forJessAgain = await invite('Jess');
  await run('jess', {action: 'acceptInvite', code: forJessAgain.code});
  expect(doc(`Notifications/team-join-${forJessAgain.code}`).body).toBe(
    'Jessica Lee joined your team.',
  );
});

describe('team roster (what coworkers see)', () => {
  it('adds a roster entry on join with name and date only, and removes it on remove or leave', async () => {
    await run('jess', {action: 'acceptInvite', code: (await invite()).code});
    expect(doc('Companies/owner/Roster/jess')).toEqual({
      uid: 'jess',
      name: 'Jessica Lee',
      role: 'employee',
      joinedAt: NOW,
      onShiftSince: null,
      updatedAt: NOW,
    });
    await run('owner', {action: 'removeEmployee', memberId: 'jess'});
    expect(doc('Companies/owner/Roster/jess')).toBeUndefined();

    await run('sam', {
      action: 'acceptInvite',
      code: (await invite('Sam')).code,
    });
    expect(doc('Companies/owner/Roster/sam')).toBeDefined();
    await run('sam', {action: 'leaveCompany'});
    expect(doc('Companies/owner/Roster/sam')).toBeUndefined();
  });
});
