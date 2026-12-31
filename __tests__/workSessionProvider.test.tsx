import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Alert} from 'react-native';
import {
  WorkSessionProvider,
  useWorkSessions,
} from '../src/components/work/WorkSessionProvider';
import {CLEANER_INSTRUCTIONS_VERSION} from '../src/constants/cleanerInstructions';

const BASE = Date.UTC(2026, 9, 7, 9);
let mockUser: any;
// Docs by id (e.g. an employee's owner); anything else reads as the user.
const mockDocs: Record<string, any> = {};
let mockSessions: any[];
let mockSubscription: ((sessions: any[]) => void) | null;
let mockDialog: any;
let mockSequence = 0;
const mockStorage = new Map();
const mockOperate = jest.fn();
const mockReminder = jest.fn().mockResolvedValue(true);
jest.mock('react-native', () => ({
  Alert: {alert: jest.fn()},
  AppState: {
    currentState: 'active',
    addEventListener: () => ({remove: jest.fn()}),
  },
}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {uid: 'cleaner'},
  onAuthStateChanged: (fn: any) => {
    fn({uid: 'cleaner'});
    return jest.fn();
  },
}));
jest.mock('@react-native-firebase/firestore', () => () => ({
  collection: () => ({
    doc: (id: string) => ({
      onSnapshot: (fn: any) => {
        fn({exists: true, data: () => mockDocs[id] ?? mockUser});
        return jest.fn();
      },
    }),
  }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStorage.get(key) || null,
  setItem: async (key: string, value: string) => {
    mockStorage.set(key, value);
  },
  removeItem: async (key: string) => {
    mockStorage.delete(key);
  },
}));
jest.mock('../src/services/workSessionConfigService', () => ({
  getWorkSessionConfig: async () => ({
    enabled: true,
    graceHours: 3,
    hardCapHours: 12,
    manualEntryMaxAgeDays: 7,
  }),
}));
jest.mock('../src/services/workSessionService', () => ({
  createWorkSessionRequestId: () => `request-${++mockSequence}`,
  getOpenWorkSessions: async () => mockSessions,
  getWorkSession: async (id: string) =>
    mockSessions.find(session => session.id === id) || null,
  hasWorkSessionHistory: async () => true,
  operateWorkSession: (request: any) => mockOperate(request),
  subscribeOpenWorkSessions: (fn: any) => {
    mockSubscription = fn;
    fn([...mockSessions]);
    return jest.fn();
  },
}));
jest.mock('../src/services/workSessionReminders', () => ({
  syncWorkReminder: (...args: any[]) => mockReminder(...args),
}));
jest.mock('../src/components/work/WorkSessionDialog', () => ({
  WorkSessionDialog: (props: any) => {
    mockDialog = props;
    return null;
  },
}));

let context: ReturnType<typeof useWorkSessions>;
let renderer: Renderer.ReactTestRenderer;
const Consumer = () => {
  context = useWorkSessions();
  return null;
};
const emit = (status: string, endedAt = BASE + 3600000) => {
  mockSessions = mockSessions.map(session => ({
    ...session,
    status,
    endedAt,
    durationMs: status === 'confirmed' ? endedAt - session.startedAt : 0,
  }));
  mockSubscription?.(
    mockSessions.filter(session =>
      ['active', 'needsReview'].includes(session.status),
    ),
  );
};
beforeEach(async () => {
  jest.useFakeTimers().setSystemTime(BASE + 3600000);
  jest.clearAllMocks();
  mockStorage.clear();
  Object.keys(mockDocs).forEach(key => delete mockDocs[key]);
  mockSequence = 0;
  mockSubscription = null;
  mockUser = {
    role: 'Cleaner',
    subscriptionEndDate: BASE + 24 * 3600000,
    instructionsAccepted: true,
    instructionsVersionAccepted: CLEANER_INSTRUCTIONS_VERSION,
    name: 'Cleaner',
    phone: '+1-321-659-6898',
    serviceLocation: {
      city: 'Austin',
      state: 'TX',
      latitude: 30,
      longitude: -97,
    },
  };
  mockSessions = [
    {
      id: 'session',
      cleanerId: 'cleaner',
      status: 'active',
      source: 'clock',
      jobId: null,
      startedAt: BASE,
      endedAt: null,
      expectedEndAt: null,
      autoStopAt: BASE + 12 * 3600000,
      timingConfig: {graceHours: 3, hardCapHours: 12},
      reportingTimeZone: 'UTC',
    },
  ];
  mockOperate.mockImplementation(async request => {
    if (request.action === 'clockOut' || request.action === 'confirm')
      emit('confirmed', request.endedAt);
    if (request.action === 'requestReview') emit('needsReview');
    if (request.action === 'discard') emit('discarded');
    if (
      request.action === 'reconcile' &&
      Date.now() >= mockSessions[0].autoStopAt
    )
      emit('needsReview');
    return {sessionId: 'session', status: mockSessions[0].status};
  });
  (Alert.alert as jest.Mock).mockImplementation((_title, _message, buttons) =>
    buttons[1].onPress(),
  );
  await act(async () => {
    renderer = Renderer.create(
      <WorkSessionProvider>
        <Consumer />
      </WorkSessionProvider>,
    );
  });
  mockOperate.mockClear();
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  jest.useRealTimers();
});

it('queues a named clock-in and retries the exact name, timezone and planned end after a timeout', async () => {
  mockSessions = [];
  await act(async () => {
    mockSubscription?.([]);
  });
  await act(async () => {
    await context.start();
  });
  expect(mockDialog.state.kind).toBe('start');
  mockOperate.mockRejectedValueOnce(new Error('timeout'));
  await act(async () => {
    await mockDialog.onSave({
      workName: 'Office deep clean',
      reportingTimeZone: 'UTC',
      startedAt: BASE,
      plannedFinishAt: BASE + 3 * 3600000,
      expectedEarnings: 125.5,
    });
  });
  expect(context.pending).toBe(true);
  const original = mockOperate.mock.calls[0][0];
  expect(original).toMatchObject({
    action: 'clockIn',
    jobId: null,
    workName: 'Office deep clean',
    reportingTimeZone: 'UTC',
    startedAt: BASE,
    plannedFinishAt: BASE + 3 * 3600000,
    expectedEarnings: 125.5,
  });
  mockOperate.mockResolvedValueOnce({sessionId: 'named', status: 'active'});
  await act(async () => {
    await context.retry();
  });
  expect(mockOperate.mock.calls[1][0]).toEqual(original);
  expect(context.pending).toBe(false);
});

it('clocks in with one tap: no dialog, no job, name, amount or planned finish', async () => {
  mockSessions = [];
  await act(async () => {
    mockSubscription?.([]);
  });
  mockStorage.set('work-reporting-zone:cleaner', 'America/New_York');
  mockOperate.mockResolvedValueOnce({sessionId: 'shift', status: 'active'});
  let started = false;
  await act(async () => {
    started = await context.clockIn();
  });
  expect(started).toBe(true);
  expect(mockOperate).toHaveBeenCalledTimes(1);
  const request = mockOperate.mock.calls[0][0];
  expect(request).toMatchObject({
    action: 'clockIn',
    jobId: null,
    reportingTimeZone: 'America/New_York',
  });
  for (const key of [
    'workName',
    'expectedEarnings',
    'plannedFinishAt',
    'startedAt',
  ]) {
    expect(request).not.toHaveProperty(key);
  }
  expect(mockDialog.state).toBeNull();
});

it('does not clock in a second time while a session is already running', async () => {
  let started = true;
  await act(async () => {
    started = await context.clockIn();
  });
  expect(started).toBe(false);
  expect(mockOperate).not.toHaveBeenCalled();
});

it('keeps an offline clock-in for retry and resends the identical request', async () => {
  mockSessions = [];
  await act(async () => {
    mockSubscription?.([]);
  });
  mockOperate.mockRejectedValueOnce(new Error('timeout'));
  let started = true;
  await act(async () => {
    started = await context.clockIn();
  });
  expect(started).toBe(false);
  expect(context.pending).toBe(true);
  const original = mockOperate.mock.calls[0][0];
  mockOperate.mockResolvedValueOnce({sessionId: 'shift', status: 'active'});
  await act(async () => {
    await context.retry();
  });
  expect(mockOperate.mock.calls[1][0]).toEqual(original);
  expect(context.pending).toBe(false);
});

it('keeps the saved work name and original clock-in when adding a planned finish', async () => {
  mockSessions[0].workName = 'Office deep clean';
  await act(async () => {
    mockSubscription?.([...mockSessions]);
  });
  await act(async () => {
    context.planFinish();
  });
  expect(mockDialog.state).toMatchObject({
    kind: 'start',
    existingSessionId: 'session',
    title: 'Office deep clean',
    actualStartedAt: BASE,
  });
  await act(async () => {
    await mockDialog.onSave({plannedFinishAt: BASE + 3 * 3600000});
  });
  expect(mockOperate.mock.calls[0][0]).toMatchObject({
    action: 'setPlannedFinish',
    sessionId: 'session',
    plannedFinishAt: BASE + 3 * 3600000,
  });
  expect(mockOperate.mock.calls[0][0].workName).toBeUndefined();
});

it('sends a correction with the captured record revision and reason', async () => {
  const saved = {
    ...mockSessions[0],
    status: 'confirmed',
    endedAt: BASE + 3600000,
    revision: 7,
  };
  mockOperate.mockResolvedValueOnce({
    sessionId: 'session',
    status: 'confirmed',
  });
  let finished!: Promise<boolean>;
  await act(async () => {
    finished = context.edit(saved);
  });
  expect(mockDialog.state.editing).toBe(true);
  await act(async () => {
    await mockDialog.onSave({
      startedAt: BASE,
      endedAt: BASE + 1800000,
      note: 'Finished earlier',
    });
  });
  expect(mockOperate).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'edit',
      expectedRevision: 7,
      note: 'Finished earlier',
      endedAt: BASE + 1800000,
    }),
  );
  expect(await finished).toBe(true);
});

it('saves a manual record without confirming it or opening a timer', async () => {
  mockOperate.mockResolvedValueOnce({
    sessionId: 'manual',
    status: 'needsReview',
  });
  let result: any;
  await act(async () => {
    result = await context.saveManual({
      startedAt: BASE - 3600000,
      endedAt: BASE,
      reportingTimeZone: 'UTC',
      note: 'Past work',
    });
  });
  expect(result.status).toBe('needsReview');
  expect(mockOperate.mock.calls.map(call => call[0].action)).toEqual([
    'addManual',
  ]);
  expect(mockDialog.state).toBeNull();
});

it('saves clock-out before allowing a completion request, and never allows it after a save failure', async () => {
  mockSessions[0].jobId = 'job';
  let allowed = false;
  await act(async () => {
    allowed = await context.beforeJobAction('job', 'complete');
  });
  expect(allowed).toBe(true);
  expect(mockOperate.mock.calls[0][0]).toMatchObject({
    action: 'clockOut',
    sessionId: 'session',
  });
  emit('active');
  mockOperate.mockRejectedValueOnce(new Error('offline'));
  await act(async () => {
    allowed = await context.beforeJobAction('job', 'complete');
  });
  expect(allowed).toBe(false);
});

it('asks for actual times before cancellation, and cancelling the picker keeps the job unchanged', async () => {
  mockSessions[0].jobId = 'job';
  let pending!: Promise<boolean>;
  await act(async () => {
    pending = context.beforeJobAction('job', 'cancel');
  });
  expect(mockDialog.state.kind).toBe('finish');
  expect(mockOperate).not.toHaveBeenCalled();
  await act(async () => {
    mockDialog.onClose();
  });
  expect(await pending).toBe(false);
});

it('confirms the supplied actual finish, rather than server-now, before allowing cancellation', async () => {
  mockSessions[0].jobId = 'job';
  let pending!: Promise<boolean>;
  await act(async () => {
    pending = context.beforeJobAction('job', 'cancel');
  });
  await act(async () => {
    await mockDialog.onSave({startedAt: BASE, endedAt: BASE + 1800000});
  });
  expect(await pending).toBe(true);
  expect(mockOperate.mock.calls.map(call => call[0].action)).toEqual([
    'requestReview',
    'confirm',
  ]);
  expect(mockOperate.mock.calls[1][0].endedAt).toBe(BASE + 1800000);
});

it('keeps an unknown clock-out retry unchanged and exposes it for retry instead of sending a second mutation', async () => {
  mockOperate.mockRejectedValueOnce(new Error('timeout'));
  await act(async () => {
    await context.stop();
  });
  expect(context.pending).toBe(true);
  const first = mockOperate.mock.calls[0][0];
  await act(async () => {
    await context.retry();
  });
  expect(mockOperate.mock.calls[1][0]).toEqual(first);
  expect(context.pending).toBe(false);
});

it('ordinary subscription expiry blocks starting work while retaining finish access', async () => {
  mockUser.subscriptionEndDate = BASE;
  await act(async () => {
    renderer.update(
      <WorkSessionProvider>
        <Consumer />
      </WorkSessionProvider>,
    );
  });
  await act(async () => {
    await context.start();
  });
  expect(mockOperate).not.toHaveBeenCalled();
  await act(async () => {
    await context.stop();
  });
  expect(mockOperate.mock.calls[0][0].action).toBe('clockOut');
});

it('a late clock-out opens review and waits for actual-time confirmation', async () => {
  mockOperate.mockImplementationOnce(async () => {
    emit('needsReview');
    return {sessionId: 'session', status: 'needsReview'};
  });
  let finish!: Promise<boolean>;
  await act(async () => {
    finish = context.stop();
  });
  expect(mockDialog.state.kind).toBe('finish');
  expect(mockSessions[0].durationMs).toBe(0);
  await act(async () => {
    await mockDialog.onSave({startedAt: BASE, endedAt: BASE + 1800000});
  });
  expect(await finish).toBe(true);
  expect(mockOperate.mock.calls.map(call => call[0].action)).toEqual([
    'clockOut',
    'confirm',
  ]);
});

it('Yes keeps the original deadline and does not repeat requests every foreground tick', async () => {
  await act(async () => {
    mockSessions[0] = {
      ...mockSessions[0],
      expectedEndAt: BASE + 3600000,
      autoStopAt: BASE + 4 * 3600000,
    };
    mockSubscription?.([...mockSessions]);
  });
  await act(async () => {
    jest.advanceTimersByTime(15000);
  });
  expect(mockDialog.state.kind).toBe('checkIn');
  await act(async () => {
    mockDialog.onContinue();
  });
  expect(mockSessions[0].autoStopAt).toBe(BASE + 4 * 3600000);
  const checks = mockOperate.mock.calls.length;
  await act(async () => {
    jest.advanceTimersByTime(30000);
  });
  expect(mockOperate.mock.calls).toHaveLength(checks);
  expect(mockSessions[0].status).toBe('active');
});

it('an open Still working prompt cannot extend a timer beyond its saved stop deadline', async () => {
  await act(async () => {
    mockSessions[0] = {
      ...mockSessions[0],
      expectedEndAt: BASE + 3600000,
      autoStopAt: BASE + 3600000 + 30000,
    };
    mockSubscription?.([...mockSessions]);
  });
  await act(async () => {
    jest.advanceTimersByTime(15000);
  });
  expect(mockDialog.state.kind).toBe('checkIn');
  await act(async () => {
    jest.advanceTimersByTime(15000);
  });
  expect(mockSessions[0].status).toBe('needsReview');
  expect(mockDialog.state).toBeNull();
  expect(
    mockOperate.mock.calls.every(call => call[0].action === 'reconcile'),
  ).toBe(true);
});

it('queues earnings-only edits with a revision and preserves the exact amount through retry', async () => {
  const record = {...mockSessions[0], expectedEarnings: 80, revision: 4};
  let completed!: Promise<boolean>;
  await act(async () => {
    completed = context.editEarnings(record);
  });
  expect(mockDialog.state).toMatchObject({kind: 'earnings', session: record});
  mockOperate.mockRejectedValueOnce(new Error('timeout'));
  await act(async () => {
    await mockDialog.onSave({expectedEarnings: 95.25});
  });
  expect(context.pending).toBe(true);
  const request = mockOperate.mock.calls[0][0];
  expect(request).toEqual({
    action: 'editEarnings',
    requestId: expect.any(String),
    sessionId: 'session',
    expectedRevision: 4,
    expectedEarnings: 95.25,
  });
  await act(async () => {
    await context.retry();
  });
  expect(mockOperate.mock.calls[1][0]).toEqual(request);
  expect(await completed).toBe(true);
  expect(mockDialog.state).toBeNull();
});

it('does not open earnings edits for linked, discarded or another cleaner’s records', async () => {
  for (const extra of [
    {jobId: 'job'},
    {status: 'discarded'},
    {cleanerId: 'other'},
  ]) {
    expect(await context.editEarnings({...mockSessions[0], ...extra})).toBe(
      false,
    );
  }
  expect(mockDialog.state).toBeNull();
});

describe('Team Time Clock employee', () => {
  const asEmployee = async (ownerEnd: number) => {
    mockUser = {role: 'Employee', name: 'Jess', companyId: 'owner'};
    mockDocs.owner = {role: 'Cleaner', subscriptionEndDate: ownerEnd};
    mockSessions = [];
    // The user listener subscribes once per sign-in, so mount a fresh provider.
    await act(async () => renderer.unmount());
    await act(async () => {
      renderer = Renderer.create(
        <WorkSessionProvider>
          <Consumer />
        </WorkSessionProvider>,
      );
    });
    mockOperate.mockClear();
  };

  it("clocks in on the owner's subscription, with no manual records or deletes", async () => {
    await asEmployee(BASE + 24 * 3600000);
    expect(context.companyActive).toBe(true);
    expect(context.manualAvailable).toBe(false);
    expect(context.canManageRecords).toBe(false);
    mockOperate.mockResolvedValueOnce({sessionId: 'jess-1', status: 'active'});
    let started = false;
    await act(async () => {
      started = await context.clockIn();
    });
    expect(started).toBe(true);
    expect(mockOperate).toHaveBeenCalledWith(
      expect.objectContaining({action: 'clockIn', jobId: null}),
    );
  });

  it('does not offer clock-in while the company account is inactive', async () => {
    await asEmployee(BASE - 1);
    expect(context.companyActive).toBe(false);
    let started = true;
    await act(async () => {
      started = await context.clockIn();
    });
    expect(started).toBe(false);
    expect(mockOperate).not.toHaveBeenCalled();
  });
});

describe('work details', () => {
  it('sends trimmed details with the clock-out, and nothing extra when skipped', async () => {
    await act(async () => {
      await context.stop(undefined, {workDetails: '  Kitchen + 2 baths  '});
    });
    expect(mockOperate).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'clockOut',
        sessionId: 'session',
        workDetails: 'Kitchen + 2 baths',
      }),
    );
  });

  it('omits workDetails from a plain clock-out so queued requests keep their shape', async () => {
    await act(async () => {
      await context.stop();
    });
    expect(mockOperate.mock.calls[0][0]).not.toHaveProperty('workDetails');
  });

  it('saves details on a running session', async () => {
    await act(async () => {
      await context.setDetails(mockSessions[0], ' Windows first ');
    });
    expect(mockOperate).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'setDetails',
        sessionId: 'session',
        workDetails: 'Windows first',
      }),
    );
  });
});
