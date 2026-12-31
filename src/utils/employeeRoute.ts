import {hasJoinedCompany} from '../types/team';

export type EmployeeRoute = 'JoinCompany' | 'EmployeeHome';

/**
 * Where an Employee belongs right now — the employee twin of
 * resolveCleanerRoute. No paywall, instructions or business info: the owner's
 * subscription covers the team.
 *
 *   No companyId → JoinCompany (enter an invite code)
 *   companyId    → EmployeeHome
 */
export const resolveEmployeeRoute = (
  user?: Record<string, any> | null,
): EmployeeRoute => (hasJoinedCompany(user) ? 'EmployeeHome' : 'JoinCompany');

/** Screens an employee may be on. Add Phase 3 screens (Clock, My Hours…) here. */
/** EmployeeHome and its tabs (routers/EmployeeNavigator.tsx). */
const EMPLOYEE_APP_ROUTES = [
  'EmployeeHome',
  'EmployeeClock',
  'EmployeeHours',
  'EmployeeProfile',
];

export const EMPLOYEE_ROUTES: readonly string[] = [
  'JoinCompany',
  // An entry opened from My Hours (employee mode: fix times, add details).
  'WorkSessionDetails',
  // The guard sees the focused tab's name, not 'EmployeeHome'.
  ...EMPLOYEE_APP_ROUTES,
  // Signed-out / auth screens stay reachable during sign-in and sign-out.
  'SplashOne',
  'OnBoarding',
  'UserSelection',
  'SignIn',
  'SignUp',
  'ResetPassword',
];

export type EmployeeRedirect = {
  name: EmployeeRoute;
  params?: {removed?: boolean};
} | null;

/**
 * Called on every navigation change and whenever the live Users doc changes.
 * Keeps an employee on employee screens and follows `companyId`:
 *   • removed by the owner while on EmployeeHome → JoinCompany (with notice)
 *   • joined (e.g. on another device) while on JoinCompany → EmployeeHome
 *   • any cleaner/customer screen (e.g. a notification tap) → their home
 */
export const employeeRedirect = (
  user: Record<string, any> | null | undefined,
  route: string | undefined,
): EmployeeRedirect => {
  if (user?.role !== 'Employee' || !route) {
    return null;
  }
  const joined = hasJoinedCompany(user);
  if (EMPLOYEE_APP_ROUTES.includes(route) && !joined) {
    return {name: 'JoinCompany', params: {removed: true}};
  }
  if (route === 'JoinCompany' && joined) {
    return {name: 'EmployeeHome'};
  }
  if (!EMPLOYEE_ROUTES.includes(route)) {
    return {name: resolveEmployeeRoute(user)};
  }
  return null;
};
