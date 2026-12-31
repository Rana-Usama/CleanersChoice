import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  INVITE_TTL_MS,
  formatInviteCode,
  generateInviteCode,
  inviteState,
  isUserRole,
  normalizeInviteCode,
  normalizeOptionalEmail,
  normalizeOptionalPhone,
  normalizePersonName,
} from '../functions/src/team/model';
import {hasJoinedCompany} from '../src/types/team';

const NOW = Date.UTC(2026, 11, 31, 12);

it('generates 8-character codes from the unambiguous alphabet only', () => {
  let n = 0;
  const code = generateInviteCode(max => n++ % max);
  expect(code).toHaveLength(INVITE_CODE_LENGTH);
  expect([...code].every(c => INVITE_CODE_ALPHABET.includes(c))).toBe(true);
  expect(INVITE_CODE_ALPHABET).not.toMatch(/[0O1IL]/);
});

it('accepts typed codes in any case or format and rejects bad ones', () => {
  expect(normalizeInviteCode('k7pm-4xq2')).toBe('K7PM4XQ2');
  expect(normalizeInviteCode(' K7PM 4XQ2 ')).toBe('K7PM4XQ2');
  expect(normalizeInviteCode('K7PM4XQ')).toBeNull();
  expect(normalizeInviteCode('K7PM4XQ0')).toBeNull();
  expect(normalizeInviteCode(12345678)).toBeNull();
  expect(formatInviteCode('K7PM4XQ2')).toBe('K7PM-4XQ2');
});

it('reads an open invite past its expiry as expired', () => {
  const invite = {status: 'open' as const, expiresAt: NOW + INVITE_TTL_MS};
  expect(inviteState(invite, NOW)).toBe('open');
  expect(inviteState(invite, NOW + INVITE_TTL_MS)).toBe('expired');
  expect(
    inviteState({...invite, status: 'accepted'}, NOW + INVITE_TTL_MS),
  ).toBe('accepted');
});

it('cleans names, emails and phones', () => {
  expect(normalizePersonName('  Jessica   Lee ')).toBe('Jessica Lee');
  expect(normalizePersonName('   ')).toBeNull();
  expect(normalizePersonName('x'.repeat(61))).toBeNull();
  expect(normalizeOptionalEmail('')).toBeNull();
  expect(normalizeOptionalEmail(' Jess@Mail.com ')).toBe('jess@mail.com');
  expect(normalizeOptionalEmail('not-an-email')).toBeUndefined();
  expect(normalizeOptionalPhone(undefined)).toBeNull();
  expect(normalizeOptionalPhone('+1 (555) 123-4567')).toBe('+15551234567');
  expect(normalizeOptionalPhone('12')).toBeUndefined();
});

it('knows the three roles and when an employee has joined', () => {
  expect(['Customer', 'Cleaner', 'Employee'].every(isUserRole)).toBe(true);
  expect(isUserRole('Guest')).toBe(false);
  expect(hasJoinedCompany({role: 'Employee', companyId: 'owner'})).toBe(true);
  expect(hasJoinedCompany({role: 'Employee', companyId: null})).toBe(false);
  expect(hasJoinedCompany({role: 'Cleaner', companyId: 'owner'})).toBe(false);
});

describe('email lock and invite visibility', () => {
  const {inviteEmailAllows, joinedWithOtherInvite, maskEmail} =
    jest.requireActual('../functions/src/team/model');

  it('only lets the matching email use a locked invite', () => {
    expect(inviteEmailAllows({email: null}, null)).toBe(true);
    expect(inviteEmailAllows({email: 'jess@mail.com'}, ' Jess@Mail.com ')).toBe(
      true,
    );
    expect(inviteEmailAllows({email: 'jess@mail.com'}, 'sam@mail.com')).toBe(
      false,
    );
    expect(inviteEmailAllows({email: 'jess@mail.com'}, null)).toBe(false);
  });

  it('masks an email enough to recognise it', () => {
    expect(maskEmail('jessica@gmail.com')).toBe('j•••a@gmail.com');
    expect(maskEmail('jo@x.com')).toBe('j•••@x.com');
  });

  it('flags a join only when the first names differ', () => {
    expect(joinedWithOtherInvite('Sam Ray', 'Jessica Lee')).toBe(true);
    expect(joinedWithOtherInvite('jessica', 'Jessica Lee')).toBe(false);
    expect(joinedWithOtherInvite('Jessica Lee', 'Jess')).toBe(false);
    expect(joinedWithOtherInvite('Al', 'Alex')).toBe(true);
    expect(joinedWithOtherInvite('Sam', null)).toBe(false);
  });
});
