import {
  employeeRedirect,
  resolveEmployeeRoute,
} from '../src/utils/employeeRoute';

const joined = {role: 'Employee', companyId: 'owner'};
const waiting = {role: 'Employee', companyId: null};

it('sends an employee to Join until they have a company', () => {
  expect(resolveEmployeeRoute(waiting)).toBe('JoinCompany');
  expect(resolveEmployeeRoute({role: 'Employee'})).toBe('JoinCompany');
  expect(resolveEmployeeRoute(joined)).toBe('EmployeeHome');
  expect(resolveEmployeeRoute(null)).toBe('JoinCompany');
});

it('moves a removed employee from Home back to Join with a notice', () => {
  expect(employeeRedirect(waiting, 'EmployeeHome')).toEqual({
    name: 'JoinCompany',
    params: {removed: true},
  });
});

it('moves an employee who joined (e.g. on another device) off the Join screen', () => {
  expect(employeeRedirect(joined, 'JoinCompany')).toEqual({
    name: 'EmployeeHome',
  });
});

it('keeps employees off cleaner and customer screens', () => {
  expect(employeeRedirect(joined, 'CleanerNavigator')).toEqual({
    name: 'EmployeeHome',
  });
  expect(employeeRedirect(waiting, 'Premium')).toEqual({name: 'JoinCompany'});
  expect(employeeRedirect(joined, 'Chat')).toEqual({name: 'EmployeeHome'});
});

it('leaves employees alone on their own and auth screens, and ignores other roles', () => {
  expect(employeeRedirect(joined, 'EmployeeHome')).toBeNull();
  expect(employeeRedirect(waiting, 'JoinCompany')).toBeNull();
  expect(employeeRedirect(joined, 'SignIn')).toBeNull();
  expect(
    employeeRedirect({role: 'Cleaner', companyId: 'x'}, 'CleanerNavigator'),
  ).toBeNull();
  expect(employeeRedirect({role: 'Customer'}, 'Home')).toBeNull();
  expect(employeeRedirect(null, 'Home')).toBeNull();
  expect(employeeRedirect(joined, undefined)).toBeNull();
});

it('keeps employees on their tabs (the guard sees the focused tab name)', () => {
  for (const tab of ['EmployeeClock', 'EmployeeHours', 'EmployeeProfile']) {
    expect(employeeRedirect(joined, tab)).toBeNull();
    expect(employeeRedirect(waiting, tab)).toEqual({
      name: 'JoinCompany',
      params: {removed: true},
    });
  }
  // The Customer app's "Profile" tab is not an employee screen.
  expect(employeeRedirect(joined, 'Profile')).toEqual({name: 'EmployeeHome'});
});

it('lets an employee open one of their entries from My Hours', () => {
  expect(employeeRedirect(joined, 'WorkSessionDetails')).toBeNull();
});

describe('leaving and deleting', () => {
  const {markSelfLeave, suspendEmployeeGuard, resumeEmployeeGuard} =
    jest.requireActual('../src/utils/employeeRoute');
  const T = 1_800_000_000_000;

  it('says "left" instead of "removed" right after the employee leaves', () => {
    markSelfLeave(T);
    expect(
      employeeRedirect(waiting, 'EmployeeProfile', null, T + 1000),
    ).toEqual({
      name: 'JoinCompany',
      params: {left: true},
    });
    // Long after, a company change is the owner removing them again.
    expect(
      employeeRedirect(waiting, 'EmployeeProfile', null, T + 10 * 60000),
    ).toEqual({
      name: 'JoinCompany',
      params: {removed: true},
    });
  });

  it('does not bounce back while the server is still clearing the company', () => {
    markSelfLeave(T);
    expect(
      employeeRedirect(joined, 'JoinCompany', {left: true}, T + 1000),
    ).toBeNull();
    expect(employeeRedirect(joined, 'JoinCompany', null, T + 1000)).toEqual({
      name: 'EmployeeHome',
    });
  });

  it('stays out of the way while an account is being deleted', () => {
    suspendEmployeeGuard(60000, T);
    expect(
      employeeRedirect(waiting, 'EmployeeProfile', null, T + 1000),
    ).toBeNull();
    resumeEmployeeGuard();
    expect(
      employeeRedirect(waiting, 'EmployeeProfile', null, T + 1000),
    ).not.toBeNull();
  });
});

it('keeps employees on the Company tab', () => {
  expect(employeeRedirect(joined, 'EmployeeCompany')).toBeNull();
});
