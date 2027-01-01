import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TouchableOpacity} from 'react-native';
import ManualWorkEntry from '../src/screens/cleanerflow/work/ManualWorkEntry';
import WorkSessionDetails from '../src/screens/cleanerflow/work/WorkSessionDetails';
import {ManualTimeFields} from '../src/components/work/ManualTimeFields';
import {CLEANER_INSTRUCTIONS_VERSION} from '../src/constants/cleanerInstructions';
const NOW = Date.UTC(2026, 9, 7, 9);
let mockWork: any;
let mockUid = 'cleaner';
let mockRecordListener: any;
let mockRecordError: any;
const mockJobs = jest.fn();
const mockHistory = jest.fn();
const mockOriginal = jest.fn();
// Earnings are hidden in the release build (SHOW_WORK_EARNINGS = false); these
// suites cover both settings, earnings shown by default.
let mockShowEarnings = true;
jest.mock('../src/utils/workFeatures', () => ({
  get SHOW_WORK_EARNINGS() {
    return mockShowEarnings;
  },
}));
jest.mock('../src/components/work/WorkSessionProvider', () => ({
  useWorkSessions: () => mockWork,
}));
jest.mock('@react-native-firebase/firestore', () => () => ({}));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: {uid: mockUid},
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  setItem: async () => {},
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({top: 24, bottom: 16, left: 0, right: 0}),
}));
jest.mock('react-native-date-picker', () => 'DatePicker');
jest.mock('react-native-responsive-fontsize', () => ({
  RFPercentage: (value: number) => value,
}));
jest.mock('../src/services/workSessionService', () => ({
  getManualWorkJobs: (...args: any[]) => mockJobs(...args),
  subscribeWorkSession: (_id: string, changed: any, failed: any) => {
    mockRecordListener = changed;
    mockRecordError = failed;
    return jest.fn();
  },
  getWorkSessionHistoryPage: (...args: any[]) => mockHistory(...args),
  getOriginalWorkSessionEvent: (...args: any[]) => mockOriginal(...args),
}));
const navigation: any = {
  goBack: jest.fn(),
  canGoBack: () => true,
  navigate: jest.fn(),
  replace: jest.fn(),
};
let renderer: Renderer.ReactTestRenderer;
const buttons = () => renderer.root.findAllByType(TouchableOpacity);
const press = async (label: string) => {
  const button = buttons().find(item =>
    item.findAllByType(Text).some(text => text.props.children === label),
  );
  expect(button).toBeDefined();
  await act(async () => {
    await button!.props.onPress();
  });
};
const screenText = () =>
  renderer.root
    .findAllByType(Text)
    .map(item => JSON.stringify(item.props.children))
    .join(' ');
beforeEach(() => {
  mockShowEarnings = true;
  jest.useFakeTimers().setSystemTime(NOW);
  jest.clearAllMocks();
  mockUid = 'cleaner';
  mockWork = {
    uid: mockUid,
    now: NOW,
    config: {
      enabled: true,
      graceHours: 3,
      hardCapHours: 12,
      manualEntryMaxAgeDays: 7,
    },
    manualAvailable: true,
    // What the real provider gives a cleaner (owner).
    canManageRecords: true,
    stop: jest.fn().mockResolvedValue(true),
    setDetails: jest.fn().mockResolvedValue(true),
    pending: false,
    busy: false,
    pendingRequest: null,
    error: '',
    user: {
      role: 'Cleaner',
      subscriptionEndDate: NOW + 24 * 3600000,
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
    },
    saveManual: jest
      .fn()
      .mockResolvedValue({sessionId: 'record', status: 'needsReview'}),
    review: jest.fn().mockResolvedValue(false),
    edit: jest.fn().mockResolvedValue(false),
    editEarnings: jest.fn().mockResolvedValue(false),
    retry: jest
      .fn()
      .mockResolvedValue({sessionId: 'record', status: 'needsReview'}),
  };
  mockJobs.mockResolvedValue({jobs: [], cursor: null, hasMore: false});
  mockHistory.mockResolvedValue({events: [], cursor: null, hasMore: false});
  mockOriginal.mockResolvedValue(null);
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  jest.useRealTimers();
});
const manual = async () => {
  await act(async () => {
    renderer = Renderer.create(
      <ManualWorkEntry
        navigation={navigation}
        route={{key: 'manual', name: 'ManualWorkEntry'}}
      />,
    );
  });
  if (!mockWork.pending) {
    await act(async () => {
      renderer.root
        .findByProps({accessibilityLabel: 'Work name'})
        .props.onChangeText('Office deep clean');
    });
  }
};
const record = (status = 'needsReview'): any => ({
  id: 'record',
  cleanerId: 'cleaner',
  status,
  source: 'manualCleaner',
  jobId: null,
  startedAt: NOW - 2 * 3600000,
  endedAt: NOW - 3600000,
  durationMs: status === 'confirmed' ? 3600000 : 0,
  estimatedDurationMs: status === 'needsReview' ? 3600000 : 0,
  reportingTimeZone: 'UTC',
  updatedAt: NOW,
  revision: 1,
  note: 'Night cleaning',
  stopReason: null,
  paySnapshot: {
    basis: 'general',
    hourlyRate: 25,
    rateSource: 'cleanerDefault',
    capturedAt: NOW,
  },
});
const details = async (session = record()) => {
  await act(async () => {
    renderer = Renderer.create(
      <WorkSessionDetails
        navigation={navigation}
        route={{
          key: 'record',
          name: 'WorkSessionDetails',
          params: {sessionId: 'record'},
        }}
      />,
    );
  });
  await act(async () => {
    mockRecordListener(session);
  });
};

it('saves manual work as pending and opens a separate confirmation screen', async () => {
  await manual();
  await press('Save pending record');
  expect(mockWork.saveManual).toHaveBeenCalledWith(
    expect.objectContaining({
      jobId: null,
      workName: 'Office deep clean',
      note: '',
      reportingTimeZone: expect.any(String),
    }),
  );
  expect(navigation.replace).toHaveBeenCalledWith('WorkSessionDetails', {
    sessionId: 'record',
  });
  expect(mockWork.review).not.toHaveBeenCalled();
});
it('freezes the original uncertain manual request after restart and retries without creating a new one', async () => {
  mockWork.pending = true;
  mockWork.pendingRequest = {
    action: 'addManual',
    requestId: 'original',
    startedAt: NOW - 5 * 3600000,
    endedAt: NOW - 3 * 3600000,
    note: 'Saved note',
    reportingTimeZone: 'America/New_York',
    jobId: 'assigned',
  };
  await manual();
  const fields = renderer.root.findByType(ManualTimeFields);
  expect(fields.props.disabled).toBe(true);
  expect(fields.props.value).toEqual({
    startedAt: mockWork.pendingRequest.startedAt,
    endedAt: mockWork.pendingRequest.endedAt,
    note: 'Saved note',
  });
  await press('Retry saved action');
  expect(mockWork.retry).toHaveBeenCalledTimes(1);
  expect(mockWork.saveManual).not.toHaveBeenCalled();
  expect(navigation.replace).toHaveBeenCalledWith('WorkSessionDetails', {
    sessionId: 'record',
  });
});
it('saves a typed name without a job chooser and keeps overlap errors on the form', async () => {
  mockWork.saveManual.mockRejectedValueOnce(
    new Error('This interval overlaps another work record.'),
  );
  await manual();
  expect(screenText()).not.toContain('Work type');
  expect(screenText()).not.toContain('· Choose');
  expect(mockJobs).not.toHaveBeenCalled();
  await press('Save pending record');
  expect(mockWork.saveManual).toHaveBeenCalledWith(
    expect.objectContaining({workName: 'Office deep clean', jobId: null}),
  );
  expect(screenText()).toContain('overlaps');
  expect(navigation.replace).not.toHaveBeenCalled();
});
it('blocks invalid manual intervals before saving', async () => {
  await manual();
  await act(async () => {
    renderer.root.findByType(ManualTimeFields).props.onChange({
      startedAt: NOW - 3600000,
      endedAt: NOW + 3600000,
      note: '',
    });
  });
  expect(screenText()).toContain('future');
  const save = buttons().find(item =>
    item
      .findAllByType(Text)
      .some(text => text.props.children === 'Save pending record'),
  )!;
  expect(save.props.disabled).toBe(true);
  await act(async () => {
    await save.props.onPress();
  });
  expect(mockWork.saveManual).not.toHaveBeenCalled();
});
it('keeps pending estimates separate, then exposes correction and preserves original history', async () => {
  const initial = record();
  mockOriginal.mockResolvedValue({
    after: {...initial},
    at: NOW,
    action: 'addManual',
  });
  mockHistory.mockResolvedValue({
    events: [
      {
        id: 'audit',
        action: 'edit',
        actorId: 'cleaner',
        at: NOW,
        note: 'Corrected start',
        before: {...initial},
        after: {...initial, status: 'confirmed'},
      },
    ],
    cursor: {id: 'cursor'},
    hasMore: true,
  });
  await details(initial);
  expect(screenText()).toContain('estimated');
  expect(screenText()).toContain('not counted');
  await press('Review actual times');
  expect(mockWork.review).toHaveBeenCalledWith(initial);
  await act(async () => {
    mockRecordListener({...record('confirmed'), revision: 2});
  });
  expect(screenText()).toContain('1h 0m');
  // The edit-history list is hidden; the original times show as one line.
  expect(screenText()).toContain('Originally recorded');
  expect(screenText()).toContain('Unchanged');
  await press('Correct record');
  expect(mockWork.edit).toHaveBeenCalledWith(
    expect.objectContaining({revision: 2}),
  );
  await press('Discard');
  expect(mockWork.edit).toHaveBeenLastCalledWith(
    expect.objectContaining({revision: 2}),
    true,
  );
  await press('Load older changes');
  expect(mockHistory).toHaveBeenLastCalledWith('record', {id: 'cursor'});
});
it('removes private detail and history content when access is denied', async () => {
  await details();
  expect(screenText()).toContain('Night cleaning');
  await act(async () => {
    mockRecordError(new Error('permission-denied'));
  });
  expect(screenText()).not.toContain('Night cleaning');
  expect(screenText()).toContain('Could not load this work record');
});

it('shows and edits a total on general-work details', async () => {
  const saved = {...record('confirmed'), expectedEarnings: 120};
  await details(saved);
  expect(screenText()).toContain('$120.00');
  expect(screenText()).not.toContain('$25.00/hr');
  await press('Edit earnings');
  expect(mockWork.editEarnings).toHaveBeenCalledWith(saved);
});

it('saves a manual general-work total and keeps the entry pending', async () => {
  await manual();
  await press('+ Amount');
  await act(async () =>
    renderer.root
      .findByProps({accessibilityLabel: 'Total amount for this work'})
      .props.onChangeText('60.25'),
  );
  await press('Save pending record');
  expect(mockWork.saveManual).toHaveBeenCalledWith(
    expect.objectContaining({expectedEarnings: 60.25, jobId: null}),
  );
});

const manualTimes = () =>
  renderer.root.findByType(ManualTimeFields).props.value;
const pressLabelled = async (prefix: string) => {
  const target = buttons().find(item =>
    String(item.props.accessibilityLabel || '').startsWith(prefix),
  );
  expect(target).toBeDefined();
  await act(async () => {
    await target!.props.onPress();
  });
};

it('moves a manual record to yesterday keeping its clock times and length', async () => {
  await manual();
  const before = manualTimes();
  await press('Yesterday');
  const after = manualTimes();
  expect(after.endedAt - after.startedAt).toBe(
    before.endedAt - before.startedAt,
  );
  expect(new Date(after.startedAt).getHours()).toBe(
    new Date(before.startedAt).getHours(),
  );
  expect((before.startedAt - after.startedAt) / 3600000).toBeCloseTo(24, -0.5);
  await press('Save pending record');
  expect(mockWork.saveManual).toHaveBeenCalledWith(
    expect.objectContaining({
      startedAt: after.startedAt,
      endedAt: after.endedAt,
    }),
  );
});

it('treats a finish earlier than the start as overnight work', async () => {
  await manual();
  const {startedAt} = manualTimes();
  await press('Yesterday');
  await pressLabelled('Finish');
  const earlier = new Date(manualTimes().startedAt);
  earlier.setHours(earlier.getHours() - 1);
  await act(async () => {
    renderer.root.findByType('DatePicker' as any).props.onConfirm(earlier);
  });
  const after = manualTimes();
  expect(after.endedAt).toBeGreaterThan(after.startedAt);
  expect(after.endedAt - after.startedAt).toBe(23 * 3600000);
  expect(after.startedAt).toBeLessThan(startedAt);
});

it('drops a folded amount instead of saving it hidden', async () => {
  await manual();
  await press('+ Amount');
  await act(async () =>
    renderer.root
      .findByProps({accessibilityLabel: 'Total amount for this work'})
      .props.onChangeText('60'),
  );
  await press('− Amount');
  expect(
    renderer.root.findAllByProps({
      accessibilityLabel: 'Total amount for this work',
    }),
  ).toHaveLength(0);
  await press('Save pending record');
  expect(mockWork.saveManual.mock.calls[0][0]).not.toHaveProperty(
    'expectedEarnings',
  );
});

it('hides amounts, the pay card and the amount field when earnings are hidden', async () => {
  mockShowEarnings = false;
  await details({...record('confirmed'), expectedEarnings: 120});
  expect(screenText()).toContain('1h 0m');
  expect(screenText()).not.toContain("How it's paid");
  expect(screenText()).not.toContain('$');
  expect(screenText()).not.toContain('Edit earnings');
  await act(async () => renderer.unmount());
  await manual();
  expect(screenText()).not.toContain('+ Amount');
  await press('Save pending record');
  expect(mockWork.saveManual.mock.calls[0][0]).not.toHaveProperty(
    'expectedEarnings',
  );
});

describe('employee mode (Team Time Clock)', () => {
  beforeEach(() => {
    mockUid = 'cleaner';
    mockWork.user = {role: 'Employee', name: 'Jess', companyId: 'owner'};
    mockWork.canManageRecords = false;
    mockWork.manualAvailable = false;
  });
  const typeDetails = async (value: string) => {
    await act(async () => {
      renderer.root
        .findAll(
          (node: any) =>
            node.props.accessibilityLabel === 'Work details' &&
            node.props.onChangeText,
        )[0]
        .props.onChangeText(value);
    });
  };

  it('hides Discard and earnings, keeps Correct, and edits work details', async () => {
    await details({
      ...record('confirmed'),
      workDetails: 'Kitchen and 2 baths',
    });
    const text = screenText();
    expect(text).toContain('Work details');
    expect(text).toContain('Kitchen and 2 baths');
    expect(text).not.toContain('Discard');
    expect(text).not.toContain('Edit earnings');
    expect(text).toContain('Correct record');
    await pressLabelled('Edit work details');
    await typeDetails('Kitchen, 2 baths and windows');
    await press('Save details');
    expect(mockWork.setDetails).toHaveBeenCalledWith(
      expect.objectContaining({id: 'record'}),
      'Kitchen, 2 baths and windows',
    );
  });

  it('asks what was worked on when clocking out from the record', async () => {
    await details({
      ...record('active'),
      endedAt: null,
      autoStopAt: NOW + 3600000,
    });
    await press('Clock out now');
    expect(mockWork.stop).not.toHaveBeenCalled();
    await typeDetails('Patio');
    await press('Save & clock out');
    expect(mockWork.stop).toHaveBeenCalledWith(
      expect.objectContaining({id: 'record'}),
      {workDetails: 'Patio'},
    );
  });
});

describe('team view (owner opens an employee entry)', () => {
  const teamDetails = async (session: any) => {
    await act(async () => {
      renderer = Renderer.create(
        <WorkSessionDetails
          navigation={navigation}
          route={{
            key: 'record',
            name: 'WorkSessionDetails',
            params: {
              sessionId: 'record',
              team: true,
              workerName: 'Jessica Brown',
            },
          }}
        />,
      );
    });
    await act(async () => {
      mockRecordListener(session);
    });
  };

  it("shows the employee's entry and details, without the owner's own record actions", async () => {
    await teamDetails({
      ...record('confirmed'),
      cleanerId: 'jess',
      companyId: 'cleaner',
      source: 'manualOwner',
      workDetails: 'Windows and patio',
    });
    const text = screenText();
    expect(text).toContain('Jessica Brown');
    expect(text).toContain('Windows and patio');
    expect(text).toContain('Added by you');
    expect(text).not.toContain('Correct record');
    expect(text).not.toContain('Discard');
  });

  it('offers the owner Correct times and Delete on a finished entry', async () => {
    await teamDetails({
      ...record('confirmed'),
      cleanerId: 'jess',
      companyId: 'cleaner',
      revision: 4,
    });
    await press('Correct times');
    expect(navigation.navigate).toHaveBeenLastCalledWith(
      'TeamEntryEditor',
      expect.objectContaining({
        mode: 'correct',
        workerId: 'jess',
        workerName: 'Jessica Brown',
        sessionId: 'record',
        revision: 4,
      }),
    );
    await pressLabelled('Delete entry');
    expect(navigation.navigate).toHaveBeenLastCalledWith(
      'TeamEntryEditor',
      expect.objectContaining({mode: 'delete'}),
    );
  });

  it('offers Set finish time for a forgotten clock-out, and nothing while running', async () => {
    await teamDetails({
      ...record('needsReview'),
      cleanerId: 'jess',
      companyId: 'cleaner',
    });
    await press('Set finish time');
    expect(navigation.navigate).toHaveBeenLastCalledWith(
      'TeamEntryEditor',
      expect.objectContaining({mode: 'fix'}),
    );
    await act(async () => renderer.unmount());
    await teamDetails({
      ...record('active'),
      endedAt: null,
      autoStopAt: NOW + 3600000,
      cleanerId: 'jess',
      companyId: 'cleaner',
    });
    expect(screenText()).toContain('still running');
    expect(screenText()).not.toContain('Correct times');
  });

  it("does not show another company's entry", async () => {
    await teamDetails({
      ...record('confirmed'),
      cleanerId: 'sam',
      companyId: 'rival',
    });
    expect(screenText()).not.toContain('Night cleaning');
  });
});
