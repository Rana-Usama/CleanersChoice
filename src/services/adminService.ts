import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';
import {
  AdminCleanerService,
  AdminJob,
  AdminStats,
  SubscriptionStatus,
} from '../types/admin';
import {getBadgeKeyForUser, resolveSubscriptionStatus} from '../utils/subscriptionStatus';
import {describeListingStatus} from '../utils/cleanerProfile';
import {countOpenReports} from './reportService';

/**
 * Data layer for the Admin Controls screens.
 *
 * Query notes:
 *  - Sorting is done in JS rather than with `.orderBy()`. Two reasons: a
 *    `where(status) + orderBy(createdAt)` pair on `Jobs` would need a new
 *    composite index (deployment friction), and `orderBy('createdAt')` on
 *    `CleanerServices` silently DROPS documents that lack the field — which is
 *    exactly the sort of gap an admin view exists to surface. The existing
 *    CleanerJobs screen already sorts client-side, so this matches the codebase.
 *  - Raw `firestore().get()` is used, matching every other screen in the app.
 *    No new data-fetching dependency is introduced.
 */

/** Firestore caps `in` queries at 30 values. */
const IN_QUERY_LIMIT = 30;

/* ------------------------------------------------------------------ *
 * Short-lived shared cache
 *
 * The hub and the list screens all refetched on EVERY focus, and the hub
 * downloads the full CleanerServices list (+ Users join) just for two tiles —
 * so hub -> Cleaner Services -> profile -> back meant the same platform-wide
 * download two or three times in a few seconds. Now: one in-flight request is
 * shared, results are reused for ADMIN_CACHE_TTL_MS, and pull-to-refresh
 * passes `force` to bypass it.
 * ------------------------------------------------------------------ */

const ADMIN_CACHE_TTL_MS = 60 * 1000;

interface CacheEntry<T> {
  data?: T;
  fetchedAt: number;
  inflight?: Promise<T>;
}

const createCache = <T>(loader: () => Promise<T>) => {
  const entry: CacheEntry<T> = {fetchedAt: 0};

  const load = (options: {force?: boolean} = {}): Promise<T> => {
    const fresh =
      entry.data !== undefined && Date.now() - entry.fetchedAt < ADMIN_CACHE_TTL_MS;
    if (!options.force && fresh) return Promise.resolve(entry.data as T);
    // Share an in-flight request — unless forcing, in which case a request that
    // started before the user's pull may already be stale.
    if (entry.inflight && !options.force) return entry.inflight;

    const request = loader()
      .then(data => {
        // Only the latest request may write, so a slow older one can't
        // overwrite newer data.
        if (entry.inflight === request) {
          entry.data = data;
          entry.fetchedAt = Date.now();
        }
        return data;
      })
      .finally(() => {
        if (entry.inflight === request) entry.inflight = undefined;
      });
    entry.inflight = request;
    return request;
  };

  return {
    load,
    /** Last good value, for an instant first render. */
    peek: (): T | undefined => entry.data,
    /** Apply a local change (e.g. after a delete) without refetching. */
    update: (fn: (current: T) => T) => {
      if (entry.data !== undefined) entry.data = fn(entry.data);
    },
    invalidate: () => {
      entry.fetchedAt = 0;
    },
    clear: () => {
      entry.data = undefined;
      entry.fetchedAt = 0;
      entry.inflight = undefined;
    },
  };
};

/** Read and mutate against fresh data, including status changes since listing. */
export const manageActiveAdminJob = async (
  id: string,
  action: 'read' | 'update' | 'delete',
  changes: Record<string, any> = {},
): Promise<AdminJob> => {
  const user = auth().currentUser;
  if (!user) throw new Error('Please sign in again.');
  const db = firestore();
  const result = await db.runTransaction(async transaction => {
    const admin = await transaction.get(db.collection('Users').doc(user.uid));
    const ref = db.collection('Jobs').doc(id);
    const snapshot = await transaction.get(ref);
    const job = snapshot.data();
    if (admin.data()?.admin !== true || auth().currentUser?.uid !== user.uid) {
      throw new Error('Admin access is required.');
    }
    if (!snapshot.exists || job?.status !== 'active') {
      throw new Error('You can only manage active jobs. Refresh the list.');
    }
    if (action === 'delete') transaction.delete(ref);
    if (action === 'update') {
      // Form fields only: preserve ownership, lifecycle and application data.
      const fields = ['title', 'description', 'type', 'location', 'priceRange',
        'budgetType', 'remarks', 'createdAt', 'hourlyRate', 'hours',
        'pricePerSqFt', 'sqFt', 'expectedHours', 'scheduledStartAt',
        'scheduleTimeZone'];
      const update: Record<string, any> = {};
      fields.forEach(field => {
        if (changes[field] !== undefined) update[field] = changes[field];
      });
      transaction.update(ref, update);
    }
    return {id: snapshot.id, ...job} as AdminJob;
  });
  if (action === 'delete') {
    activeJobsCache.update(jobs => jobs.filter(item => item.id !== id));
  } else if (action === 'update') {
    activeJobsCache.invalidate();
  }
  return result;
};

const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/** Firestore Timestamp | Date | number -> ms, for client-side sorting. */
const toMillis = (value: any): number => {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  if (typeof value?._seconds === 'number') return value._seconds * 1000;
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  return 0;
};

const byNewestFirst = (a: any, b: any) =>
  toMillis(b?.createdAt) - toMillis(a?.createdAt);

/* ------------------------------------------------------------------ *
 * Active jobs
 * ------------------------------------------------------------------ */

/**
 * Every ACTIVE customer-posted job, platform-wide.
 *
 * Same collection and same `status == 'active'` filter the cleaner Job List
 * already uses (CleanerJobs.tsx), minus the 50 mile distance filter — the whole
 * point of the admin view. Completed / cancelled / expired / unconfirmed jobs
 * are excluded at the query level.
 */
const loadActiveJobs = async (): Promise<AdminJob[]> => {
  const snapshot = await firestore()
    .collection('Jobs')
    .where('status', '==', 'active')
    .get();

  const jobs: AdminJob[] = snapshot.docs.map(doc => ({
    id: doc.id,
    ...(doc.data() as object),
  })) as AdminJob[];

  return jobs.sort(byNewestFirst);
};

const activeJobsCache = createCache(loadActiveJobs);

export const fetchActiveJobs = (options?: {force?: boolean}) =>
  activeJobsCache.load(options);
export const peekActiveJobs = () => activeJobsCache.peek();

/* ------------------------------------------------------------------ *
 * Cleaner services (+ subscription join)
 * ------------------------------------------------------------------ */

/**
 * Every cleaner service profile, joined with the owning cleaner's subscription
 * state.
 *
 * `CleanerServices` is keyed by the cleaner's uid (one document per cleaner), so
 * the join is a document-id lookup against `Users`. Batched 30 at a time via
 * `documentId() in [...]` rather than one read per row.
 */
const loadCleanerServices = async (): Promise<AdminCleanerService[]> => {
  const snapshot = await firestore().collection('CleanerServices').get();

  if (snapshot.empty) return [];

  const services = snapshot.docs.map(doc => ({
    id: doc.id,
    ...(doc.data() as object),
  })) as AdminCleanerService[];

  // --- batched Users join ---
  const usersById = new Map<string, any>();
  const idChunks = chunk(
    services.map(service => service.id),
    IN_QUERY_LIMIT,
  );

  await Promise.all(
    idChunks.map(async ids => {
      try {
        const usersSnap = await firestore()
          .collection('Users')
          .where(firestore.FieldPath.documentId(), 'in', ids)
          .get();
        usersSnap.docs.forEach(doc => usersById.set(doc.id, doc.data()));
      } catch (error) {
        // A failed chunk must not blank the whole screen — those rows simply
        // render an "Unknown" subscription badge.
        console.log('[adminService] Users join chunk failed:', error);
      }
    }),
  );

  const now = Date.now();

  return services
    .map(service => {
      const user = usersById.get(service.id);
      return {
        ...service,
        subscriptionStatus: resolveSubscriptionStatus(user, now) as
          | SubscriptionStatus
          | null,
        subscriptionEndDate: user?.subscriptionEndDate ?? null,
        cancelSubscription: !!user?.cancelSubscription,
        subscriptionProvider: user?.subscriptionProvider ?? null,
        gracePeriodEndsAt: user?.gracePeriodEndsAt ?? null,
        cleanerEmail: user?.email ?? null,
        // Cleaner name lives on the service doc, but fall back to the Users doc
        // if a service was written before the name was copied across.
        name: service.name || user?.name || '',
        image: service.image ?? user?.profile ?? null,
        badge: getBadgeKeyForUser(user, now),
        // Evaluated on the service doc itself (its mirrored name/phone/location
        // and `visibleUntil`), exactly as the customer Home screen does, so
        // "Live" here means "a customer can see this cleaner right now".
        // A missing Users doc (deleted account) reads as inactive.
        listing: describeListingStatus(service, user ?? null, now),
      };
    })
    .sort(byNewestFirst);
};

const cleanerServicesCache = createCache(loadCleanerServices);

export const fetchCleanerServices = (options?: {force?: boolean}) =>
  cleanerServicesCache.load(options);
export const peekCleanerServices = () => cleanerServicesCache.peek();

/** Drop all admin data — call on sign-out so another account never sees it. */
export const clearAdminCache = () => {
  activeJobsCache.clear();
  cleanerServicesCache.clear();
};

/* ------------------------------------------------------------------ *
 * Stats
 * ------------------------------------------------------------------ */

/**
 * Counts for the hub tiles. Uses Firestore's `count()` aggregation for the two
 * simple totals (no documents downloaded), and derives the subscription splits
 * from the already-joined services list so we don't read `Users` twice.
 */
export const fetchAdminStats = async (
  services?: AdminCleanerService[],
): Promise<AdminStats> => {
  const [activeJobs, cleanerServices, openReports] = await Promise.all([
    firestore()
      .collection('Jobs')
      .where('status', '==', 'active')
      .count()
      .get()
      .then(snap => snap.data().count)
      .catch(() => 0),
    firestore()
      .collection('CleanerServices')
      .count()
      .get()
      .then(snap => snap.data().count)
      .catch(() => 0),
    countOpenReports(),
  ]);

  const list = services ?? [];

  return {
    activeJobs,
    cleanerServices: cleanerServices || list.length,
    // A cleaner with a pending cancellation still has a live, paid subscription
    // today, so they belong in this count — the Cancelled chip on the services
    // screen is where the client sees them as churn.
    activeSubscriptions: list.filter(
      s => s.badge === 'active' || s.badge === 'cancelling',
    ).length,
    overdueSubscriptions: list.filter(s => s.badge === 'overdue').length,
    openReports,
  };
};
