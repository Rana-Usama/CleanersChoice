import {
  canManageOwnRecords,
  canStartWork,
  canUseWorkRecords,
  isEmployeeWorker,
} from '../src/utils/workSessionFlow';

jest.mock('@react-native-firebase/auth', () => () => ({}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));

const employee = {role: 'Employee', companyId: 'owner'};

it('treats a joined, active employee as a worker without cleaner onboarding', () => {
  expect(isEmployeeWorker(employee)).toBe(true);
  expect(canUseWorkRecords(employee)).toBe(true);
  expect(isEmployeeWorker({role: 'Employee', companyId: null})).toBe(false);
  expect(isEmployeeWorker({...employee, accountStatus: 'suspended'})).toBe(
    false,
  );
  expect(isEmployeeWorker({role: 'Customer', companyId: 'owner'})).toBe(false);
});

it("lets an employee start only when the company (owner's subscription) is active", () => {
  expect(canStartWork(employee, Date.now(), true)).toBe(true);
  expect(canStartWork(employee, Date.now(), false)).toBe(false);
  expect(canStartWork(employee)).toBe(false);
});

it('keeps manual records, deletes and earnings for cleaners', () => {
  expect(canManageOwnRecords(employee)).toBe(false);
  expect(canManageOwnRecords({role: 'Customer'})).toBe(false);
});
