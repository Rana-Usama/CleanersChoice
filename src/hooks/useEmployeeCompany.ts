import {useEffect, useState} from 'react';
import {
  CompanyContact,
  getCompanyContact,
  getMyJoinedAt,
  subscribeRoster,
} from '../services/teamService';
import type {RosterEntry} from '../types/team';

/** A roster entry counts as on shift for at most 12h (the automatic stop). */
export const isOnShift = (
  entry: Pick<RosterEntry, 'onShiftSince'>,
  now: number,
) =>
  typeof entry.onShiftSince === 'number' &&
  now - entry.onShiftSince < 12 * 3600000;

/**
 * Everything the employee's Company tab shows: the owner's business details,
 * coworkers (live, with who is on shift) and when this employee joined.
 */
export const useEmployeeCompany = (
  companyId: string | null | undefined,
  uid: string | null,
) => {
  const [contact, setContact] = useState<CompanyContact | null>(null);
  const [roster, setRoster] = useState<RosterEntry[] | null>(null);
  const [joinedAt, setJoinedAt] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setContact(null);
    setRoster(null);
    setJoinedAt(null);
    setError('');
    if (!companyId) {
      return;
    }
    let alive = true;
    getCompanyContact(companyId)
      .then(value => alive && setContact(value))
      .catch(failure =>
        console.log('[useEmployeeCompany] contact failed', failure),
      );
    if (uid) {
      getMyJoinedAt(companyId, uid)
        .then(value => alive && setJoinedAt(value))
        .catch(() => undefined);
    }
    const stop = subscribeRoster(
      companyId,
      entries => alive && setRoster(entries),
      failure => {
        console.log('[useEmployeeCompany] roster failed', failure);
        if (alive) {
          setError('Could not load your team. Check your connection.');
        }
      },
    );
    return () => {
      alive = false;
      stop();
    };
  }, [companyId, uid]);

  return {
    contact,
    roster,
    joinedAt,
    error,
    loading: !!companyId && roster === null && !error,
  };
};
