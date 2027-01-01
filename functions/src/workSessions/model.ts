export interface WorkSessionConfig {
  enabled: boolean;
  graceHours: number;
  hardCapHours: number;
  manualEntryMaxAgeDays: number;
}

export const DEFAULT_WORK_SESSION_CONFIG: Readonly<WorkSessionConfig> = Object.freeze({
  enabled: false, graceHours: 3, hardCapHours: 12, manualEntryMaxAgeDays: 7,
});
export const REQUIRED_INSTRUCTIONS_VERSION = 2;
export const HOUR_MS = 3600000;

export const parseWorkSessionConfig = (raw: unknown): WorkSessionConfig => {
  if (!raw || typeof raw !== "object") return {...DEFAULT_WORK_SESSION_CONFIG};
  const data = raw as Record<string, unknown>;
  const hours = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 12;
  const valid = typeof data.enabled === "boolean" && hours(data.graceHours) && hours(data.hardCapHours) &&
    data.graceHours <= data.hardCapHours && typeof data.manualEntryMaxAgeDays === "number" &&
    Number.isInteger(data.manualEntryMaxAgeDays) && data.manualEntryMaxAgeDays >= 1 && data.manualEntryMaxAgeDays <= 30;
  return valid ? {
    enabled: data.enabled as boolean, graceHours: data.graceHours as number,
    hardCapHours: data.hardCapHours as number, manualEntryMaxAgeDays: data.manualEntryMaxAgeDays as number,
  } : {...DEFAULT_WORK_SESSION_CONFIG};
};

export type WorkSessionStatus = "active" | "needsReview" | "confirmed" | "discarded";
export type WorkSessionAction = "clockIn" | "clockOut" | "addManual" | "confirm" | "edit" | "discard" |
  "reconcile" | "requestReview" | "setPlannedFinish" | "editEarnings" | "setDetails";

/** Longest "what did you work on" text kept on a session. */
export const WORK_DETAILS_MAX = 500;

export interface WorkSessionRequest {
  action: WorkSessionAction;
  requestId: string;
  sessionId?: string;
  jobId?: string | null;
  workName?: string;
  /** Total amount for unlinked work, independent of its hours. */
  expectedEarnings?: number;
  reportingTimeZone?: string;
  plannedFinishAt?: number;
  startedAt?: number;
  endedAt?: number;
  note?: string;
  expectedRevision?: number;
  /** What was done during the shift (clockOut, setDetails). "" clears it. */
  workDetails?: string;
  /**
   * Team Time Clock owner acting on an employee's records: the employee's uid.
   * Only with OWNER_WORK_ACTIONS; the caller must own the employee's company.
   */
  workerId?: string;
}

export interface SessionTimes {
  startedAt: number;
  endedAt: number | null;
  status: WorkSessionStatus;
}

export interface WorkSessionAudit {
  action: string;
  actorId: string;
  at: number;
  before: SessionTimes | null;
  after: SessionTimes;
  note: string;
  stopReason?: string;
  eventId?: string;
  beforeExpectedEarnings?: number | null;
  afterExpectedEarnings?: number | null;
  beforeWorkDetails?: string | null;
  afterWorkDetails?: string | null;
  /** Set when the company owner made this change to an employee's record. */
  actorRole?: "owner";
}

export interface WorkSession {
  id: string;
  /** The person who worked: a Cleaner (owner) or an Employee. */
  cleanerId: string;
  /** Employees only: the company (owner uid) the hours belong to. */
  companyId?: string | null;
  jobId: string | null;
  /** Optional for records created before named work was introduced. */
  workName?: string;
  /** Total amount for unlinked work, independent of its hours. */
  expectedEarnings?: number;
  /**
   * What the person worked on, e.g. "Kitchen + 2 baths at 42 Oak St".
   * Separate from `note`, which corrections overwrite with their reason.
   */
  workDetails?: string;
  jobSnapshot: {
    title: string;
    customerId: string | null;
    scheduledStartAt: number | null;
    expectedHours: number | null;
    scheduleTimeZone: string | null;
  } | null;
  paySnapshot: {
    basis: "flat" | "hourly" | "sqft" | "general";
    hourlyRate: number | null;
    rateSource: "job" | "cleanerDefault" | "unavailable";
    capturedAt: number;
  };
  reportingTimeZone: string;
  /** manualOwner: added by the company owner for an employee (Team Time Clock). */
  source: "clock" | "manualCleaner" | "manualOwner";
  status: WorkSessionStatus;
  startedAt: number;
  endedAt: number | null;
  expectedEndAt: number | null;
  autoStopAt: number;
  timingConfig: WorkSessionConfig;
  durationMs: number;
  estimatedDurationMs: number;
  stopReason: string | null;
  note: string;
  editHistory: WorkSessionAudit[];
  createdAt: number;
  updatedAt: number;
  revision?: number;
}

export interface WorkSessionResult {
  sessionId: string;
  status: WorkSessionStatus;
  startedAt: number;
  endedAt: number | null;
  durationMs: number;
  revision?: number;
}

export class WorkSessionError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "WorkSessionError";
  }
}

export const fail = (code: string, message: string): never => {
  throw new WorkSessionError(code, message);
};

export const finiteTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export const validWorkEarnings = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000000 &&
  Math.abs(value * 100 - Math.round(value * 100)) < 0.0000001;

export const validateInterval = (start: unknown, end: unknown, now: number, capHours: number): void => {
  if (!finiteTime(start) || !finiteTime(end) || start >= end || end > now) {
    fail("invalid-argument", "Enter valid start and finish times, with finish after start and not in the future.");
  }
  if ((end as number) - (start as number) > capHours * HOUR_MS) {
    fail("invalid-argument", `A work session cannot exceed ${capHours} hours.`);
  }
};

export const entitlementEnd = (user: Record<string, unknown>): number => {
  const time = (value: unknown) => finiteTime(value) ? value : 0;
  return Math.max(time(user.subscriptionEndDate), time(user.visibilityGraceUntil));
};

export const isBlockedAccount = (user: Record<string, unknown>): boolean => user.subscriptionStatus === "refunded" ||
  ["disabled", "deleted", "suspended"].includes(String(user.accountStatus || "").trim().toLowerCase());

export const requireCleaner = (user: Record<string, unknown> | undefined): void => {
  if (!user || user.role !== "Cleaner" || isBlockedAccount(user)) {
    fail("permission-denied", "A valid cleaner account is required.");
  }
};

/**
 * Team Time Clock: what an Employee may do to their OWN sessions. No manual
 * records, deletes or earnings — adding, deleting and editing for others is
 * the owner's (Phase 4). `edit` is "correct my own entry" and needs a reason.
 */
export const EMPLOYEE_WORK_ACTIONS: readonly WorkSessionAction[] = Object.freeze([
  "clockIn", "clockOut", "reconcile", "requestReview", "confirm", "edit", "setPlannedFinish", "setDetails",
]);

export type WorkerAccess =
  | {role: "Cleaner"}
  | {role: "Employee"; companyId: string}
  | {role: "Owner"; companyId: string; workerId: string};

/**
 * What an owner may do to an EMPLOYEE's records: add an entry, correct times,
 * delete, and set the real finish of a forgotten clock-out. Never clock an
 * employee in or out, and never change their own words (work details).
 */
export const OWNER_WORK_ACTIONS: readonly WorkSessionAction[] = Object.freeze([
  "addManual", "edit", "discard", "confirm",
]);
/** Owners fix payroll after the fact, so they get a longer window than 7 days. */
export const OWNER_MANUAL_MAX_AGE_DAYS = 31;

// Reason rules for owner changes: edits, deletes and fixes explain themselves.
export const requireOwnerRequest = (request: WorkSessionRequest): void => {
  if (!OWNER_WORK_ACTIONS.includes(request.action)) {
    fail("permission-denied", "The employee makes this change from their own app.");
  }
  if (request.jobId) fail("invalid-argument", "Employee entries are not linked to jobs.");
  if (request.action !== "addManual" && !String(request.note || "").trim()) {
    fail("invalid-argument", "Add a reason for this change.");
  }
};

// Checks that need no reads: account state, allowed action, no job, reason on corrections.
export const requireEmployeeRequest = (
  user: Record<string, unknown>, request: WorkSessionRequest,
): string => {
  if (isBlockedAccount(user)) fail("permission-denied", "This account is not active.");
  if (!EMPLOYEE_WORK_ACTIONS.includes(request.action)) {
    fail("permission-denied", "Ask your manager to make this change.");
  }
  if (request.jobId) fail("invalid-argument", "Employees clock in without a job.");
  if (request.workerId) fail("permission-denied", "You can only change your own hours.");
  if (request.action === "edit" && !String(request.note || "").trim()) {
    fail("invalid-argument", "Add a reason for this correction.");
  }
  const companyId = typeof user.companyId === "string" ? user.companyId : "";
  if (!companyId) fail("permission-denied", "Join a company to use the time clock.");
  return companyId;
};

export const requireNewWorkAccess = (user: Record<string, unknown>, now: number): void => {
  if (entitlementEnd(user) <= now) fail("permission-denied", "An active subscription is required to clock in.");
  requireWorkOnboarding(user);
};

export const requireWorkOnboarding = (user: Record<string, unknown>): void => {
  const location = user.serviceLocation as Record<string, unknown> | undefined;
  if (user.instructionsAccepted !== true || Number(user.instructionsVersionAccepted) < REQUIRED_INSTRUCTIONS_VERSION ||
      typeof user.instructionsVersionAccepted !== "number" || !Number.isInteger(user.instructionsVersionAccepted) ||
      !String(user.name || "").trim() || !/^\+1-\d{3}-\d{3}-\d{4}$/.test(String(user.phone || "").trim()) ||
      !location || !String(location.city || "").trim() || !String(location.state || "").trim() ||
      typeof location.latitude !== "number" || !Number.isFinite(location.latitude) ||
      typeof location.longitude !== "number" || !Number.isFinite(location.longitude)) {
    fail("failed-precondition", "Complete the cleaner instructions and required business information first.");
  }
};

export const hasOverlap = (session: WorkSession, start: number, end: number): boolean =>
  session.status !== "discarded" && session.startedAt < end &&
  (session.endedAt ?? session.autoStopAt) > start;

export const sessionResult = (session: WorkSession): WorkSessionResult => ({
  sessionId: session.id, status: session.status, startedAt: session.startedAt,
  endedAt: session.endedAt, durationMs: session.durationMs,
  revision: session.revision ?? 0,
});

export const validateRequest = (raw: unknown): WorkSessionRequest => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("invalid-argument", "Invalid session request.");
  const data = raw as Record<string, unknown>;
  const actions = ["clockIn", "clockOut", "addManual", "confirm", "edit", "discard", "reconcile", "requestReview",
    "setPlannedFinish", "editEarnings", "setDetails"];
  if (typeof data.action !== "string" || !actions.includes(data.action) || typeof data.requestId !== "string" ||
      !/^[A-Za-z0-9_-]{8,100}$/.test(data.requestId)) {
    fail("invalid-argument", "A valid action and unique request ID are required.");
  }
  const allowed = ["action", "requestId", "sessionId", "jobId", "workName", "reportingTimeZone", "plannedFinishAt",
    "startedAt", "endedAt", "note", "expectedRevision", "expectedEarnings", "workDetails", "workerId"];
  if (Object.keys(data).some((key) => !allowed.includes(key))) fail("invalid-argument", "Unexpected request field.");
  for (const key of ["sessionId", "jobId", "workerId"]) {
    if (data[key] !== undefined && data[key] !== null &&
        (typeof data[key] !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(data[key] as string))) {
      fail("invalid-argument", "Invalid session or job identifier.");
    }
  }
  for (const key of ["startedAt", "endedAt", "plannedFinishAt"]) {
    if (data[key] !== undefined && !finiteTime(data[key])) fail("invalid-argument", "Invalid timestamp.");
  }
  if (data.note !== undefined && (typeof data.note !== "string" || data.note.length > 1000)) {
    fail("invalid-argument", "Notes must contain at most 1000 characters.");
  }
  if (data.workName !== undefined && (typeof data.workName !== "string" ||
      !data.workName.trim() || data.workName.length > 120 ||
      !["clockIn", "addManual"].includes(String(data.action)) || !!data.jobId)) {
    fail("invalid-argument", "Enter a work name of 1–120 characters for unlinked work.");
  }
  if (data.expectedRevision !== undefined && (!finiteTime(data.expectedRevision) ||
      !["confirm", "edit", "discard", "requestReview", "editEarnings", "setDetails"].includes(String(data.action)))) {
    fail("invalid-argument", "A valid record revision is required for this action.");
  }
  if (data.expectedEarnings !== undefined && (!validWorkEarnings(data.expectedEarnings) ||
      !["clockIn", "addManual", "editEarnings"].includes(String(data.action)) || !!data.jobId)) {
    fail("invalid-argument", "Enter total general-work earnings from $0 to $1,000,000, with up to two decimals.");
  }
  if (data.workDetails !== undefined && (typeof data.workDetails !== "string" ||
      data.workDetails.trim().length > WORK_DETAILS_MAX || !["clockOut", "setDetails"].includes(String(data.action)))) {
    fail("invalid-argument", `Work details can be up to ${WORK_DETAILS_MAX} characters.`);
  }
  if (data.action === "setDetails" && typeof data.workDetails !== "string") {
    fail("invalid-argument", "Enter the work details to save.");
  }
  if (data.action === "editEarnings" &&
      (!validWorkEarnings(data.expectedEarnings) || !finiteTime(data.expectedRevision))) {
    fail("invalid-argument", "Enter total earnings and the current record revision.");
  }
  const creating = data.action === "clockIn" || data.action === "addManual";
  if (creating) {
    if (typeof data.reportingTimeZone !== "string" || data.reportingTimeZone.length > 80) {
      fail("invalid-argument", "Choose a reporting timezone.");
    }
    try {
      new Intl.DateTimeFormat("en", {timeZone: data.reportingTimeZone as string}).format();
    } catch {
      fail("invalid-argument", "Invalid reporting timezone.");
    }
    if (data.sessionId !== undefined) fail("invalid-argument", "New sessions cannot supply an existing session ID.");
  } else {
    if (!data.sessionId) fail("invalid-argument", "Select a work session.");
    if (data.jobId !== undefined || data.reportingTimeZone !== undefined ||
        (data.plannedFinishAt !== undefined && data.action !== "setPlannedFinish")) {
      fail("invalid-argument", "An existing session's job, timezone and deadlines cannot be changed.");
    }
  }
  if (data.action === "clockIn" && data.endedAt !== undefined) {
    fail("invalid-argument", "A live timer cannot supply an actual finish time.");
  }
  if ((data.action === "clockOut" || data.action === "discard" ||
      data.action === "reconcile" || data.action === "requestReview" || data.action === "setPlannedFinish" ||
      data.action === "editEarnings") &&
      (data.startedAt !== undefined || data.endedAt !== undefined)) {
    fail("invalid-argument", "Use review or edit to change recorded times.");
  }
  if ((data.action === "addManual" || data.action === "confirm" || data.action === "edit") &&
      (!finiteTime(data.startedAt) || !finiteTime(data.endedAt))) {
    fail("invalid-argument", "Both start and finish times are required.");
  }
  if (data.action === "addManual" && data.plannedFinishAt !== undefined) {
    fail("invalid-argument", "A manual record already has a finish time.");
  }
  if (data.action === "setPlannedFinish" && !finiteTime(data.plannedFinishAt)) {
    fail("invalid-argument", "Choose a planned finish time.");
  }
  return data as unknown as WorkSessionRequest;
};

// Team Time Clock: the employee is told when the owner changes their hours.
export const OWNER_CHANGE_NOTIFICATION = "work_owner_change";
export const ownerChangeNotificationId = (sessionId: string, requestId: string) =>
  `work-owner-change-${sessionId}-${requestId}`;

const changeDay = (time: number, timeZone: string): string => {
  const options: Intl.DateTimeFormatOptions = {weekday: "short", month: "short", day: "numeric"};
  try {
    return new Intl.DateTimeFormat("en-US", {...options, timeZone}).format(new Date(time));
  } catch {
    return new Intl.DateTimeFormat("en-US", options).format(new Date(time));
  }
};

// e.g. "Harrison corrected your hours for Tue, Dec 30: Left at 5, not 6"
export const ownerChangeMessage = (input: {
  action: string; ownerName: string; startedAt: number; timeZone: string; note?: string | null;
}): {title: string; body: string} => {
  const who = input.ownerName.trim() || "Your manager";
  const day = changeDay(input.startedAt, input.timeZone);
  const what: Record<string, string> = {
    addManual: `added an entry to your hours for ${day}`,
    edit: `corrected your hours for ${day}`,
    confirm: `set the finish time of your ${day} shift`,
    discard: `deleted your entry for ${day}`,
  };
  const reason = String(input.note || "").trim();
  return {
    title: "Your hours were updated",
    body: `${who} ${what[input.action] || `updated your hours for ${day}`}${reason ? `: ${reason}` : "."}`,
  };
};
