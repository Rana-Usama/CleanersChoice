import {
  createWorkSessionRequestId,
  operateWorkSession,
} from './workSessionService';
import type {WorkSessionResult} from '../types/workSession';

/**
 * Team Time Clock: the owner changing an EMPLOYEE's hours. Every call names
 * the employee (workerId); the server checks the owner's company and requires
 * a reason for corrections, fixes and deletes (see OWNER_WORK_ACTIONS).
 * Keep one requestId per form and reuse it when retrying that same change.
 */
export const newOwnerRequestId = createWorkSessionRequestId;

type Times = {startedAt: number; endedAt: number};
type Existing = {
  requestId: string;
  workerId: string;
  sessionId: string;
  revision?: number;
};

export const ownerAddEntry = (
  input: Times & {
    requestId: string;
    workerId: string;
    reportingTimeZone: string;
    note?: string;
  },
): Promise<WorkSessionResult> =>
  operateWorkSession({
    action: 'addManual',
    requestId: input.requestId,
    workerId: input.workerId,
    reportingTimeZone: input.reportingTimeZone,
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    note: input.note?.trim() || '',
  });

const existing = (
  action: 'edit' | 'confirm' | 'discard',
  input: Existing & {note: string},
) => ({
  action,
  requestId: input.requestId,
  workerId: input.workerId,
  sessionId: input.sessionId,
  note: input.note.trim(),
  ...(input.revision !== undefined ? {expectedRevision: input.revision} : {}),
});

/** Correct a finished entry's times. */
export const ownerCorrectEntry = (input: Existing & Times & {note: string}) =>
  operateWorkSession({
    ...existing('edit', input),
    startedAt: input.startedAt,
    endedAt: input.endedAt,
  });

/** Set the real finish of a forgotten clock-out (Needs review). */
export const ownerFixEntry = (input: Existing & Times & {note: string}) =>
  operateWorkSession({
    ...existing('confirm', input),
    startedAt: input.startedAt,
    endedAt: input.endedAt,
  });

/** Delete an entry: it stays in history and counts 0. */
export const ownerDeleteEntry = (input: Existing & {note: string}) =>
  operateWorkSession(existing('discard', input));
