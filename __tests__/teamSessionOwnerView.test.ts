import {subscribeWorkSession} from '../src/services/workSessionService';

let mockDoc: any;
jest.mock('@react-native-firebase/app', () => ({app: () => ({options: {}})}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {uid: 'owner'},
}));
jest.mock('@react-native-firebase/firestore', () => () => ({
  collection: () => ({
    doc: () => ({
      onSnapshot: (onData: any) => {
        onData({exists: true, id: 's1', data: () => mockDoc});
        return () => undefined;
      },
    }),
  }),
}));

it("shows the owner an employee's entry only when asked for team view and it is their company's", () => {
  mockDoc = {cleanerId: 'jess', companyId: 'owner'};
  const plain = jest.fn();
  subscribeWorkSession('s1', plain, jest.fn());
  expect(plain).toHaveBeenCalledWith(null);

  const team = jest.fn();
  subscribeWorkSession('s1', team, jest.fn(), {asOwner: true});
  expect(team).toHaveBeenCalledWith({
    id: 's1',
    cleanerId: 'jess',
    companyId: 'owner',
  });

  mockDoc = {cleanerId: 'sam', companyId: 'rival'};
  const other = jest.fn();
  subscribeWorkSession('s1', other, jest.fn(), {asOwner: true});
  expect(other).toHaveBeenCalledWith(null);
});
