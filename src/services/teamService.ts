import auth from '@react-native-firebase/auth';
import type {ServiceType} from '../constants/serviceTypes';
import {
  BusinessDay,
  CompanyPackage,
  normalizeBusinessHours,
  normalizeImages,
  normalizePackages,
  normalizeServiceTypes,
} from '../utils/companyProfile';
import firebase from '@react-native-firebase/app';
import firestore from '@react-native-firebase/firestore';
import type {
  Company,
  CompanyInvite,
  CompanyMember,
  InvitePreview,
  RosterEntry,
  TeamRequest,
  TeamResult,
} from '../types/team';
import {TEAM_COLLECTIONS} from '../types/team';
import type {WorkSession} from '../types/workSession';

export class TeamServiceError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'TeamServiceError';
  }
}

/** Network failures are safe to retry with the SAME request id. */
export const isRetryableTeamError = (error: unknown) =>
  error instanceof TeamServiceError &&
  ['unavailable', 'internal', 'aborted'].includes(error.code);

/** Keep one id per user action and reuse it when retrying that action. */
export const createTeamRequestId = (): string =>
  firestore().collection('TeamOperations').doc().id;

export const operateTeam = async (
  request: TeamRequest,
): Promise<TeamResult> => {
  const user = auth().currentUser;
  if (!user) {
    throw new TeamServiceError('unauthenticated', 'Please sign in again.');
  }
  const projectId = firebase.app().options.projectId;
  if (!projectId) {
    throw new TeamServiceError('unavailable', 'Teams are not configured.');
  }
  const token = await user.getIdToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(
      `https://us-central1-${projectId}.cloudfunctions.net/teamOperation`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(request),
        signal: controller.signal,
      },
    );
    const body = await response.json();
    if (!response.ok) {
      console.log(
        '[teamService] request failed',
        request.action,
        response.status,
        body?.error?.code,
      );
      throw new TeamServiceError(
        body?.error?.code || 'unavailable',
        body?.error?.message || 'Could not update your team. Try again.',
      );
    }
    if (body?.result?.action !== request.action) {
      throw new TeamServiceError(
        'unavailable',
        'Unexpected server response. Try again.',
      );
    }
    return body.result as TeamResult;
  } catch (error) {
    if (error instanceof TeamServiceError) {
      throw error;
    }
    console.log('[teamService] network error', request.action, error);
    throw new TeamServiceError(
      'unavailable',
      'Could not reach the server. Check your connection and try again.',
    );
  } finally {
    clearTimeout(timeout);
  }
};

const required = <T>(value: T | undefined): T => {
  if (value === undefined) {
    throw new TeamServiceError(
      'unavailable',
      'Unexpected server response. Try again.',
    );
  }
  return value;
};

// ── Employee ──────────────────────────────────────────────────────────────
export const previewInvite = async (code: string): Promise<InvitePreview> =>
  required(
    (
      await operateTeam({
        action: 'previewInvite',
        requestId: createTeamRequestId(),
        code,
      })
    ).preview,
  );

export const acceptInvite = async (input: {code: string; requestId: string}) =>
  required((await operateTeam({action: 'acceptInvite', ...input})).companyId);

export const leaveCompany = (requestId: string) =>
  operateTeam({action: 'leaveCompany', requestId});

// ── Owner ─────────────────────────────────────────────────────────────────
export const createInvite = async (input: {
  requestId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
}): Promise<CompanyInvite> =>
  required((await operateTeam({action: 'createInvite', ...input})).invite);

export const resendInvite = async (input: {
  requestId: string;
  code: string;
}): Promise<CompanyInvite> =>
  required((await operateTeam({action: 'resendInvite', ...input})).invite);

export const cancelInvite = (input: {requestId: string; code: string}) =>
  operateTeam({action: 'cancelInvite', ...input});

export const removeEmployee = (input: {requestId: string; memberId: string}) =>
  operateTeam({action: 'removeEmployee', ...input});

// ── Owner live reads (rules: the owner reads their own company only) ───────
type Unsubscribe = () => void;
type OnError = (error: Error) => void;

/** Null until the owner sends their first invite (the server creates it then). */
export const subscribeCompany = (
  ownerId: string,
  onData: (company: Company | null) => void,
  onError: OnError,
): Unsubscribe =>
  firestore()
    .collection(TEAM_COLLECTIONS.companies)
    .doc(ownerId)
    .onSnapshot(
      snap => onData(snap?.exists ? (snap.data() as Company) : null),
      onError,
    );

/** Every member row, including the owner's and removed ones; filter in the UI. */
export const subscribeMembers = (
  ownerId: string,
  onData: (members: CompanyMember[]) => void,
  onError: OnError,
): Unsubscribe =>
  firestore()
    .collection(TEAM_COLLECTIONS.companies)
    .doc(ownerId)
    .collection(TEAM_COLLECTIONS.members)
    .onSnapshot(
      snap =>
        onData((snap?.docs ?? []).map(doc => doc.data() as CompanyMember)),
      onError,
    );

/**
 * Open invites, newest first. Sorted here rather than with orderBy so the
 * query needs no composite index (two equality filters merge on their own).
 */
export const subscribeOpenInvites = (
  ownerId: string,
  onData: (invites: CompanyInvite[]) => void,
  onError: OnError,
): Unsubscribe =>
  firestore()
    .collection(TEAM_COLLECTIONS.invites)
    .where('companyId', '==', ownerId)
    .where('status', '==', 'open')
    .onSnapshot(
      snap =>
        onData(
          (snap?.docs ?? [])
            .map(doc => doc.data() as CompanyInvite)
            .sort((a, b) => b.createdAt - a.createdAt),
        ),
      onError,
    );

/** One-off read, e.g. right after the first invite created the company. */
export const getCompanyName = async (
  ownerId: string,
): Promise<string | null> => {
  try {
    const snap = await firestore()
      .collection(TEAM_COLLECTIONS.companies)
      .doc(ownerId)
      .get();
    return (snap.data() as Company | undefined)?.name ?? null;
  } catch (error) {
    console.log('[teamService] company read failed', error);
    return null;
  }
};

/**
 * The company's sessions that started in [from − 12h, to): the 12h lead-in
 * catches a shift that began before the week and is still running now (no
 * session runs longer). Uses the companyId + startedAt index; rules let only
 * the owner (companyId is their uid) run it.
 */
export const subscribeTeamSessions = (
  ownerId: string,
  range: {from: number; to: number},
  onData: (sessions: WorkSession[]) => void,
  onError: OnError,
): Unsubscribe =>
  firestore()
    .collection('WorkSessions')
    .where('companyId', '==', ownerId)
    .where('startedAt', '>=', Math.max(0, range.from - 12 * 3600000))
    .where('startedAt', '<', range.to)
    .orderBy('startedAt', 'asc')
    .onSnapshot(
      snap =>
        onData(
          (snap?.docs ?? []).map(
            doc => ({...doc.data(), id: doc.id} as WorkSession),
          ),
        ),
      onError,
    );

// ── Employee: the company they work for ───────────────────────────────────
/** Coworkers (active employees): name, join date and on-shift only. */
export const subscribeRoster = (
  companyId: string,
  onData: (entries: RosterEntry[]) => void,
  onError: OnError,
): Unsubscribe =>
  firestore()
    .collection(TEAM_COLLECTIONS.companies)
    .doc(companyId)
    .collection(TEAM_COLLECTIONS.roster)
    .onSnapshot(
      snap =>
        onData(
          (snap?.docs ?? []).map(
            doc => ({...doc.data(), uid: doc.id} as RosterEntry),
          ),
        ),
      onError,
    );

export interface CompanyContact {
  businessName: string | null;
  city: string | null;
  state: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerPhoto: string | null;
  description: string;
  services: ServiceType[];
  packages: CompanyPackage[];
  hours: BusinessDay[];
  hasHours: boolean;
  images: string[];
}

/**
 * Business details for the employee's Company tab: the owner's listing
 * (CleanerServices — readable by active members even while it is hidden from
 * customers) and the owner's profile (Users).
 */
export const getCompanyContact = async (
  ownerId: string,
): Promise<CompanyContact> => {
  const [service, owner] = await Promise.all([
    firestore()
      .collection('CleanerServices')
      .doc(ownerId)
      .get()
      .catch(() => null),
    firestore().collection('Users').doc(ownerId).get(),
  ]);
  const listing = service?.data() ?? {};
  const user = owner.data() ?? {};
  const hours = normalizeBusinessHours(listing.availability);
  return {
    businessName: listing.name ?? null,
    city: listing.location?.city ?? null,
    state: listing.location?.state ?? null,
    ownerName: user.name ?? null,
    ownerPhone: listing.phone || user.phone || null,
    ownerPhoto: user.profile || listing.image || null,
    description: String(listing.description ?? '').trim(),
    services: normalizeServiceTypes(listing.type),
    packages: normalizePackages(listing.packages),
    hours,
    hasHours: hours.some(day => day.hours),
    images: normalizeImages(listing.serviceImages),
  };
};

/** When the signed-in employee joined (their own member row). */
export const getMyJoinedAt = async (
  companyId: string,
  uid: string,
): Promise<number | null> => {
  const member = await firestore()
    .collection(TEAM_COLLECTIONS.companies)
    .doc(companyId)
    .collection(TEAM_COLLECTIONS.members)
    .doc(uid)
    .get();
  return (member.data() as CompanyMember | undefined)?.joinedAt ?? null;
};
