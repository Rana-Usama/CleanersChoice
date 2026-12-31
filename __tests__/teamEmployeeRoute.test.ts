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
