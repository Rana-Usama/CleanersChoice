/* eslint-env node */
// Team Time Clock: real Firestore rules + transactions on the local emulator only.
// Run with: npm run test:team:emulator
const assert = require('node:assert/strict');
const {test, before, after} = require('node:test');
const {createRequire} = require('node:module');
const functionsRequire = createRequire(require.resolve('../functions/package.json'));
const {initializeApp: initializeAdmin, deleteApp: deleteAdmin} = functionsRequire('firebase-admin/app');
const {getFirestore} = functionsRequire('firebase-admin/firestore');
const {initializeApp, deleteApp} = require('firebase/app');
const {getFirestore: clientFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, updateDoc,
  deleteDoc, collection, query, where, orderBy, getDocs, terminate} = require('firebase/firestore');
const {executeTeamOperation} = require('../functions/lib/team/operations');
const {executeWorkSessionOperation} = require('../functions/lib/workSessions/operations');
const {DEFAULT_WORK_SESSION_CONFIG} = require('../functions/lib/workSessions/model');

const PROJECT = 'demo-cleaners-work';
// This runner deletes fixtures. Refuse any project/host other than the dedicated local demo.
assert.equal(process.env.GCLOUD_PROJECT, PROJECT, 'Run with npm run test:team:emulator');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8180', 'Local emulator required');
const admin = initializeAdmin({projectId: PROJECT}, 'team-verification');
const db = getFirestore(admin);
const NOW = Date.UTC(2026, 11, 31, 12);
const DAY = 24 * 3600000;
const clients = [];
let ids = 0;
const run = (uid, request) => {
  ids += 1;
  const requestId = `emu${String(ids).padStart(6, '0')}`;
  return executeTeamOperation(db, uid, Object.assign({requestId}, request), {clock: () => NOW});
};
const denied = promise => assert.rejects(promise, error => error.code === 'permission-denied');

function client(uid) {
  const app = initializeApp({projectId: PROJECT, apiKey: 'emulator-only', appId: 'emulator-only'},
    `team-client-${clients.length}`);
  const firestore = clientFirestore(app);
  connectFirestoreEmulator(firestore, '127.0.0.1', 8180,
    uid ? {mockUserToken: {sub: uid, user_id: uid}} : undefined);
  clients.push({app, firestore});
  return firestore;
}

let code;
before(async () => {
  const response = await fetch(`http://127.0.0.1:8180/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    {method: 'DELETE'});
  assert.equal(response.ok, true, 'Could not reset local test database');
  await db.doc('Users/owner').set({role: 'Cleaner', name: 'Harrison', subscriptionEndDate: NOW + 30 * DAY});
  await db.doc('Users/other').set({role: 'Cleaner', name: 'Other', subscriptionEndDate: NOW + 30 * DAY});
  await db.doc('CleanerServices/owner').set({name: 'Sparkle Home Cleaning'});
  for (const uid of ['jess', 'sam', 'gone']) {
    await db.doc(`Users/${uid}`).set({role: 'Employee', name: uid});
  }
  await run('jess', {action: 'acceptInvite', code: (await run('owner', {action: 'createInvite', name: 'Jess'})).invite.code});
  await run('gone', {action: 'acceptInvite', code: (await run('owner', {action: 'createInvite', name: 'Gone'})).invite.code});
  await run('owner', {action: 'removeEmployee', memberId: 'gone'});
  code = (await run('owner', {action: 'createInvite', name: 'Sam'})).invite.code;
});
after(async () => {
  await Promise.all(clients.map(async entry => {
    await terminate(entry.firestore);
    await deleteApp(entry.app);
  }));
  await db.terminate();
  await deleteAdmin(admin);
});

test('real transaction race: two employees accepting one code, only one joins', async () => {
  const shared = (await run('owner', {action: 'createInvite', name: 'Race'})).invite.code;
  await db.doc('Users/race1').set({role: 'Employee', name: 'Race 1'});
  await db.doc('Users/race2').set({role: 'Employee', name: 'Race 2'});
  const results = await Promise.allSettled([
    run('race1', {action: 'acceptInvite', code: shared}),
    run('race2', {action: 'acceptInvite', code: shared}),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const joined = (await db.collection('Companies/owner/Members').where('inviteCode', '==', shared).get()).size;
  assert.equal(joined, 1);
});

test('rules: sign-up accepts the three roles but never a companyId or another role', async () => {
  const fresh = client('newEmployee');
  await setDoc(doc(fresh, 'Users/newEmployee'), {role: 'Employee', name: 'New'});
  await denied(setDoc(doc(client('withCompany'), 'Users/withCompany'), {role: 'Employee', companyId: 'owner'}));
  await denied(setDoc(doc(client('badRole'), 'Users/badRole'), {role: 'Owner'}));
  await denied(setDoc(doc(client('noRole'), 'Users/noRole'), {name: 'No role'}));
});

test('rules: nobody can write their own companyId; ordinary profile edits still work', async () => {
  const sam = client('sam');
  await denied(updateDoc(doc(sam, 'Users/sam'), {companyId: 'owner'}));
  const jess = client('jess');
  await denied(updateDoc(doc(jess, 'Users/jess'), {companyId: null}));
  await updateDoc(doc(jess, 'Users/jess'), {name: 'Jessica Lee'});
});

test('rules: owner and active employees read the company; others cannot', async () => {
  assert.equal((await getDoc(doc(client('owner'), 'Companies/owner'))).data().name, 'Sparkle Home Cleaning');
  assert.equal((await getDoc(doc(client('jess'), 'Companies/owner'))).exists(), true);
  await denied(getDoc(doc(client('gone'), 'Companies/owner')));
  await denied(getDoc(doc(client('sam'), 'Companies/owner')));
  await denied(getDoc(doc(client(null), 'Companies/owner')));
  await denied(getDocs(collection(client('owner'), 'Companies')));
});

test('rules: owner lists members; an employee reads only their own row', async () => {
  const members = await getDocs(collection(client('owner'), 'Companies/owner/Members'));
  assert.deepEqual(members.docs.map(item => item.id).sort(), ['gone', 'jess', 'owner']);
  assert.equal((await getDoc(doc(client('jess'), 'Companies/owner/Members/jess'))).data().status, 'active');
  assert.equal((await getDoc(doc(client('gone'), 'Companies/owner/Members/gone'))).data().status, 'removed');
  await denied(getDoc(doc(client('jess'), 'Companies/owner/Members/owner')));
  await denied(getDocs(collection(client('jess'), 'Companies/owner/Members')));
  await denied(getDocs(collection(client('other'), 'Companies/owner/Members')));
});

test('rules: invites are readable only by their own company', async () => {
  const owner = client('owner');
  // Same query as subscribeOpenInvites (sorted on the phone, so no composite index).
  const open = await getDocs(query(collection(owner, 'CompanyInvites'), where('companyId', '==', 'owner'),
    where('status', '==', 'open')));
  assert.ok(open.docs.some(item => item.id === code));
  await denied(getDoc(doc(client('sam'), `CompanyInvites/${code}`)));
  await denied(getDoc(doc(client('other'), `CompanyInvites/${code}`)));
  await denied(getDocs(query(collection(client('other'), 'CompanyInvites'), where('companyId', '==', 'owner'))));
});

test('rules: clients cannot forge companies, members, invites or receipts', async () => {
  const owner = client('owner');
  const sam = client('sam');
  await denied(setDoc(doc(owner, 'Companies/owner'), {ownerId: 'owner', name: 'Hacked'}));
  await denied(setDoc(doc(sam, 'Companies/owner/Members/sam'), {role: 'employee', status: 'active'}));
  await denied(updateDoc(doc(client('jess'), 'Companies/owner/Members/jess'), {role: 'owner'}));
  await denied(deleteDoc(doc(owner, 'Companies/owner/Members/jess')));
  await denied(setDoc(doc(owner, 'CompanyInvites/AAAAAAAA'), {companyId: 'owner', status: 'open'}));
  await denied(updateDoc(doc(owner, `CompanyInvites/${code}`), {expiresAt: NOW + 365 * DAY}));
  await denied(getDocs(collection(owner, 'TeamOperations/owner/requests')));
});

test('rules: the app cannot forge or rewrite a team-join notice', async () => {
  const sam = client('sam');
  await denied(setDoc(doc(sam, 'Notifications/team-join-AAAA2222'),
    {type: 'chat', toUserId: 'owner', title: 'x', body: 'x'}));
  await denied(setDoc(doc(sam, 'Notifications/fake1'),
    {type: 'team_member_joined', toUserId: 'owner', title: 'x', body: 'x'}));
  const notice = (await db.collection('Notifications').where('type', '==', 'team_member_joined')
    .where('toUserId', '==', 'owner').limit(1).get()).docs[0];
  assert.ok(notice, 'acceptInvite should have written a join notice');
  const owner = client('owner');
  await denied(updateDoc(doc(owner, `Notifications/${notice.id}`), {body: 'changed'}));
  await updateDoc(doc(owner, `Notifications/${notice.id}`), {read: true});
});

test('employee clock: real transaction, and each employee reads only their own sessions', async () => {
  await db.doc('AppConfig/workSessions').set({...DEFAULT_WORK_SESSION_CONFIG, enabled: true});
  const clock = (uid, requestId, request) =>
    executeWorkSessionOperation(db, uid, {requestId, ...request}, () => NOW);
  const {sessionId} = await clock('jess', 'jessclock01', {action: 'clockIn', reportingTimeZone: 'America/New_York'});
  assert.equal((await db.doc(`WorkSessions/${sessionId}`).get()).data().companyId, 'owner');

  const jess = client('jess');
  const own = await getDocs(query(collection(jess, 'WorkSessions'), where('cleanerId', '==', 'jess')));
  assert.equal(own.size, 1);
  assert.equal((await getDoc(doc(jess, 'WorkSessionLocks/jess'))).data().activeSessionId, sessionId);
  await getDocs(collection(jess, `WorkSessions/${sessionId}/history`));

  // Another employee cannot read it.
  await denied(getDoc(doc(client('sam'), `WorkSessions/${sessionId}`)));
  await denied(getDocs(query(collection(client('sam'), 'WorkSessions'), where('cleanerId', '==', 'jess'))));
  await denied(getDoc(doc(client('sam'), 'WorkSessionLocks/jess')));
  // Nobody writes sessions from the app, employees included.
  await denied(updateDoc(doc(jess, `WorkSessions/${sessionId}`), {durationMs: 999999999}));
  await denied(setDoc(doc(jess, 'WorkSessions/forged'), {cleanerId: 'jess', companyId: 'owner'}));
  // Employees still have no job earnings to read.
  await denied(getDocs(query(collection(jess, 'JobEarnings'), where('cleanerId', '==', 'jess'))));
});

test('owner reads their team\'s sessions (Team Hours query), other owners cannot', async () => {
  const clock = (uid, requestId, request) =>
    executeWorkSessionOperation(db, uid, {requestId, ...request}, () => NOW);
  const {sessionId} = await clock('owner', 'ownadd0001', {action: 'addManual', workerId: 'jess',
    reportingTimeZone: 'America/New_York', startedAt: NOW - 30 * 3600000, endedAt: NOW - 26 * 3600000,
    note: 'Forgot phone'});
  const owner = client('owner');
  assert.equal((await getDoc(doc(owner, `WorkSessions/${sessionId}`))).data().source, 'manualOwner');
  // Same shape as the Team Hours query: company + week range, ordered by start.
  const week = await getDocs(query(collection(owner, 'WorkSessions'), where('companyId', '==', 'owner'),
    where('startedAt', '>=', NOW - 7 * 24 * 3600000), where('startedAt', '<', NOW + 3600000),
    orderBy('startedAt', 'asc')));
  assert.ok(week.docs.some(item => item.id === sessionId));
  await getDocs(collection(owner, `WorkSessions/${sessionId}/history`));

  const other = client('other');
  await denied(getDoc(doc(other, `WorkSessions/${sessionId}`)));
  await denied(getDocs(query(collection(other, 'WorkSessions'), where('companyId', '==', 'owner'))));
  await denied(updateDoc(doc(owner, `WorkSessions/${sessionId}`), {durationMs: 1}));

  // The employee's "hours updated" notice is server-only.
  await denied(setDoc(doc(owner, 'Notifications/work-owner-change-x-y'), {type: 'chat', toUserId: 'jess'}));
  await denied(setDoc(doc(owner, 'Notifications/fake2'), {type: 'work_owner_change', toUserId: 'jess'}));
  const notice = (await db.collection('Notifications').where('type', '==', 'work_owner_change')
    .where('toUserId', '==', 'jess').limit(1).get()).docs[0];
  assert.ok(notice, 'the owner change should have written a notice');
  const jess = client('jess');
  await denied(updateDoc(doc(jess, `Notifications/${notice.id}`), {body: 'changed'}));
  await updateDoc(doc(jess, `Notifications/${notice.id}`), {read: true});
});

test('rules: the team roster is for the owner and active coworkers only', async () => {
  const roster = await getDocs(collection(client('jess'), 'Companies/owner/Roster'));
  assert.ok(roster.docs.some(item => item.id === 'jess'));
  assert.equal(roster.docs.some(item => item.id === 'gone'), false, 'removed people leave the roster');
  await getDocs(collection(client('owner'), 'Companies/owner/Roster'));
  await denied(getDocs(collection(client('gone'), 'Companies/owner/Roster')));
  await denied(getDocs(collection(client('other'), 'Companies/owner/Roster')));
  await denied(getDocs(collection(client('sam'), 'Companies/owner/Roster')));
  await denied(setDoc(doc(client('jess'), 'Companies/owner/Roster/jess'), {name: 'Boss', onShiftSince: 1}));
});

test('rules: active members read the owner listing even while it is hidden', async () => {
  // The seeded listing has no visibleUntil, so customers cannot see it.
  await getDoc(doc(client('jess'), 'CleanerServices/owner'));
  await denied(getDoc(doc(client('gone'), 'CleanerServices/owner')));
  await denied(getDoc(doc(client('other'), 'CleanerServices/owner')));
  await denied(getDocs(collection(client('jess'), 'CleanerServices')));
  await denied(setDoc(doc(client('jess'), 'CleanerServices/owner'), {name: 'Mine'}));
});
