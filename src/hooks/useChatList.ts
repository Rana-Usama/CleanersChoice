import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import firestore, {
  FirebaseFirestoreTypes,
} from '@react-native-firebase/firestore';

/**
 * Realtime conversation list for the Messages screen.
 *
 * Why this exists: the old screen awaited one `Users/{id}.get()` per chat on
 * EVERY snapshot before rendering anything. An account with a few hundred chats
 * (admin) paid hundreds of reads per snapshot, nothing rendered until the
 * slowest one resolved, and pull-to-refresh stacked another full round on top.
 *
 * Now:
 *  - rows render straight from the `Chats` snapshot (synchronously, no race);
 *  - counterpart profiles are fetched once, batched 30 per `documentId() in`
 *    query, and cached for the lifetime of the screen — later snapshots only
 *    fetch ids we have never seen;
 *  - `loading` reflects the first real snapshot, not a timer.
 */

/** Firestore caps `documentId() in` at 30 values per query. */
const PROFILE_CHUNK_SIZE = 30;

export interface ChatProfile {
  name: string;
  image: string | null;
  uid: string;
  fcmToken: string | null;
}

export interface ChatListItem {
  id: string;
  otherUserId: string;
  lastMessage: any;
  lastMessageTimestamp: FirebaseFirestoreTypes.Timestamp | null;
}

const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
};

export const useChatList = (userId: string | null) => {
  const [chats, setChats] = useState<ChatListItem[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ChatProfile | null>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Ids already fetched or in flight — keeps snapshots from re-requesting.
  const requestedIds = useRef<Set<string>>(new Set());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const hydrateProfiles = useCallback(async (ids: string[]) => {
    const missing = Array.from(new Set(ids)).filter(
      id => id && !requestedIds.current.has(id),
    );
    if (missing.length === 0) return;
    missing.forEach(id => requestedIds.current.add(id));

    const results = await Promise.all(
      chunk(missing, PROFILE_CHUNK_SIZE).map(async ids_ => {
        try {
          const snap = await firestore()
            .collection('Users')
            .where(firestore.FieldPath.documentId(), 'in', ids_)
            .get();
          const found: Record<string, ChatProfile | null> = {};
          ids_.forEach(id => (found[id] = null)); // deleted users → "Unknown"
          snap.docs.forEach(doc => {
            const data = doc.data();
            found[doc.id] = {
              name: data?.name || 'Unknown',
              image: data?.profile || null,
              uid: data?.uid || doc.id,
              fcmToken: data?.fcmToken ?? null,
            };
          });
          return found;
        } catch {
          // Allow a later snapshot / refresh to retry these ids.
          ids_.forEach(id => requestedIds.current.delete(id));
          return {};
        }
      }),
    );

    if (!mounted.current) return;
    setProfiles(prev => Object.assign({}, prev, ...results));
  }, []);

  useEffect(() => {
    if (!userId) return;

    setError(null);
    const unsubscribe = firestore()
      .collection('Chats')
      .where('participants', 'array-contains', userId)
      .orderBy('lastMessageTimestamp', 'desc')
      .onSnapshot(
        snapshot => {
          if (!snapshot) return; // RNFirebase can emit null on errors
          const next: ChatListItem[] = snapshot.docs.map(doc => {
            const data = doc.data() || {};
            const participants: string[] = Array.isArray(data.participants)
              ? data.participants
              : [];
            return {
              id: doc.id,
              otherUserId: participants.find(p => p !== userId) || '',
              lastMessage: data.lastMessage || null,
              lastMessageTimestamp: data.lastMessageTimestamp || null,
            };
          });

          setChats(next);
          setLoading(false);
          setRefreshing(false);
          hydrateProfiles(next.map(c => c.otherUserId));
        },
        (e: any) => {
          setError(e?.message || 'Failed to load conversations');
          setLoading(false);
          setRefreshing(false);
        },
      );

    return () => unsubscribe();
  }, [userId, reloadKey, hydrateProfiles]);

  /** Re-subscribe and re-fetch every profile (picks up renamed users/avatars). */
  const refresh = useCallback(() => {
    setRefreshing(true);
    requestedIds.current.clear();
    setProfiles({});
    setReloadKey(k => k + 1);
  }, []);

  const unreadCount = useMemo(
    () =>
      chats.filter(
        c =>
          c.lastMessage?.unread === true &&
          c.lastMessage?.receiver === userId &&
          c.lastMessage?.senderId !== userId,
      ).length,
    [chats, userId],
  );

  return {chats, profiles, loading, refreshing, error, refresh, unreadCount};
};
