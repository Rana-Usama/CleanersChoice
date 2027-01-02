import {createHash, randomInt} from "node:crypto";
import type {DocumentReference, Firestore, Transaction} from "firebase-admin/firestore";
import {entitlementEnd} from "../workSessions/model";
import {
  Company, CompanyInvite, CompanyMember, generateInviteCode, RosterEntry, INVITE_TTL_MS, inviteEmailAllows, inviteState,
  joinedWithOtherInvite, maskEmail, normalizeInviteCode, TEAM_JOIN_NOTIFICATION, teamJoinNotificationId,
  normalizeOptionalEmail, normalizeOptionalPhone, normalizePersonName, TEAM_COLLECTIONS, TEAM_LIMITS,
  TeamAction, teamFail, TeamRequest, TeamResult,
} from "./model";

const ACTIONS: TeamAction[] = ["createInvite", "cancelInvite", "resendInvite", "previewInvite", "acceptInvite",
  "removeEmployee", "leaveCompany"];
const ALLOWED_KEYS = ["action", "requestId", "code", "name", "email", "phone", "memberId"];
const CODE_ATTEMPTS = 5;

export interface TeamOperationOptions {
  clock?: () => number;
  /** Uniform integer in [0, max); tests pass a fixed sequence. */
  pick?: (max: number) => number;
  /**
   * Email from the VERIFIED ID token (never Users.email, which the app can
   * edit). Checked against email-locked invites.
   */
  callerEmail?: string | null;
}

type Data = Record<string, unknown>;

export const validateTeamRequest = (raw: unknown): TeamRequest => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) teamFail("invalid-argument", "Invalid team request.");
  const data = raw as Data;
  if (typeof data.action !== "string" || !ACTIONS.includes(data.action as TeamAction) ||
      typeof data.requestId !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(data.requestId)) {
    teamFail("invalid-argument", "A valid action and unique request ID are required.");
  }
  if (Object.keys(data).some((key) => !ALLOWED_KEYS.includes(key))) {
    teamFail("invalid-argument", "The team request has unsupported fields.");
  }
  const memberId = data.memberId;
  if (memberId !== undefined && (typeof memberId !== "string" || !/^[A-Za-z0-9]{1,128}$/.test(memberId))) {
    teamFail("invalid-argument", "Choose a valid team member.");
  }
  return data as unknown as TeamRequest;
};

const requestHash = (request: TeamRequest): string => createHash("sha256").update(JSON.stringify({
  action: request.action, code: request.code ?? null, name: request.name ?? null, email: request.email ?? null,
  phone: request.phone ?? null, memberId: request.memberId ?? null,
})).digest("hex");

const blocked = (user: Data): boolean => user.subscriptionStatus === "refunded" ||
  ["disabled", "deleted", "suspended"].includes(String(user.accountStatus || "").trim().toLowerCase());

const requireOwner = (user: Data | undefined): Data => {
  if (!user || user.role !== "Cleaner" || blocked(user)) {
    teamFail("permission-denied", "Only a cleaning business account can manage a team.");
  }
  return user as Data;
};

const requireOwnerSubscription = (user: Data, now: number): void => {
  if (entitlementEnd(user) <= now) {
    teamFail("permission-denied", "Renew your subscription to add employees.");
  }
};

const requireEmployee = (user: Data | undefined): Data => {
  if (!user || user.role !== "Employee" || blocked(user)) {
    teamFail("permission-denied", "Sign in with an employee account to join a company.");
  }
  return user as Data;
};

const requireCode = (input: unknown): string =>
  normalizeInviteCode(input) ?? teamFail("invalid-argument", "Enter the 8-character code from your manager.");

// Maps an invite that cannot be joined to the message the employee sees.
const requireJoinable = (
  invite: CompanyInvite | undefined, now: number, callerEmail: string | null | undefined,
): CompanyInvite => {
  if (!invite) return teamFail("not-found", "This code is not valid. Check it with your manager.");
  const state = inviteState(invite, now);
  if (state === "expired") teamFail("failed-precondition", "This code has expired. Ask your manager for a new one.");
  if (state === "accepted") teamFail("failed-precondition", "This code has already been used.");
  if (state === "cancelled") teamFail("not-found", "This code is not valid. Check it with your manager.");
  if (!inviteEmailAllows(invite, callerEmail)) {
    teamFail("permission-denied", `This code is only for ${maskEmail(invite.email as string)}. ` +
      "Sign in with that email, or ask your manager for a new code.");
  }
  return invite;
};

export const teamJoinNotice = (member: CompanyMember, ownerId: string, now: number) => {
  const otherInvite = joinedWithOtherInvite(member.name, member.invitedAs);
  return {
    type: TEAM_JOIN_NOTIFICATION, fromUserId: member.uid, toUserId: ownerId, memberId: member.uid,
    inviteCode: member.inviteCode, title: "New team member",
    body: otherInvite ?
      `${member.name} joined your team using the invite for ${member.invitedAs}.` :
      `${member.name} joined your team.`,
    timestamp: new Date(now), read: false,
  };
};

const companyName = (user: Data, service: Data | undefined): string =>
  normalizePersonName(service?.name, TEAM_LIMITS.companyNameLength) ??
  normalizePersonName(user.name, TEAM_LIMITS.companyNameLength) ?? "Your company";

export const executeTeamOperation = async (
  db: Firestore, uid: string, raw: unknown, options: TeamOperationOptions = {},
): Promise<TeamResult> => {
  const request = validateTeamRequest(raw);
  const clock = options.clock ?? Date.now;
  const pick = options.pick ?? ((max: number) => randomInt(max));
  const userRef = db.collection("Users").doc(uid);
  const invites = db.collection(TEAM_COLLECTIONS.invites);
  const inviteRef = (code: string) => invites.doc(code) as DocumentReference;
  const companyRef = (id: string) => db.collection(TEAM_COLLECTIONS.companies).doc(id) as DocumentReference;
  const rosterRef = (companyId: string, memberId: string) =>
    companyRef(companyId).collection(TEAM_COLLECTIONS.roster).doc(memberId) as DocumentReference;
  const memberRef = (companyId: string, memberId: string) =>
    companyRef(companyId).collection(TEAM_COLLECTIONS.members).doc(memberId) as DocumentReference;

  // Read-only: no receipt, nothing written.
  if (request.action === "previewInvite") {
    const code = requireCode(request.code);
    return db.runTransaction(async (tx) => {
      requireEmployee((await tx.get(userRef)).data());
      const invite = requireJoinable(
        (await tx.get(inviteRef(code))).data() as CompanyInvite | undefined, clock(), options.callerEmail);
      const company = (await tx.get(companyRef(invite.companyId))).data() as Company | undefined;
      if (!company) teamFail("not-found", "This code is not valid. Check it with your manager.");
      return {action: request.action, preview: {
        companyId: invite.companyId, companyName: (company as Company).name, inviteName: invite.name,
        expiresAt: invite.expiresAt,
      }};
    });
  }

  const hash = requestHash(request);
  const receiptRef = db.collection("TeamOperations").doc(uid).collection("requests").doc(request.requestId);

  return db.runTransaction(async (tx: Transaction) => {
    const now = clock();
    const user = (await tx.get(userRef)).data();
    const receipt = await tx.get(receiptRef);
    if (receipt.exists) {
      if (receipt.data()?.requestHash !== hash) {
        teamFail("already-exists", "This request ID was used for a different action.");
      }
      return receipt.data()?.result as TeamResult;
    }
    // All reads happen above/inside each branch before the first write.
    const writes: Array<[DocumentReference, Data | null, boolean | "delete"]> = [];
    const write = (ref: DocumentReference, data: object, merge = false) => writes.push([ref, data as Data, merge]);
    const remove = (ref: DocumentReference) => writes.push([ref, null, "delete"]);
    let result: TeamResult;

    // Picks an unused code; collisions are astronomically rare but still checked.
    const freshCode = async (): Promise<string> => {
      for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
        const code = generateInviteCode(pick);
        if (!(await tx.get(inviteRef(code))).exists) return code;
      }
      return teamFail("aborted", "Could not create a code. Try again.");
    };

    const makeInvite = (code: string, fields: Pick<CompanyInvite, "name" | "email" | "phone">,
      replacesCode: string | null): CompanyInvite => ({
      code, companyId: uid, ...fields, status: "open", createdAt: now, expiresAt: now + INVITE_TTL_MS,
      acceptedBy: null, acceptedAt: null, cancelledAt: null, replacesCode,
    });

    // Creates the company (and the owner's member row) on first use; keeps its name current.
    const ensureCompany = async (owner: Data) => {
      const service = (await tx.get(db.collection("CleanerServices").doc(uid))).data();
      const existing = (await tx.get(companyRef(uid))).data() as Company | undefined;
      const name = companyName(owner, service);
      if (!existing) {
        const company: Company = {id: uid, ownerId: uid, name, weekStartsOn: "monday", createdAt: now, updatedAt: now};
        const member: CompanyMember = {
          uid, companyId: uid, name: normalizePersonName(owner.name) ?? name, role: "owner", status: "active",
          joinedAt: now, inviteCode: null, removedAt: null, removedBy: null, updatedAt: now,
        };
        return () => {
          write(companyRef(uid), company);
          write(memberRef(uid, uid), member);
        };
      }
      return () => {
        if (existing.name !== name) write(companyRef(uid), {name, updatedAt: now}, true);
      };
    };

    switch (request.action) {
    case "createInvite": {
      const owner = requireOwner(user);
      requireOwnerSubscription(owner, now);
      const name = normalizePersonName(request.name) ?? teamFail("invalid-argument", "Enter the employee's name.");
      const email = normalizeOptionalEmail(request.email);
      if (email === undefined) teamFail("invalid-argument", "Enter a valid email or leave it empty.");
      const phone = normalizeOptionalPhone(request.phone);
      if (phone === undefined) teamFail("invalid-argument", "Enter a valid phone number or leave it empty.");
      const open = await tx.get(invites.where("companyId", "==", uid).where("status", "==", "open"));
      if (open.docs.filter((doc) => inviteState(doc.data() as CompanyInvite, now) === "open").length >=
          TEAM_LIMITS.openInvites) {
        teamFail("resource-exhausted", "You have too many open invites. Cancel some before adding more.");
      }
      const saveCompany = await ensureCompany(owner);
      const invite = makeInvite(await freshCode(), {name, email: email ?? null, phone: phone ?? null}, null);
      saveCompany();
      write(inviteRef(invite.code), invite);
      result = {action: request.action, invite};
      break;
    }
    case "resendInvite":
    case "cancelInvite": {
      const owner = requireOwner(user);
      const code = requireCode(request.code);
      const old = (await tx.get(inviteRef(code))).data() as CompanyInvite | undefined;
      if (!old || old.companyId !== uid) teamFail("not-found", "This invite was not found.");
      const previous = old as CompanyInvite;
      if (previous.status === "accepted") teamFail("failed-precondition", "This invite has already been used.");
      if (request.action === "cancelInvite") {
        if (previous.status === "open") write(inviteRef(code), {status: "cancelled", cancelledAt: now}, true);
        result = {action: request.action, invite: {...previous, status: "cancelled",
          cancelledAt: previous.cancelledAt ?? now}};
        break;
      }
      if (previous.status === "cancelled") teamFail("failed-precondition", "This invite was cancelled.");
      requireOwnerSubscription(owner, now);
      const saveCompany = await ensureCompany(owner);
      const invite = makeInvite(await freshCode(),
        {name: previous.name, email: previous.email, phone: previous.phone}, code);
      saveCompany();
      write(inviteRef(code), {status: "cancelled", cancelledAt: now}, true);
      write(inviteRef(invite.code), invite);
      result = {action: request.action, invite};
      break;
    }
    case "acceptInvite": {
      const employee = requireEmployee(user);
      if (typeof employee.companyId === "string" && employee.companyId) {
        teamFail("failed-precondition", "You already belong to a company. Leave it before joining another.");
      }
      const code = requireCode(request.code);
      const invite = requireJoinable(
        (await tx.get(inviteRef(code))).data() as CompanyInvite | undefined, now, options.callerEmail);
      if (invite.companyId === uid) teamFail("permission-denied", "You cannot join your own company.");
      if (!(await tx.get(companyRef(invite.companyId))).exists) {
        teamFail("not-found", "This code is not valid. Check it with your manager.");
      }
      const member: CompanyMember = {
        uid, companyId: invite.companyId, name: normalizePersonName(employee.name) ?? invite.name,
        role: "employee", status: "active", joinedAt: now, inviteCode: code, invitedAs: invite.name,
        removedAt: null, removedBy: null, updatedAt: now,
      };
      write(inviteRef(code), {status: "accepted", acceptedBy: uid, acceptedAt: now}, true);
      write(memberRef(invite.companyId, uid), member);
      write(userRef, {companyId: invite.companyId}, true);
      // What coworkers see: name, join date and on-shift status only.
      const roster: RosterEntry = {
        uid, name: member.name, role: "employee", joinedAt: now, onShiftSince: null, updatedAt: now,
      };
      write(rosterRef(invite.companyId, uid), roster);
      // In-app notice for the owner; notifyTeamJoin turns it into a push.
      write(db.collection("Notifications").doc(teamJoinNotificationId(code)) as DocumentReference,
        teamJoinNotice(member, invite.companyId, now));
      result = {action: request.action, companyId: invite.companyId};
      break;
    }
    case "removeEmployee":
    case "leaveCompany": {
      const leaving = request.action === "leaveCompany";
      let companyId: string;
      let memberId: string;
      if (leaving) {
        const employee = requireEmployee(user);
        companyId = typeof employee.companyId === "string" ? employee.companyId : "";
        if (!companyId) teamFail("failed-precondition", "You are not part of a company.");
        memberId = uid;
      } else {
        requireOwner(user);
        companyId = uid;
        memberId = request.memberId ?? teamFail("invalid-argument", "Choose a team member.");
        if (memberId === uid) teamFail("invalid-argument", "You cannot remove yourself from your company.");
      }
      const memberSnap = await tx.get(memberRef(companyId, memberId));
      const member = memberSnap.data() as CompanyMember | undefined;
      if (!member || member.role !== "employee") teamFail("not-found", "This team member was not found.");
      const memberUserRef = db.collection("Users").doc(memberId) as DocumentReference;
      const memberUser = leaving ? user : (await tx.get(memberUserRef)).data();
      if ((member as CompanyMember).status === "active") {
        write(memberRef(companyId, memberId),
          {status: "removed", removedAt: now, removedBy: uid, updatedAt: now}, true);
      }
      // Only clear the link that points at THIS company.
      if (memberUser?.companyId === companyId) write(memberUserRef, {companyId: null}, true);
      remove(rosterRef(companyId, memberId));
      result = {action: request.action, memberId};
      break;
    }
    default:
      return teamFail("invalid-argument", "Unsupported team action.");
    }

    for (const [ref, data, mode] of writes) {
      if (mode === "delete") tx.delete(ref);
      else if (mode) tx.set(ref, data as Data, {merge: true});
      else tx.set(ref, data as Data);
    }
    tx.set(receiptRef, {action: request.action, requestHash: hash, result, createdAt: now});
    return result;
  });
};
