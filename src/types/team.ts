export type {
  UserRole,
  WeekStart,
  Company,
  MemberRole,
  MemberStatus,
  CompanyMember,
  RosterEntry,
  InviteStatus,
  InviteState,
  CompanyInvite,
  TeamAction,
  TeamRequest,
  TeamResult,
  InvitePreview,
} from '../../functions/src/team/model';
export {
  USER_ROLES,
  isUserRole,
  TEAM_COLLECTIONS,
  TEAM_LIMITS,
  INVITE_TTL_MS,
  INVITE_CODE_LENGTH,
  formatInviteCode,
  normalizeInviteCode,
  inviteState,
  normalizePersonName,
  joinedWithOtherInvite,
  TEAM_JOIN_NOTIFICATION,
  normalizeOptionalEmail,
  normalizeOptionalPhone,
} from '../../functions/src/team/model';

import type {UserRole} from '../../functions/src/team/model';

/**
 * Team fields on Users/{uid}. Only the server writes `companyId`
 * (set on acceptInvite, cleared on remove/leave); the rules lock it.
 */
export interface TeamUserFields {
  role: UserRole;
  /** Employees: the owner's uid once they have joined. Absent otherwise. */
  companyId?: string | null;
}

/** An employee with a companyId has joined; without one they must enter a code. */
export const hasJoinedCompany = (user?: Partial<TeamUserFields> | null) =>
  user?.role === 'Employee' &&
  typeof user.companyId === 'string' &&
  user.companyId.length > 0;
