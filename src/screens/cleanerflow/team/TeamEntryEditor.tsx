import React, {useRef, useState} from 'react';
import {StyleSheet, Text, TextInput, View} from 'react-native';
import {Colors, Fonts} from '../../../constants/Themes';
import {WorkRecordLayout} from '../../../components/work/WorkRecordLayout';
import {WorkButton} from '../../../components/work/WorkUI';
import {ManualTimeFields} from '../../../components/work/ManualTimeFields';
import {workStyles as s} from '../../../components/work/workTheme';
import {
  newOwnerRequestId,
  ownerAddEntry,
  ownerCorrectEntry,
  ownerDeleteEntry,
  ownerFixEntry,
} from '../../../services/teamWorkService';
import {WorkSessionServiceError} from '../../../services/workSessionService';
import {
  DEFAULT_WORK_SESSION_CONFIG,
  HOUR_MS,
  OWNER_MANUAL_MAX_AGE_DAYS,
} from '../../../../functions/src/workSessions/model';
import {workIntervalError} from '../../../utils/workSessionEntry';
import {
  deviceWorkTimeZone,
  formatWorkDuration,
} from '../../../utils/workSessionFlow';
import {cachedDateFormatter} from '../../../utils/intlCache';
import {showToast} from '../../../utils/ToastMessage';

export type TeamEntryMode = 'add' | 'correct' | 'fix' | 'delete';

export type TeamEntryEditorParams = {
  mode: TeamEntryMode;
  workerId: string;
  workerName: string;
  /** correct / fix / delete */
  sessionId?: string;
  revision?: number;
  startedAt?: number;
  endedAt?: number | null;
  durationMs?: number;
};

const dayLabel = (time: number) =>
  cachedDateFormatter('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(time));

/** A new entry defaults to the last 4 hours, ending on the latest quarter hour. */
const defaultTimes = (now: number) => {
  const endedAt = Math.floor(now / (15 * 60000)) * 15 * 60000;
  return {startedAt: endedAt - 4 * HOUR_MS, endedAt};
};

const COPY: Record<
  TeamEntryMode,
  {title: string; button: string; reasonLabel: string; placeholder: string}
> = {
  add: {
    title: 'Add entry',
    button: 'Add entry',
    reasonLabel: 'Note (optional)',
    placeholder: 'e.g. Forgot her phone at home',
  },
  correct: {
    title: 'Correct times',
    button: 'Save correction',
    reasonLabel: 'Reason',
    placeholder: 'e.g. She left at 5, not 6',
  },
  fix: {
    title: 'Set finish time',
    button: 'Save finish time',
    reasonLabel: 'Reason',
    placeholder: 'e.g. He texted me he left at 6 PM',
  },
  delete: {
    title: 'Delete entry?',
    button: 'Delete entry',
    reasonLabel: 'Reason',
    placeholder: 'e.g. Duplicate of Tuesday’s entry',
  },
};

/**
 * Owner sheet for one employee entry (Team Time Clock): add, correct times,
 * set a forgotten finish, or delete. Reasons are required except when adding;
 * the employee is notified and the change is kept in the entry's history.
 */
const TeamEntryEditor = ({navigation, route}: any) => {
  const params = route.params as TeamEntryEditorParams;
  const {mode, workerId, workerName} = params;
  const copy = COPY[mode];
  const first = workerName.split(' ')[0] || 'They';
  const now = Date.now();
  const [times, setTimes] = useState(() =>
    params.startedAt !== undefined
      ? {
          startedAt: params.startedAt,
          // A forgotten clock-out has an estimated stop; fall back to +1h.
          endedAt: params.endedAt ?? params.startedAt + HOUR_MS,
        }
      : defaultTimes(now),
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One id per attempt of this form; a fresh one once the form changes.
  const requestId = useRef('');
  if (!requestId.current) {
    requestId.current = newOwnerRequestId();
  }
  const changed = () => {
    if (error) {
      requestId.current = newOwnerRequestId();
      setError('');
    }
  };

  const reasonRequired = mode !== 'add';
  const timesError =
    mode === 'delete'
      ? ''
      : workIntervalError(
          {...times, note: ''},
          DEFAULT_WORK_SESSION_CONFIG,
          now,
        ) ||
        (mode === 'add' &&
        now - times.startedAt > OWNER_MANUAL_MAX_AGE_DAYS * 24 * HOUR_MS
          ? `Entries can be added for the last ${OWNER_MANUAL_MAX_AGE_DAYS} days.`
          : '');
  const reasonError = reasonRequired && !reason.trim() ? 'Add a reason.' : '';
  const canSave = !busy && !timesError && !reasonError;

  const save = async () => {
    if (!canSave) {
      return;
    }
    setBusy(true);
    setError('');
    const base = {
      requestId: requestId.current,
      workerId,
      sessionId: params.sessionId as string,
      revision: params.revision,
      note: reason,
    };
    try {
      if (mode === 'add') {
        await ownerAddEntry({
          requestId: requestId.current,
          workerId,
          reportingTimeZone: deviceWorkTimeZone(),
          ...times,
          note: reason,
        });
      } else if (mode === 'correct') {
        await ownerCorrectEntry({...base, ...times});
      } else if (mode === 'fix') {
        await ownerFixEntry({...base, ...times});
      } else {
        await ownerDeleteEntry(base);
      }
      showToast({
        type: 'success',
        title: mode === 'delete' ? 'Entry deleted' : 'Hours saved',
        message: `${first} has been notified.`,
      });
      navigation.goBack();
    } catch (failure) {
      setError(
        failure instanceof WorkSessionServiceError
          ? failure.message
          : 'Could not save. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const subtitle =
    mode === 'add'
      ? `For ${workerName} · counts right away`
      : `${workerName} · ${dayLabel(params.startedAt ?? now)}`;

  return (
    <WorkRecordLayout
      sheet
      title={copy.title}
      subtitle={subtitle}
      onBack={() => navigation.goBack()}
      footer={
        <>
          <WorkButton
            label={copy.button}
            variant={mode === 'delete' ? 'danger' : 'primary'}
            icon={mode === 'delete' ? 'trash-can-outline' : undefined}
            busy={busy}
            disabled={!canSave}
            onPress={save}
          />
          <Text style={e.caption}>
            {first} gets a notification
            {mode === 'add' ? '' : ' with your reason'}, and the change is kept
            in the entry's history.
          </Text>
        </>
      }>
      {mode === 'delete' ? (
        <View style={[s.card, s.warnCard]}>
          <Text style={s.error}>
            Removes {formatWorkDuration(params.durationMs ?? 0)} on{' '}
            {dayLabel(params.startedAt ?? now)} from {first}'s hours. The entry
            stays in its history as deleted.
          </Text>
        </View>
      ) : (
        <>
          {mode === 'fix' ? (
            <Text style={s.help}>
              {first} didn't clock out, so the timer stopped on its own. Set
              when they really finished.
            </Text>
          ) : null}
          <ManualTimeFields
            value={{...times, note: ''}}
            disabled={busy}
            now={now}
            maxAgeDays={OWNER_MANUAL_MAX_AGE_DAYS}
            onChange={value => {
              setTimes({startedAt: value.startedAt, endedAt: value.endedAt});
              changed();
            }}
          />
          {timesError ? <Text style={e.fieldError}>{timesError}</Text> : null}
        </>
      )}

      <View style={e.group}>
        <Text style={e.label}>{copy.reasonLabel}</Text>
        <TextInput
          accessibilityLabel={copy.reasonLabel}
          value={reason}
          onChangeText={text => {
            setReason(text);
            changed();
          }}
          editable={!busy}
          placeholder={copy.placeholder}
          placeholderTextColor={Colors.gray400}
          maxLength={500}
          multiline
          style={e.input}
        />
      </View>

      {error ? (
        <View style={[s.card, s.warnCard]}>
          <Text style={s.error}>{error}</Text>
        </View>
      ) : null}
    </WorkRecordLayout>
  );
};

export default TeamEntryEditor;

const e = StyleSheet.create({
  group: {gap: 6},
  label: {
    fontFamily: Fonts.fontMedium,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  input: {
    minHeight: 72,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    fontFamily: Fonts.fontRegular,
    fontSize: 14.5,
    color: Colors.slateText,
    backgroundColor: Colors.white,
    textAlignVertical: 'top',
  },
  fieldError: {fontFamily: Fonts.fontRegular, fontSize: 12.5, color: '#B91C1C'},
  caption: {
    marginTop: 8,
    textAlign: 'center',
    fontFamily: Fonts.fontRegular,
    fontSize: 12,
    lineHeight: 17,
    color: Colors.secondaryText,
  },
});
