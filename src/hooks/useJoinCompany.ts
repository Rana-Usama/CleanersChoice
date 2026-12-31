import {useCallback, useRef, useState} from 'react';
import {
  acceptInvite,
  createTeamRequestId,
  isRetryableTeamError,
  previewInvite,
  TeamServiceError,
} from '../services/teamService';
import {INVITE_CODE_LENGTH, normalizeInviteCode} from '../types/team';
import type {InvitePreview} from '../types/team';

export type JoinStep = 'enter' | 'confirm';

const messageOf = (error: unknown) =>
  error instanceof TeamServiceError
    ? error.message
    : 'Something went wrong. Try again.';

/** Letters/digits only, uppercased, at most 8 — what the code field keeps. */
export const cleanCodeInput = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, INVITE_CODE_LENGTH);

/**
 * Enter code → preview the company → join. The join request id is kept per
 * code, so a retry after a network failure can never join twice.
 */
export const useJoinCompany = (onJoined: (companyId: string) => void) => {
  const [code, setCodeState] = useState('');
  const [step, setStep] = useState<JoinStep>('enter');
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const joinRequest = useRef<{code: string; id: string} | null>(null);

  const setCode = useCallback((text: string) => {
    setCodeState(cleanCodeInput(text));
    setError('');
  }, []);

  const check = useCallback(async () => {
    const normalized = normalizeInviteCode(code);
    if (!normalized) {
      setError('Enter the 8-character code from your manager.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      setPreview(await previewInvite(normalized));
      setStep('confirm');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }, [code]);

  const join = useCallback(async () => {
    const normalized = normalizeInviteCode(code);
    if (!normalized || busy) {
      return;
    }
    if (joinRequest.current?.code !== normalized) {
      joinRequest.current = {code: normalized, id: createTeamRequestId()};
    }
    setBusy(true);
    setError('');
    try {
      const companyId = await acceptInvite({
        code: normalized,
        requestId: joinRequest.current.id,
      });
      onJoined(companyId);
    } catch (failure) {
      setError(messageOf(failure));
      if (!isRetryableTeamError(failure)) {
        // The code itself is no good (used, expired, cancelled): start over.
        joinRequest.current = null;
        setStep('enter');
        setPreview(null);
      }
    } finally {
      setBusy(false);
    }
  }, [busy, code, onJoined]);

  const changeCode = useCallback(() => {
    setStep('enter');
    setPreview(null);
    setError('');
  }, []);

  return {
    code,
    step,
    preview,
    error,
    busy,
    canCheck: code.length === INVITE_CODE_LENGTH && !busy,
    setCode,
    check,
    join,
    changeCode,
  };
};
