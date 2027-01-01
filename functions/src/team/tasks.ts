import * as admin from "firebase-admin";
import {onDocumentCreated} from "firebase-functions/v2/firestore";
import {
  CompanyInvite, CompanyMember, normalizeInviteCode, TEAM_COLLECTIONS, TEAM_JOIN_NOTIFICATION,
  teamJoinNotificationId,
} from "./model";
import {teamJoinNotice} from "./operations";
import {
  OWNER_CHANGE_NOTIFICATION, ownerChangeMessage, ownerChangeNotificationId, WorkSession, WorkSessionAudit,
} from "../workSessions/model";

/**
 * Push for "X joined your team". acceptInvite writes the notice inside its
 * transaction; this only delivers it. Title/body are rebuilt from the member
 * row and the accepted invite, never trusted from the notice itself.
 */
export const notifyTeamJoin = onDocumentCreated({
  region: "us-central1", document: "Notifications/{notificationId}", retry: true,
}, async (event) => {
  const snapshot = event.data;
  const notice = snapshot?.data();
  if (!snapshot || notice?.type !== TEAM_JOIN_NOTIFICATION) return;
  const code = normalizeInviteCode(notice.inviteCode);
  if (!code || event.params.notificationId !== teamJoinNotificationId(code)) return;
  const latest = await snapshot.ref.get();
  if (!latest.exists || latest.data()?.pushDeliveredAt || latest.data()?.pushSkippedAt) return;
  const skip = (reason: string) => snapshot.ref.update({
    pushSkippedAt: admin.firestore.FieldValue.serverTimestamp(), pushSkipReason: reason,
  });

  const db = admin.firestore();
  const invite = (await db.collection(TEAM_COLLECTIONS.invites).doc(code).get()).data() as CompanyInvite | undefined;
  if (!invite || invite.status !== "accepted" || invite.companyId !== notice.toUserId ||
      invite.acceptedBy !== notice.memberId || typeof invite.acceptedBy !== "string") {
    await skip("not-a-join");
    return;
  }
  const member = (await db.collection(TEAM_COLLECTIONS.companies).doc(invite.companyId)
    .collection(TEAM_COLLECTIONS.members).doc(invite.acceptedBy).get()).data() as CompanyMember | undefined;
  if (!member || member.status !== "active") {
    await skip("member-not-active");
    return;
  }
  const token = (await db.collection("Users").doc(invite.companyId).get()).data()?.fcmToken;
  if (!token) {
    await skip("no-token");
    return;
  }
  const message = teamJoinNotice(member, invite.companyId, Date.now());
  try {
    await admin.messaging().send({
      token, notification: {title: message.title, body: message.body},
      data: {screen: "team", type: TEAM_JOIN_NOTIFICATION, memberId: member.uid},
      android: {priority: "high"}, apns: {payload: {aps: {sound: "default"}}},
    });
  } catch (error) {
    const errorCode = (error as {code?: string}).code;
    if (errorCode === "messaging/registration-token-not-registered" ||
        errorCode === "messaging/invalid-registration-token") {
      await skip("invalid-token");
      return;
    }
    throw error;
  }
  await snapshot.ref.update({pushDeliveredAt: admin.firestore.FieldValue.serverTimestamp()});
});

/**
 * Push for "your hours were updated" after the owner changes an employee's
 * entry. The text is rebuilt from the session and its history entry for that
 * request (written in the same transaction), never trusted from the notice.
 */
export const notifyWorkOwnerChange = onDocumentCreated({
  region: "us-central1", document: "Notifications/{notificationId}", retry: true,
}, async (event) => {
  const snapshot = event.data;
  const notice = snapshot?.data();
  if (!snapshot || notice?.type !== OWNER_CHANGE_NOTIFICATION) return;
  const {workSessionId, requestId, toUserId, fromUserId} = notice;
  if (typeof workSessionId !== "string" || typeof requestId !== "string" ||
      event.params.notificationId !== ownerChangeNotificationId(workSessionId, requestId)) return;
  const latest = await snapshot.ref.get();
  if (!latest.exists || latest.data()?.pushDeliveredAt || latest.data()?.pushSkippedAt) return;
  const skip = (reason: string) => snapshot.ref.update({
    pushSkippedAt: admin.firestore.FieldValue.serverTimestamp(), pushSkipReason: reason,
  });

  const db = admin.firestore();
  const sessionRef = db.collection("WorkSessions").doc(workSessionId);
  const [sessionSnap, historySnap] = await Promise.all([
    sessionRef.get(), sessionRef.collection("history").doc(requestId).get(),
  ]);
  const session = sessionSnap.data() as WorkSession | undefined;
  const audit = historySnap.data() as WorkSessionAudit | undefined;
  if (!session || !audit || audit.actorRole !== "owner" || audit.actorId !== fromUserId ||
      session.cleanerId !== toUserId || session.companyId !== fromUserId) {
    await skip("not-an-owner-change");
    return;
  }
  const [owner, employee] = await Promise.all([
    db.collection("Users").doc(fromUserId).get(), db.collection("Users").doc(toUserId).get(),
  ]);
  const token = employee.data()?.fcmToken;
  if (!token) {
    await skip("no-token");
    return;
  }
  const message = ownerChangeMessage({
    action: audit.action, ownerName: String(owner.data()?.name || ""),
    startedAt: audit.after?.startedAt ?? session.startedAt, timeZone: session.reportingTimeZone, note: audit.note,
  });
  try {
    await admin.messaging().send({
      token, notification: message,
      data: {screen: "worktracking", type: OWNER_CHANGE_NOTIFICATION, workSessionId},
      android: {priority: "high"}, apns: {payload: {aps: {sound: "default"}}},
    });
  } catch (error) {
    const errorCode = (error as {code?: string}).code;
    if (errorCode === "messaging/registration-token-not-registered" ||
        errorCode === "messaging/invalid-registration-token") {
      await skip("invalid-token");
      return;
    }
    throw error;
  }
  await snapshot.ref.update({pushDeliveredAt: admin.firestore.FieldValue.serverTimestamp()});
});
