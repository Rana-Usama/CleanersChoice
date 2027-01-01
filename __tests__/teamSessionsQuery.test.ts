import {subscribeTeamSessions} from '../src/services/teamService';

const calls: any[] = [];
jest.mock('@react-native-firebase/app', () => ({app: () => ({options: {}})}));
jest.mock('@react-native-firebase/auth', () => () => ({}));
jest.mock('@react-native-firebase/firestore', () => () => {
  const chain: any = {
    collection: (name: string) => {
      calls.push(['collection', name]);
      return chain;
    },
    where: (...args: any[]) => {
      calls.push(['where', ...args]);
      return chain;
    },
    orderBy: (...args: any[]) => {
      calls.push(['orderBy', ...args]);
      return chain;
    },
    onSnapshot: (onData: any) => {
      onData({docs: [{id: 's1', data: () => ({cleanerId: 'jess'})}]});
      return () => undefined;
    },
  };
  return chain;
});

it('asks for the company week with the 12-hour lead-in, matching the index', () => {
  const from = Date.UTC(2026, 11, 28);
  const to = Date.UTC(2027, 0, 4);
  const onData = jest.fn();
  subscribeTeamSessions('owner', {from, to}, onData, jest.fn());
  expect(calls).toEqual([
    ['collection', 'WorkSessions'],
    ['where', 'companyId', '==', 'owner'],
    ['where', 'startedAt', '>=', from - 12 * 3600000],
    ['where', 'startedAt', '<', to],
    ['orderBy', 'startedAt', 'asc'],
  ]);
  expect(onData).toHaveBeenCalledWith([{id: 's1', cleanerId: 'jess'}]);
});
