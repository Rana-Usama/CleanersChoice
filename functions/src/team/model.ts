/**
 * Team Time Clock — shared data model.
 *
 * The server owns these types; the app re-exports them from src/types/team.ts
 * so both sides validate invite codes and names the same way.
 *
 * Collections (all written ONLY by the teamOperation function):
 *   Companies/{ownerUid}                 one company per owner
 *   Companies/{ownerUid}/Members/{uid}   owner + employees
 *   CompanyInvites/{code}                one document per invite code
 *   Users/{uid}.companyId                set when an employee joins
 *
 * All times are epoch milliseconds, like WorkSessions.
 */

export type UserRole = "Customer" | "Cleaner" | "Employee";
export const USER_ROLES: readonly UserRole[] = Object.freeze(["Customer", "Cleaner", "Employee"]);
export const isUserRole = (value: unknown): value is UserRole =>
  typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);

export const TEAM_COLLECTIONS = Object.freeze({
  companies: "Companies",
  members: "Members",
  /** Public team list for coworkers: Companies/{id}/Roster/{uid}. */
  roster: "Roster",
  invites: "CompanyInvites",
});

/** No 0/O, 1/I/L or U/V so a code read out loud cannot be misheard. */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTWXYZ23456789";
export const INVITE_CODE_LENGTH = 8;
export const INVITE_TTL_MS = 7 * 24 * 3600000;

export const TEAM_LIMITS = Object.freeze({
  /** Open invites per company, so a script cannot fill the collection. */
  openInvites: 25,
  nameLength: 60,
  companyNameLength: 80,
});

export type WeekStart = "monday";

export interface Company {
  /** Same as ownerId: the company document id is the owner's uid. */
  id: string;
  ownerId: string;
  name: string;
  weekStartsOn: WeekStart;
  createdAt: number;
  updatedAt: number;
}

export type MemberRole = "owner" | "employee";
export type MemberStatus = "active" | "removed";

export interface CompanyMember {
  uid: string;
  companyId: string;
  name: string;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: number;
  /** The invite the employee joined with; null for the owner. */
  inviteCode: string | null;
  /** The name the owner put on that invite, to spot a code used by someone else. */
  invitedAs?: string | null;
  removedAt: number | null;
  /** Owner uid when removed, the employee's own uid when they left. */
  removedBy: string | null;
  updatedAt: number;
}

/**
 * What coworkers may see about each other (Companies/{id}/Roster/{uid}):
 * name, join date and whether they are on shift. Member rows hold more (which
 * invite was used, who removed whom), so employees never read those. Only
 * ACTIVE employees have a roster entry; it is deleted on remove/leave.
 */
export interface RosterEntry {
  uid: string;
  name: string;
  role: "employee";
  joinedAt: number;
  /** When the current shift started; null when not clocked in. */
  onShiftSince: number | null;
  updatedAt: number;
}

export type InviteStatus = "open" | "accepted" | "cancelled";
/** What the app shows: an open invite past its expiry reads as expired. */
export type InviteState = InviteStatus | "expired";

export interface CompanyInvite {
  code: string;
  companyId: string;
  /** Who the owner meant to invite; shown in the Invited list. */
  name: string;
  /** When set, only an account signed in with this email can use the code. */
  email: string | null;
  phone: string | null;
  status: InviteStatus;
  createdAt: number;
  expiresAt: number;
  acceptedBy: string | null;
  acceptedAt: number | null;
  cancelledAt: number | null;
  /** The code this one replaced (resend), for the audit trail. */
  replacesCode: string | null;
}

export type TeamAction = "createInvite" | "cancelInvite" | "resendInvite" | "previewInvite" |
  "acceptInvite" | "removeEmployee" | "leaveCompany";

export interface TeamRequest {
  action: TeamAction;
  /** Retries of the same request send the same id and get the same result. */
  requestId: string;
  code?: string;
  name?: string;
  email?: string | null;
  phone?: string | null;
  memberId?: string;
}

export interface InvitePreview {
  companyId: string;
  companyName: string;
  inviteName: string;
  expiresAt: number;
}

export interface TeamResult {
  action: TeamAction;
  /** createInvite / resendInvite */
  invite?: CompanyInvite;
  /** previewInvite */
  preview?: InvitePreview;
  /** acceptInvite */
  companyId?: string;
  /** removeEmployee / leaveCompany */
  memberId?: string;
}

export class TeamError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "TeamError";
  }
}

export const teamFail = (code: string, message: string): never => {
  throw new TeamError(code, message);
};

// `pick(max)` returns a uniform integer in [0, max); the server passes crypto.randomInt.
export const generateInviteCode = (pick: (max: number) => number): string => {
  let code = "";
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
    code += INVITE_CODE_ALPHABET[pick(INVITE_CODE_ALPHABET.length)];
  }
  return code;
};

// Accepts "k7pm-4xq2", " K7PM 4XQ2 " etc. Returns the stored form or null.
export const normalizeInviteCode = (input: unknown): string | null => {
  if (typeof input !== "string") return null;
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== INVITE_CODE_LENGTH) return null;
  for (const char of code) {
    if (!INVITE_CODE_ALPHABET.includes(char)) return null;
  }
  return code;
};

// "K7PM4XQ2" → "K7PM-4XQ2" for display and sharing.
export const formatInviteCode = (code: string): string =>
  code.length === INVITE_CODE_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code;

export const inviteState = (invite: Pick<CompanyInvite, "status" | "expiresAt">, now: number): InviteState =>
  invite.status === "open" && invite.expiresAt <= now ? "expired" : invite.status;

// Trimmed, single-spaced name, or null when empty or too long.
export const normalizePersonName = (input: unknown, max: number = TEAM_LIMITS.nameLength): string | null => {
  if (typeof input !== "string") return null;
  const name = input.trim().replace(/\s+/g, " ");
  return name.length > 0 && name.length <= max ? name : null;
};

// Optional field: empty → null, invalid → undefined (reject), valid → lowercased email.
export const normalizeOptionalEmail = (input: unknown): string | null | undefined => {
  if (input == null || (typeof input === "string" && input.trim() === "")) return null;
  if (typeof input !== "string") return undefined;
  const email = input.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
};

// Optional field: empty → null, invalid → undefined (reject), valid → digits with optional leading +.
export const normalizeOptionalPhone = (input: unknown): string | null | undefined => {
  if (input == null || (typeof input === "string" && input.trim() === "")) return null;
  if (typeof input !== "string") return undefined;
  const phone = input.trim().replace(/[\s().-]/g, "");
  return /^\+?\d{7,15}$/.test(phone) ? phone : undefined;
};

// Notifications written by acceptInvite (server only; the rules block client copies).
export const TEAM_JOIN_NOTIFICATION = "team_member_joined";
export const teamJoinNotificationId = (code: string) => `team-join-${code}`;

// The invite is locked to an email: does the signed-in account match it?
export const inviteEmailAllows = (
  invite: Pick<CompanyInvite, "email">, callerEmail: string | null | undefined,
): boolean => !invite.email || (typeof callerEmail === "string" &&
  callerEmail.trim().toLowerCase() === invite.email.trim().toLowerCase());

// "jessica@gmail.com" -> "j•••a@gmail.com": enough to recognise, not to read out.
export const maskEmail = (email: string): string => {
  const [local, domain] = email.split("@");
  if (!domain) return "•••";
  const head = local.slice(0, 1);
  const tail = local.length > 2 ? local.slice(-1) : "";
  return `${head}•••${tail}@${domain}`;
};

// Did someone join with an invite made for a different person? Compares first
// names, allowing a short form of 3+ letters: "Jessica Lee" / "Jess" match,
// "Sam" / "Jessica" do not. Errs towards NOT flagging; the owner still sees
// every name in the list.
export const joinedWithOtherInvite = (memberName: string, invitedAs: string | null | undefined): boolean => {
  if (!invitedAs) return false;
  const first = (name: string) => name.trim().toLowerCase().split(/\s+/)[0] || "";
  const [a, b] = [first(memberName), first(invitedAs)].sort((x, y) => x.length - y.length);
  return a === b ? false : !(a.length >= 3 && b.startsWith(a));
};
