import {StyleSheet} from 'react-native';
import React, {useState, useEffect, useCallback} from 'react';
import {NavigationContainer} from '@react-navigation/native';
import type {NavigatorScreenParams} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import Splash from '../screens/commonflow/splashscreens/Splash';
import OnBoarding from '../screens/commonflow/onboarding/OnBoarding';
import UserSelection from '../screens/commonflow/onboarding/UserSelection';
import SignIn from '../screens/commonflow/authscreens/SignIn';
import SignUp from '../screens/commonflow/authscreens/SignUp';
import ResetPassword from '../screens/commonflow/authscreens/ResetPassword';
import CustomerNavigator from './CustomerNavigator';
import ServiceDetails from '../screens/customerflow/home/ServiceDetails';
import PostJob from '../screens/customerflow/home/PostJob';
import JobPosted from '../screens/customerflow/home/JobPosted';
import EditProfile from '../screens/commonflow/home/profile/EditProfile';
import JobDetails from '../screens/commonflow/home/JobDetails';
import FAQS from '../screens/commonflow/home/settings/Faqs';
import Terms from '../screens/commonflow/home/settings/Terms';
import Privacy from '../screens/commonflow/home/settings/PrivacyPolicy';
import ChangePasswordV2 from '../screens/commonflow/home/settings/ChangePassword';
import Premium from '../screens/cleanerflow/premium/Premium';
import CleanerNavigator from './CleanerNavigator';
import ServiceOne from '../screens/cleanerflow/homescreens/home/ServiceOne';
import ServiceTwo from '../screens/cleanerflow/homescreens/home/ServiceTwo';
import ServiceThree from '../screens/cleanerflow/homescreens/home/ServiceThree';
import CancelSubscription from '../screens/cleanerflow/premium/CancelSubscription';
import Availability from '../screens/commonflow/home/Availability';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CheckAvailability from '../screens/customerflow/home/CheckAvailablity';
import Jobs from '../screens/customerflow/jobBoard/Jobs';
import Chat from '../screens/commonflow/home/Chat';
import Messages from '../screens/commonflow/home/Messages';
import firestore from '@react-native-firebase/firestore';
import Decider from './Decider';
import Location from '../screens/commonflow/location/Location';
import ProfileCompletionCongratulations from '../screens/cleanerflow/homescreens/home/SuccessScreen';
import NotificationsScreen from '../screens/commonflow/home/NotificationsScreen';
import CleanerProfile from '../screens/commonflow/home/profile/CleanerProfile';
import CustomerProfile from '../screens/commonflow/home/profile/CustomerProfile';
import JobManagement from '../screens/customerflow/home/JobManagement';
import MyJobs from '../screens/cleanerflow/homescreens/jobs/MyJobs';
import Settings from '../screens/commonflow/home/settings/Settings';
import InvoiceForm from '../screens/cleanerflow/homescreens/invoices/InvoiceForm';
import InvoicePreview from '../screens/cleanerflow/homescreens/invoices/InvoicePreview';
import PhoneBook from '../screens/cleanerflow/homescreens/invoices/PhoneBook';
import CustomerForm from '../screens/cleanerflow/homescreens/invoices/CustomerForm';
import Earnings from '../screens/cleanerflow/homescreens/invoices/Earnings';
import CleanerIntroVideo from '../screens/cleanerflow/intro/CleanerIntroVideo';
import CleanerInstructions from '../screens/cleanerflow/intro/CleanerInstructions';
import CompleteBusinessInfo from '../screens/cleanerflow/intro/CompleteBusinessInfo';
import AdminDashboard from '../screens/adminflow/AdminDashboard';
import AdminActiveJobs from '../screens/adminflow/AdminActiveJobs';
import AdminCleanerServices from '../screens/adminflow/AdminCleanerServices';
import AdminReports from '../screens/adminflow/AdminReports';
import JoinCompany from '../screens/employeeflow/JoinCompany';
import EmployeeNavigator from './EmployeeNavigator';
import type {EmployeeTabParamList} from './EmployeeNavigator';
import Team from '../screens/cleanerflow/team/Team';
import AddEmployee from '../screens/cleanerflow/team/AddEmployee';
import TeamHours from '../screens/cleanerflow/team/TeamHours';
import TeamMemberHours from '../screens/cleanerflow/team/TeamMemberHours';
import TeamEntryEditor from '../screens/cleanerflow/team/TeamEntryEditor';
import type {TeamEntryEditorParams} from '../screens/cleanerflow/team/TeamEntryEditor';
import {Customer} from '../types/customer';
import {navigationRef} from '../utils/navigationRef';
import {flushPendingNotification} from '../utils/notificationNavigation';
import {resolveCleanerRoute} from '../utils/cleanerRoute';
import {employeeRedirect, resolveEmployeeRoute} from '../utils/employeeRoute';
import {hasActiveSubscriptionAccess} from '../utils/cleanerVisibility';
import WorkTracking from '../screens/cleanerflow/work/WorkTracking';
import WorkHours from '../screens/cleanerflow/work/WorkHours';
import ManualWorkEntry from '../screens/cleanerflow/work/ManualWorkEntry';
import WorkSessionDetails from '../screens/cleanerflow/work/WorkSessionDetails';
import {useWorkSessions} from '../components/work/WorkSessionProvider';
import {canUseWorkRecords} from '../utils/workSessionFlow';

export type RootStackParamList = {
  SplashOne: undefined;
  OnBoarding: undefined;
  UserSelection: undefined;
  SignIn: undefined;
  SignUp: undefined;
  ResetPassword: undefined;
  Home: undefined;
  ServiceDetails: {item: any};
  PostJob: {jobId: string | null; repost?: boolean; adminPost?: boolean};
  JobPosted: {adminPost?: boolean} | undefined;
  JobDetails: {item: any};
  EditProfile: undefined;
  ChangePasswordV2: undefined;
  FAQS: undefined;
  Terms: undefined;
  Privacy: undefined;
  Premium: undefined;
  CleanerNavigator: undefined;
  ServiceOne: undefined;
  ServiceTwo: undefined;
  ServiceThree: undefined;
  HomeScreen: undefined;
  CancelSubscription: undefined;
  Availability: undefined;
  Settings: undefined;
  CheckAvailability: {item: any};
  Jobs: undefined;
  Chat: {
    chatId: string;
    senderId?: string;
    senderName: string;
    receiver: string;
    receiverName: string;
    receiverProfile: string;
    senderProfile:any;
    fcmToken: string;
  };
  Messages: undefined;
  Location: undefined;
  CongratulationsScreen: undefined;
  NotificationsScreen: undefined;
  CleanerProfile: {cleanerId: string; jobId?: string};
  CustomerProfile: {customerId: string};
  JobManagement: {jobId: string; jobTitle: string};
  MyJobs: undefined;
  InvoiceForm: {item: any | null; prefill?: any};
  InvoicePreview: {
    formData: any;
    jobItem: any | null;
    viewOnly?: boolean;
    invoice?: any;
    paymentActionsDisabled?: boolean;
  };
  PhoneBook: undefined;
  CustomerForm: {customer: Customer | null};
  Earnings: undefined;
  WorkTracking: {sessionId?: string} | undefined;
  WorkHours: {year: number; month: number} | undefined;
  ManualWorkEntry: undefined;
  /** team: the owner viewing an employee's entry (Team Time Clock). */
  WorkSessionDetails: {sessionId: string; team?: boolean; workerName?: string};
  CleanerIntroVideo: undefined;
  CleanerInstructions: undefined;
  CompleteBusinessInfo: {mode?: 'gate' | 'edit'} | undefined;
  // ---- Admin Flow (visible only to users with Users.admin === true) ----
  AdminDashboard: undefined;
  AdminActiveJobs: undefined;
  AdminCleanerServices:
    | {initialFilter?: 'all' | 'active' | 'overdue' | 'expired'}
    | undefined;
  AdminReports: undefined;
  JoinCompany: {removed?: boolean; left?: boolean} | undefined;
  /** The Employee tabs; pass {screen: 'EmployeeHours'} to open My Hours. */
  EmployeeHome: NavigatorScreenParams<EmployeeTabParamList> | undefined;
  Team: undefined;
  AddEmployee: undefined;
  TeamHours: undefined;
  /** One employee's week for the owner; weekStart is the Monday (ms). */
  TeamMemberHours: {workerId: string; name: string; weekStart: number};
  /** Owner add / correct / fix / delete of an employee entry. */
  TeamEntryEditor: TeamEntryEditorParams;
};

// Sheet screens draw their own blurred backdrop and spring up (BlurSheet);
// the navigator must not slide the whole screen in as well.
const SHEET_ROUTE = {
  presentation: 'transparentModal' as const,
  animation: 'none' as const,
  gestureEnabled: false,
  contentStyle: {backgroundColor: 'transparent'},
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const StackNavigator: React.FC = () => {
  const work = useWorkSessions();
  const {user: workUser, hasHistory: hasWorkHistory, manualAvailable, now: workNow} = work;
  const [email, setEmail] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [user, setUser] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [userData, setUserData] = useState<any>(null);
  const [loggedOut, setLoggedOut] = useState<string | null>(null);
  const [navReady, setNavReady] = useState(false);

  // Ordinary expiry grants record access only; never leaves the full job tabs open.
  const enforceWorkAccess = useCallback(() => {
    if (!navReady || isLoading || workUser?.role !== 'Cleaner' || hasActiveSubscriptionAccess(workUser, workNow)) return;
    const route = navigationRef.getCurrentRoute()?.name;
    const recordsAllowed = canUseWorkRecords(workUser) && (hasWorkHistory || manualAvailable);
    const allowed = ['Premium', 'CleanerInstructions', 'CompleteBusinessInfo', 'SignIn', 'SignUp', 'ResetPassword',
      ...(recordsAllowed ? ['WorkTracking', 'WorkHours', 'WorkSessionDetails', 'Earnings', 'InvoicePreview', ...(manualAvailable ? ['ManualWorkEntry'] : [])] : [])];
    if (route && !allowed.includes(route)) {
      navigationRef.reset({index: 0, routes: [{name: recordsAllowed ? 'WorkTracking' : resolveCleanerRoute(workUser)}]});
    }
  }, [navReady, isLoading, workUser, hasWorkHistory, manualAvailable, workNow]);
  useEffect(() => {enforceWorkAccess();}, [enforceWorkAccess]);

  // Employees: follow the live `companyId` (removed / joined elsewhere) and
  // keep them off cleaner and customer screens. See utils/employeeRoute.ts.
  const enforceEmployeeAccess = useCallback(() => {
    if (!navReady || isLoading) return;
    const currentRoute = navigationRef.getCurrentRoute();
    const redirect = employeeRedirect(
      workUser,
      currentRoute?.name,
      currentRoute?.params as Record<string, any> | undefined,
    );
    if (redirect) {
      navigationRef.reset({index: 0, routes: [redirect]});
    }
  }, [navReady, isLoading, workUser]);
  useEffect(() => {enforceEmployeeAccess();}, [enforceEmployeeAccess]);
  const onNavigationStateChange = useCallback(() => {
    enforceWorkAccess();
    enforceEmployeeAccess();
  }, [enforceWorkAccess, enforceEmployeeAccess]);

  useEffect(() => {
    const fetchCredentialsAndUserData = async () => {
      try {
        const storedEmail = await AsyncStorage.getItem('email');
        const storedPassword = await AsyncStorage.getItem('password');
        const storedUser = await AsyncStorage.getItem('role');
        const logOut = await AsyncStorage.getItem('logout');

        setEmail(storedEmail);
        setPassword(storedPassword);
        setUser(storedUser);
        setLoggedOut(logOut);

        if (storedEmail) {
          const userQuery = await firestore()
            .collection('Users')
            .where('email', '==', storedEmail)
            .get();

          if (!userQuery.empty) {
            const userDoc = userQuery.docs[0].data();
            setUserData(userDoc);
          }
        }
      } catch (error) {
      } finally {
        setTimeout(() => {
          setIsLoading(false);
        }, 1500);
      }
    };

    fetchCredentialsAndUserData();
  }, []);


  useEffect(() => {
    if (navReady && !isLoading) {
      flushPendingNotification();
    }
  }, [navReady, isLoading]);



  const hasActiveSub = hasActiveSubscriptionAccess(userData);

  let initialRoute: keyof RootStackParamList = 'SplashOne';

  if (email && password && userData?.role === 'Customer') {
    initialRoute = 'Home';
  } else if (email && password && userData?.role === 'Employee') {
    initialRoute = resolveEmployeeRoute(userData);
  } else if (
    email &&
    password &&
    userData?.role === 'Cleaner' &&
    hasActiveSub
  ) {
    initialRoute = resolveCleanerRoute(userData, work.hasHistory || work.manualAvailable);
  } else if (userData?.role === 'Cleaner' && !hasActiveSub) {
    // Unpaid cleaner: instructions first, paywall second.
    initialRoute = resolveCleanerRoute(userData, work.hasHistory || work.manualAvailable);
  } else if (loggedOut === 'yes') {
    initialRoute = 'SignIn';
  }

  return (
    <NavigationContainer
      ref={navigationRef}
      onStateChange={onNavigationStateChange}
      onReady={() => setNavReady(true)}>
      {isLoading ? (
        <Decider />
      ) : (
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
          }}
          initialRouteName={initialRoute}>
          {/* -------Common Screens----- */}
          <Stack.Screen name="SplashOne" component={Splash} />
          <Stack.Screen name="OnBoarding" component={OnBoarding} />
          <Stack.Screen name="UserSelection" component={UserSelection} />
          <Stack.Screen name="SignUp" component={SignUp} />
          <Stack.Screen name="SignIn" component={SignIn} />
          <Stack.Screen name="ResetPassword" component={ResetPassword} />
          <Stack.Screen name="EditProfile" component={EditProfile} />
          <Stack.Screen name="JobDetails" component={JobDetails} />
          <Stack.Screen name="FAQS" component={FAQS} />
          <Stack.Screen name="Terms" component={Terms} />
          <Stack.Screen name="Privacy" component={Privacy} />
          <Stack.Screen
            name="ChangePasswordV2"
            component={ChangePasswordV2}
          />
          <Stack.Screen name="Availability" component={Availability} />
          <Stack.Screen name="Chat" component={Chat} />
          <Stack.Screen name="Messages" component={Messages} />
          <Stack.Screen name="Location" component={Location} />
          <Stack.Screen
            name="NotificationsScreen"
            component={NotificationsScreen}
          />
          <Stack.Screen name="CleanerProfile" component={CleanerProfile} />
          <Stack.Screen name="CustomerProfile" component={CustomerProfile} />
          <Stack.Screen
            name="CongratulationsScreen"
            component={ProfileCompletionCongratulations}
          />

          {/* ------------------Customer Flow------------- */}
          <Stack.Screen name="Home" component={CustomerNavigator} />
          <Stack.Screen name="ServiceDetails" component={ServiceDetails} />
          <Stack.Screen name="PostJob" component={PostJob} />
          <Stack.Screen name="JobPosted" component={JobPosted} />
          <Stack.Screen
            name="CheckAvailability"
            component={CheckAvailability}
          />
          <Stack.Screen name="Jobs" component={Jobs} />
          <Stack.Screen name="JobManagement" component={JobManagement} />

          {/* ----------------- Cleaner Flow ---------------- */}
          <Stack.Screen name="Premium" component={Premium} />
          <Stack.Screen
            name="CleanerNavigator"
            component={CleanerNavigator}
          />
          <Stack.Screen name="ServiceOne" component={ServiceOne} />
          <Stack.Screen name="ServiceTwo" component={ServiceTwo} />
          <Stack.Screen name="ServiceThree" component={ServiceThree} />
          <Stack.Screen
            name="CancelSubscription"
            component={CancelSubscription}
          />
          <Stack.Screen name="MyJobs" component={MyJobs} />
          <Stack.Screen name="Settings" component={Settings} />
          <Stack.Screen name="InvoiceForm" component={InvoiceForm} />
          <Stack.Screen name="InvoicePreview" component={InvoicePreview} />
          <Stack.Screen name="PhoneBook" component={PhoneBook} />
          <Stack.Screen name="CustomerForm" component={CustomerForm} />
          <Stack.Screen name="Earnings" component={Earnings} />
          <Stack.Screen name="WorkTracking" component={WorkTracking} />
          <Stack.Screen name="WorkHours" component={WorkHours} />
          <Stack.Screen name="ManualWorkEntry" component={ManualWorkEntry}
            options={SHEET_ROUTE} />
          <Stack.Screen name="WorkSessionDetails" component={WorkSessionDetails} />
          {/* Team Time Clock — owner side */}
          <Stack.Screen name="Team" component={Team} />
          <Stack.Screen name="TeamHours" component={TeamHours} />
          <Stack.Screen name="TeamMemberHours" component={TeamMemberHours} />
          <Stack.Screen name="TeamEntryEditor" component={TeamEntryEditor}
            options={SHEET_ROUTE} />
          <Stack.Screen name="AddEmployee" component={AddEmployee}
            options={SHEET_ROUTE} />
          <Stack.Screen
            name="CleanerIntroVideo"
            component={CleanerIntroVideo}
            options={{animation: 'fade'}}
          />
          <Stack.Screen
            name="CleanerInstructions"
            component={CleanerInstructions}
            options={{animation: 'fade', gestureEnabled: false}}
          />
          <Stack.Screen
            name="CompleteBusinessInfo"
            component={CompleteBusinessInfo}
            options={{animation: 'fade', gestureEnabled: false}}
          />

            {/* ----------------- Admin Flow ---------------- */}
            {/*
              Registered unconditionally so app-launch routing stays simple.
              Access is gated by the admin-only entry points (Dashboard CTA and
              Settings row), and each screen re-checks `Users.admin` via
              useIsAdmin() before rendering anything.
            */}
            <Stack.Screen name="AdminDashboard" component={AdminDashboard} />
            <Stack.Screen name="AdminActiveJobs" component={AdminActiveJobs} />
            <Stack.Screen
              name="AdminCleanerServices"
              component={AdminCleanerServices}
            />
            <Stack.Screen name="AdminReports" component={AdminReports} />

            {/* ----------------- Employee Flow (Team Time Clock) ---------------- */}
            <Stack.Screen
              name="JoinCompany"
              component={JoinCompany}
              options={{animation: 'fade', gestureEnabled: false}}
            />
            {/* The Employee app (Clock · My Hours · Profile tabs). */}
            <Stack.Screen
              name="EmployeeHome"
              component={EmployeeNavigator}
              options={{animation: 'fade', gestureEnabled: false}}
            />
          </Stack.Navigator>
        )}
      </NavigationContainer>
    // </SafeAreaProvider>
  );
};

export default StackNavigator;

const styles = StyleSheet.create({});
