import {serviceTypeById, ServiceType} from '../constants/serviceTypes';
import {cachedDateFormatter} from './intlCache';

/**
 * Normalizers for the owner's listing (CleanerServices) as shown to employees.
 * Every listing field except name/phone/location is optional and was written
 * by several app versions, so each one is read defensively.
 */

export interface CompanyPackage {
  name: string;
  price: string | null;
  details: string;
}

export interface BusinessDay {
  day: string; // Mon … Sun
  label: string; // Monday … Sunday
  hours: string | null; // "9:00 AM – 5:00 PM", null = closed
}

const DAYS: [string, string][] = [
  ['Mon', 'Monday'],
  ['Tue', 'Tuesday'],
  ['Wed', 'Wednesday'],
  ['Thu', 'Thursday'],
  ['Fri', 'Friday'],
  ['Sat', 'Saturday'],
  ['Sun', 'Sunday'],
];

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

/** Firestore Timestamp (live or serialized), Date, ms or ISO string → ms. */
export const toMillis = (value: any): number | null => {
  if (value == null || value === '') {
    return null;
  }
  if (typeof value?.toMillis === 'function') {
    return value.toMillis();
  }
  if (typeof value?.toDate === 'function') {
    return value.toDate().getTime();
  }
  const seconds = value?._seconds ?? value?.seconds;
  if (typeof seconds === 'number') {
    return seconds * 1000;
  }
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
};

const clock = (value: any) => {
  const ms = toMillis(value);
  return ms == null
    ? null
    : cachedDateFormatter('en-US', {hour: 'numeric', minute: '2-digit'}).format(
        new Date(ms),
      );
};

/** The full week, Monday first; unchecked or missing days are closed. */
export const normalizeBusinessHours = (raw: unknown): BusinessDay[] => {
  const entries = Array.isArray(raw) ? raw : [];
  return DAYS.map(([day, label]) => {
    const entry = entries.find(
      (item: any) =>
        item?.checked === true && (item.day === day || item.day === label),
    );
    if (!entry) {
      return {day, label, hours: null};
    }
    const from = clock(entry.fromTime);
    const to = clock(entry.toTime);
    return {day, label, hours: from && to ? `${from} – ${to}` : 'Open'};
  });
};

export const normalizePackages = (raw: unknown): CompanyPackage[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((item: any) => item && typeof item === 'object')
    .map((item: any, index: number) => {
      const price = item.price;
      const amount =
        price === null || price === undefined || price === ''
          ? null
          : String(price).replace(/^\$/, '');
      return {
        name: text(item.name) || `Package ${index + 1}`,
        price: amount ? `$${amount}` : null,
        details: text(item.details),
      };
    });

export const normalizeServiceTypes = (raw: unknown): ServiceType[] =>
  (Array.isArray(raw) ? raw : [])
    .map(serviceTypeById)
    .filter((item): item is ServiceType => !!item);

export const normalizeImages = (raw: unknown): string[] =>
  (Array.isArray(raw) ? raw : []).filter(
    (url): url is string => typeof url === 'string' && /^https?:\/\//.test(url),
  );

/** Monday-first index (0–6) of a date. */
export const weekdayIndex = (time: number) => (new Date(time).getDay() + 6) % 7;
