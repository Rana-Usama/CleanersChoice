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
  'EmployeeCompany',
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
  params?: {removed?: boolean; left?: boolean};
} | null;

/**
 * Set just before the employee leaves their company themselves, so the guard
 * below says "you left" instead of "you were removed" when companyId clears.
 */
let selfLeaveAt = 0;
const SELF_LEAVE_WINDOW_MS = 2 * 60000;
export const markSelfLeave = (at = Date.now()) => {
  selfLeaveAt = at;
};
const leftRecently = (now: number) => now - selfLeaveAt < SELF_LEAVE_WINDOW_MS;

/**
 * Account deletion leaves the company first; pause the guard so the app does
 * not jump to Join Company while the delete is still finishing.
 */
let suspendedUntil = 0;
export const suspendEmployeeGuard = (ms = 60000, now = Date.now()) => {
  suspendedUntil = now + ms;
};
export const resumeEmployeeGuard = () => {
  suspendedUntil = 0;
};

/**
 * Called on every navigation change and whenever the live Users doc changes.
 * Keeps an employee on employee screens and follows `companyId`:
 *   • removed by the owner (or left) while in the employee app → JoinCompany
 *     with the matching notice
 *   • joined (e.g. on another device) while on JoinCompany → EmployeeHome
 *   • any cleaner/customer screen (e.g. a notification tap) → their home
 */
export const employeeRedirect = (
  user: Record<string, any> | null | undefined,
  route: string | undefined,
  params?: Record<string, any> | null,
  now = Date.now(),
): EmployeeRedirect => {
  if (user?.role !== 'Employee' || !route || now < suspendedUntil) {
    return null;
  }
  const joined = hasJoinedCompany(user);
  if (EMPLOYEE_APP_ROUTES.includes(route) && !joined) {
    return {
      name: 'JoinCompany',
      params: leftRecently(now) ? {left: true} : {removed: true},
    };
  }
  // After "Leave company" the app moves to JoinCompany itself; the Users doc
  // may still show the old company for a moment, so don't bounce back.
  if (
    route === 'JoinCompany' &&
    joined &&
    !(params?.left && leftRecently(now))
  ) {
    return {name: 'EmployeeHome'};
  }
  if (!EMPLOYEE_ROUTES.includes(route)) {
    return {name: resolveEmployeeRoute(user)};
  }
  return null;
};
