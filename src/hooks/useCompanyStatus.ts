import {useEffect, useState} from 'react';
import firestore from '@react-native-firebase/firestore';
import {
  hasActiveSubscriptionAccess,
  isAccountActive,
} from '../utils/cleanerVisibility';

/**
 * Is an employee's company able to clock in right now? Watches the OWNER's
 * Users doc (Users reads are open) — the company id is the owner's uid.
 *
 * Returns null while unknown (no company, or not loaded yet) so callers can
 * avoid flashing an "inactive" notice. The server makes the real decision on
 * every clock-in; this only avoids offering a button that will be refused.
 */
export const useCompanyStatus = (
  companyId: string | null | undefined,
  now: number,
): {companyActive: boolean | null} => {
  const [owner, setOwner] = useState<Record<string, any> | null | undefined>(
    undefined,
  );

  useEffect(() => {
    setOwner(undefined);
    if (!companyId) {
      return;
    }
    return firestore()
      .collection('Users')
      .doc(companyId)
      .onSnapshot(
        snap => setOwner(snap?.exists ? snap.data() ?? null : null),
        error => {
          console.log('[useCompanyStatus] owner listener failed', error);
          setOwner(undefined);
        },
      );
  }, [companyId]);

  if (!companyId || owner === undefined) {
    return {companyActive: null};
  }
  return {
    companyActive:
      !!owner &&
      owner.role === 'Cleaner' &&
      isAccountActive(owner) &&
      owner.subscriptionStatus !== 'refunded' &&
      hasActiveSubscriptionAccess(owner, now),
  };
};
