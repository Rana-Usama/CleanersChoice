import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  cancelInvite,
  createTeamRequestId,
  isRetryableTeamError,
  removeEmployee,
  resendInvite,
  subscribeCompany,
  subscribeMembers,
  subscribeOpenInvites,
  TeamServiceError,
} from '../services/teamService';
import type {Company, CompanyInvite, CompanyMember} from '../types/team';
import {showToast} from '../utils/ToastMessage';

const failMessage = (error: unknown) =>
  error instanceof TeamServiceError
    ? error.message
    : 'Could not update your team. Try again.';

/**
 * The owner's team, live. `ownerId` is the signed-in cleaner's uid (the
 * company id). Pass null/undefined to stay idle (signed out, or not focused).
 */
export const useTeam = (ownerId?: string | null) => {
  const [company, setCompany] = useState<Company | null>(null);
  const [members, setMembers] = useState<CompanyMember[] | null>(null);
  const [invites, setInvites] = useState<CompanyInvite[] | null>(null);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  // One request id per action (e.g. "remove:uid"), reused for retries.
  const requestIds = useRef(new Map<string, string>());

  useEffect(() => {
    setCompany(null);
    setMembers(null);
    setInvites(null);
    setError('');
    if (!ownerId) {
      return;
    }
    const onError = (failure: Error) => {
      console.log('[useTeam] listener failed', failure);
      setError('Could not load your team. Check your connection.');
    };
    const stops = [
      subscribeCompany(ownerId, setCompany, onError),
      subscribeMembers(ownerId, setMembers, onError),
      subscribeOpenInvites(ownerId, setInvites, onError),
    ];
    return () => stops.forEach(stop => stop());
  }, [ownerId]);

  const employees = useMemo(
    () =>
      (members ?? [])
        .filter(m => m.role === 'employee' && m.status === 'active')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [members],
  );
  // Every employee row, removed ones too: Team Hours still names someone who
  // worked that week and was removed later.
  const allEmployees = useMemo(
    () => (members ?? []).filter(m => m.role === 'employee'),
    [members],
  );

  const run = useCallback(
    async (
      key: string,
      action: (requestId: string) => Promise<unknown>,
      success: string,
    ) => {
      if (busyKey) {
        return false;
      }
      let requestId = requestIds.current.get(key);
      if (!requestId) {
        requestId = createTeamRequestId();
        requestIds.current.set(key, requestId);
      }
      setBusyKey(key);
      try {
        await action(requestId);
        requestIds.current.delete(key);
        showToast({type: 'success', title: 'Team', message: success});
        return true;
      } catch (failure) {
        if (!isRetryableTeamError(failure)) {
          requestIds.current.delete(key);
        }
        showToast({
          type: 'error',
          title: 'Team',
          message: failMessage(failure),
        });
        return false;
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey],
  );

  const resend = useCallback(
    (invite: CompanyInvite) =>
      run(
        `resend:${invite.code}`,
        requestId => resendInvite({requestId, code: invite.code}),
        `New code created for ${invite.name}. Share it again.`,
      ),
    [run],
  );
  const cancel = useCallback(
    (invite: CompanyInvite) =>
      run(
        `cancel:${invite.code}`,
        requestId => cancelInvite({requestId, code: invite.code}),
        `Invite for ${invite.name} cancelled.`,
      ),
    [run],
  );
  const remove = useCallback(
    (member: CompanyMember) =>
      run(
        `remove:${member.uid}`,
        requestId => removeEmployee({requestId, memberId: member.uid}),
        `${member.name} was removed from your team.`,
      ),
    [run],
  );

  return {
    company,
    employees,
    allEmployees,
    invites: invites ?? [],
    loading: !!ownerId && (members === null || invites === null) && !error,
    error,
    busyKey,
    resend,
    cancel,
    remove,
  };
};
