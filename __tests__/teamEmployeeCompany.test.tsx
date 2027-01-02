import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Linking, StatusBar, Text, TouchableOpacity} from 'react-native';
import EmployeeCompany from '../src/screens/employeeflow/EmployeeCompany';
import {isOnShift} from '../src/hooks/useEmployeeCompany';

let mockWork: any;
let mockContact: any;
let mockRoster: ((entries: any[]) => void) | null = null;
jest.mock('../src/components/work/WorkSessionProvider', () => ({
  useWorkSessions: () => mockWork,
}));
jest.mock('../src/hooks/useCompanyName', () => ({
  useCompanyName: () => 'Sparkle',
}));
jest.mock('../src/services/teamService', () => ({
  getCompanyContact: async () => mockContact,
  getMyJoinedAt: async () => new Date(2026, 11, 30, 9).getTime(),
  subscribeRoster: (_id: string, onData: any) => {
    mockRoster = onData;
    return () => undefined;
  },
}));
jest.mock('../src/utils/ToastMessage', () => ({showToast: jest.fn()}));
jest.mock('../src/components/CachedImage', () => {
  const {View} = jest.requireActual('react-native');
  return (props: any) => <View testID="image" {...props} />;
});
jest.mock('react-native-image-viewing', () => {
  const {View} = jest.requireActual('react-native');
  return (props: any) => <View testID="viewer" {...props} />;
});
jest.mock('@react-native-firebase/auth', () => () => ({}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
jest.mock('react-native-safe-area-context', () => {
  const {View} = jest.requireActual('react-native');
  return {SafeAreaView: View};
});

const HOUR = 3600000;
const NOW = new Date(2026, 11, 31, 10).getTime();
let renderer: Renderer.ReactTestRenderer;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');

const hours = (open: Record<string, string>) =>
  ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => ({
    day,
    label: [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ][index],
    hours: open[day] ?? null,
  }));
const fullContact = () => ({
  businessName: 'Sparkle Home Cleaning',
  city: 'Austin',
  state: 'TX',
  ownerName: 'Harrison Smith',
  ownerPhone: '+1-321-659-6898',
  ownerPhoto: null,
  description: 'Family-run home cleaning since 2015.',
  services: [
    {id: '44', name: 'Residential Cleaning', icon: 'home'},
    {id: '11', name: 'Window Cleaning', icon: 'window-open'},
  ],
  packages: [
    {name: 'Basic', price: '$120', details: 'Kitchen, bathrooms, floors'},
    {name: 'Deep clean', price: null, details: ''},
  ],
  hours: hours({Mon: '9:00 AM – 5:00 PM', Thu: '8:00 AM – 4:00 PM'}),
  hasHours: true,
  images: ['https://img/1.jpg', 'https://img/2.jpg'],
});

const mount = async () => {
  await act(async () => {
    renderer = Renderer.create(<EmployeeCompany />);
  });
  await act(async () => {
    mockRoster?.([
      {uid: 'mark', name: 'Mark Lee', onShiftSince: NOW - 2 * HOUR},
      {uid: 'jess', name: 'Jessica Brown', onShiftSince: null},
      {uid: 'aisha', name: 'Aisha Khan', onShiftSince: NOW - 20 * HOUR},
    ]);
  });
};

beforeEach(async () => {
  mockContact = fullContact();
  mockWork = {
    uid: 'jess',
    now: NOW,
    user: {role: 'Employee', companyId: 'owner'},
  };
  await mount();
});
afterEach(() => act(() => renderer.unmount()));

it('shows the business, the owner and when the employee joined', () => {
  const screen = text();
  expect(screen).toContain('Sparkle Home Cleaning');
  expect(screen).toContain('Austin, TX');
  expect(screen).toContain('Member since Dec 30, 2026');
  expect(screen).toContain('4 people');
  expect(screen).toContain('Harrison Smith');
  expect(screen).toContain('+1-321-659-6898');
});

it('lists coworkers with who is on shift first, and marks "You"', () => {
  const screen = text();
  expect(screen).toMatch(/Team ·\s+4/);
  expect(screen).toMatch(/1\s+on shift now/);
  expect(screen).toMatch(/On shift since\s+8:00 AM/);
  expect(screen).toContain('You');
  // Mark (on shift) comes before Aisha and Jessica.
  expect(screen.indexOf('Mark Lee')).toBeLessThan(screen.indexOf('Aisha Khan'));
  // Aisha's stale flag (past the 12h automatic stop) is not shown as on shift.
  expect(screen.match(/On shift since/g)).toHaveLength(1);
});

it('calls or texts the owner', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const tap = async (label: string) => {
    await act(async () => {
      renderer.root
        .findAllByType(TouchableOpacity)
        .find(node => node.props.accessibilityLabel === label)!
        .props.onPress();
    });
  };
  await tap('Call Harrison Smith');
  await tap('Text Harrison Smith');
  expect(open.mock.calls.map(call => call[0])).toEqual([
    'tel:+13216596898',
    'sms:+13216596898',
  ]);
});

it('treats "on shift" as over after the 12-hour automatic stop', () => {
  expect(isOnShift({onShiftSince: NOW - HOUR}, NOW)).toBe(true);
  expect(isOnShift({onShiftSince: NOW - 13 * HOUR}, NOW)).toBe(false);
  expect(isOnShift({onShiftSince: null}, NOW)).toBe(false);
});

it('shows the business profile: about, services, packages, hours and photos', () => {
  const screen = text();
  expect(screen).toContain('Family-run home cleaning since 2015.');
  expect(screen).toContain('Residential Cleaning');
  expect(screen).toContain('Window Cleaning');
  expect(screen).toMatch(/Packages ·\s+2/);
  expect(screen).toContain('Basic');
  expect(screen).toContain('$120');
  expect(screen).toContain('Kitchen, bathrooms, floors');
  expect(screen).toContain('Deep clean');
  // Dec 31, 2026 is a Thursday: today is marked, closed days say so.
  expect(screen).toMatch(/Thursday\s+· Today/);
  expect(screen).toContain('8:00 AM – 4:00 PM');
  expect(screen).toContain('9:00 AM – 5:00 PM');
  expect(screen.match(/Closed/g)).toHaveLength(5);
  expect(screen).toMatch(/Photos ·\s+2/);
  // Cover + two thumbnails.
  expect(
    renderer.root.findAll(
      node => node.props.testID === 'image' && typeof node.type === 'string',
    ),
  ).toHaveLength(3);
});

it('opens the photo viewer at the tapped photo', async () => {
  const viewer = () =>
    renderer.root.find(
      node => node.props.testID === 'viewer' && typeof node.type === 'string',
    );
  expect(viewer().props.visible).toBe(false);
  await act(async () => {
    renderer.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.accessibilityLabel === 'Photo 2')!
      .props.onPress();
  });
  expect(viewer().props.visible).toBe(true);
  expect(viewer().props.imageIndex).toBe(1);
  await act(async () => viewer().props.onRequestClose());
  expect(viewer().props.visible).toBe(false);
});

it('hides empty sections and explains a blank business profile', async () => {
  act(() => renderer.unmount());
  mockContact = {
    ...fullContact(),
    description: '',
    services: [],
    packages: [],
    hours: hours({}),
    hasHours: false,
    images: [],
  };
  await mount();
  const screen = text();
  expect(screen).not.toContain('About');
  expect(screen).not.toContain('Business hours');
  expect(screen).not.toMatch(/Packages ·/);
  expect(screen).toContain("hasn't added a business description");
  // The owner and team still show.
  expect(screen).toContain('Harrison Smith');
  expect(screen).toContain('Mark Lee');
});

it('collapses a long description behind "Read more"', async () => {
  act(() => renderer.unmount());
  mockContact = {...fullContact(), description: 'Spotless homes. '.repeat(20)};
  await mount();
  const more = () =>
    renderer.root
      .findAllByType(Text)
      .find(node => node.props.children === 'Read more');
  expect(more()).toBeTruthy();
  await act(async () => more()!.props.onPress());
  expect(text()).toContain('Show less');
});

it('uses dark status bar icons on the white screen', () => {
  expect(renderer.root.findByType(StatusBar).props.barStyle).toBe(
    'dark-content',
  );
});
