import {Share} from 'react-native';
import {formatInviteCode, inviteState} from '../types/team';
import type {CompanyInvite} from '../types/team';
import {cachedDateFormatter} from './intlCache';
import {STORE_LINKS} from '../constants/storeLinks';

const shortDate = (time: number) =>
  cachedDateFormatter('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(time));

/** "Expires Tue, Jan 6", or "Expired" once the 7 days have passed. */
export const inviteExpiryLabel = (
  invite: Pick<CompanyInvite, 'status' | 'expiresAt'>,
  now: number,
) =>
  inviteState(invite, now) === 'expired'
    ? 'Expired'
    : `Expires ${shortDate(invite.expiresAt)}`;

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The text the owner sends by SMS/WhatsApp/email: store links, then the code. */
export const inviteShareMessage = (input: {
  name: string;
  companyName: string;
  code: string;
  expiresAt: number;
  /** Email-locked invite: they must sign up with exactly this email. */
  email?: string | null;
}) =>
  [
    `Hi ${firstName(input.name)}, join ${
      input.companyName
    } on CleanersChoice so you can clock in and out.`,
    '',
    '1. Download the CleanersChoice app',
    `   iPhone: ${STORE_LINKS.ios}`,
    `   Android: ${STORE_LINKS.android}`,
    input.email
      ? `2. Sign up with ${input.email} and choose "Employee / Join My Team"`
      : '2. Sign up and choose "Employee / Join My Team"',
    `3. Enter code ${formatInviteCode(input.code)}`,
    '',
    `The code works once and expires ${shortDate(input.expiresAt)}.`,
  ].join('\n');

/** Opens the phone's share sheet. Resolves false if the owner dismissed it. */
export const shareInvite = async (
  invite: Pick<CompanyInvite, 'name' | 'code' | 'expiresAt' | 'email'>,
  companyName: string,
): Promise<boolean> => {
  try {
    const result = await Share.share({
      title: `Join ${companyName}`,
      message: inviteShareMessage({...invite, companyName}),
    });
    return result.action !== Share.dismissedAction;
  } catch (error) {
    console.log('[teamInvite] share failed', error);
    return false;
  }
};
