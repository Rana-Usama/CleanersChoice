import {useEffect, useState} from 'react';
import firestore from '@react-native-firebase/firestore';
import {TEAM_COLLECTIONS} from '../types/team';

/** Live company name for an employee (rules: active members may read it). */
export const useCompanyName = (companyId: string | null | undefined) => {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    setName(null);
    if (!companyId) {
      return;
    }
    return firestore()
      .collection(TEAM_COLLECTIONS.companies)
      .doc(companyId)
      .onSnapshot(
        snap => setName(snap?.data()?.name ?? null),
        error => console.log('[useCompanyName] listener failed', error),
      );
  }, [companyId]);
  return name;
};
