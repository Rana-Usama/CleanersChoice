#!/usr/bin/env node
/**
 * Backfill for the Team Time Clock roster (Companies/{id}/Roster/{uid}).
 *
 * Employees who joined before the roster existed have no entry, so coworkers
 * would not see them on the Company tab until their next clock-in/out. This
 * creates the missing entries from the member rows, sets "on shift" from any
 * running session, and removes entries for people no longer active.
 *
 * Read-only unless --commit.
 *
 *   node --env-file=../cleanerChoiceServer/CleanersChoice-Server/.env \
 *        ./scripts/backfill-team-roster.js            # dry run
 *   node --env-file=... ./scripts/backfill-team-roster.js --commit
 *
 * Credentials: PROJECT_ID + CLIENT_EMAIL + PRIVATE_KEY (server .env format), or
 * GOOGLE_APPLICATION_CREDENTIALS. `firebase-admin` comes from functions/node_modules.
 */

const path = require('path');

const admin = require(path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin'));

const COMMIT = process.argv.includes('--commit');
const {GOOGLE_APPLICATION_CREDENTIALS, PROJECT_ID, CLIENT_EMAIL, PRIVATE_KEY} = process.env;

if (!GOOGLE_APPLICATION_CREDENTIALS && !(PROJECT_ID && CLIENT_EMAIL && PRIVATE_KEY)) {
  console.error(
    'No Firebase credentials. Set PROJECT_ID, CLIENT_EMAIL, PRIVATE_KEY (e.g. via\n' +
      '--env-file=<server repo>/.env) or GOOGLE_APPLICATION_CREDENTIALS.',
  );
  process.exit(1);
}

admin.initializeApp(
  GOOGLE_APPLICATION_CREDENTIALS
    ? {credential: admin.credential.applicationDefault()}
    : {
        credential: admin.credential.cert({
          projectId: PROJECT_ID,
          clientEmail: CLIENT_EMAIL,
          privateKey: PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      },
);
const db = admin.firestore();

const runningSince = async uid => {
  const running = await db
    .collection('WorkSessions')
    .where('cleanerId', '==', uid)
    .where('status', '==', 'active')
    .limit(1)
    .get();
  const session = running.docs[0]?.data();
  return session && Date.now() < session.autoStopAt ? session.startedAt : null;
};

(async () => {
  const now = Date.now();
  const companies = await db.collection('Companies').get();
  let created = 0;
  let removed = 0;
  let kept = 0;
  for (const company of companies.docs) {
    const members = await company.ref.collection('Members').where('role', '==', 'employee').get();
    const roster = await company.ref.collection('Roster').get();
    const onRoster = new Set(roster.docs.map(doc => doc.id));
    const batch = db.batch();
    let changes = 0;
    for (const member of members.docs) {
      const data = member.data();
      if (data.status === 'active' && !onRoster.has(member.id)) {
        const entry = {
          uid: member.id,
          name: data.name || 'Employee',
          role: 'employee',
          joinedAt: data.joinedAt || now,
          onShiftSince: await runningSince(member.id),
          updatedAt: now,
        };
        console.log(`+ ${company.id}: ${entry.name}${entry.onShiftSince ? ' (on shift)' : ''}`);
        batch.set(company.ref.collection('Roster').doc(member.id), entry);
        created += 1;
        changes += 1;
      } else if (data.status !== 'active' && onRoster.has(member.id)) {
        console.log(`- ${company.id}: ${data.name} (no longer active)`);
        batch.delete(company.ref.collection('Roster').doc(member.id));
        removed += 1;
        changes += 1;
      } else if (data.status === 'active') {
        kept += 1;
      }
    }
    if (COMMIT && changes) {
      await batch.commit();
    }
  }
  console.log(
    `\n${companies.size} companies · ${created} entries to add · ${removed} to remove · ${kept} already fine` +
      (COMMIT ? ' · written' : ' · dry run (add --commit to write)'),
  );
  process.exit(0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
