import React, {useState} from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import auth from '@react-native-firebase/auth';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../../constants/Themes';
import {WorkRecordLayout} from '../../../components/work/WorkRecordLayout';
import {WeekHoursList} from '../../../components/work/WeekHoursList';
import {workStyles as s} from '../../../components/work/workTheme';
import {useWorkSessions} from '../../../components/work/WorkSessionProvider';
import {useTeamWeek} from '../../../hooks/useTeamWeek';
import {isRunningNow} from '../../../utils/teamHours';
import {cachedDateFormatter} from '../../../utils/intlCache';
import {formatWorkDuration} from '../../../utils/workSessionFlow';
import {
  shiftWorkWeek,
  startOfWorkWeek,
  summarizeWorkWeek,
  weekRangeLabel,
} from '../../../utils/workWeek';

const clock = (time: number) =>
  cachedDateFormatter('en-US', {hour: 'numeric', minute: '2-digit'}).format(
    new Date(time),
  );

/** The owner's view of one employee's week: each clock-in/out and what they did. */
const TeamMemberHours = ({navigation, route}: any) => {
  const {workerId, name} = route.params as {
    workerId: string;
    name: string;
    weekStart: number;
  };
  const ownerId = auth().currentUser?.uid ?? null;
  const {now} = useWorkSessions();
  const thisWeek = startOfWorkWeek(now);
  const [weekStart, setWeekStart] = useState<number>(
    route.params?.weekStart ?? thisWeek,
  );
  const isThisWeek = weekStart >= thisWeek;
  // Rules allow the owner the company query only, so filter to this person here.
  const week = useTeamWeek(ownerId, weekStart);
  const sessions = (week.sessions ?? []).filter(
    session => session.cleanerId === workerId,
  );
  const summary = summarizeWorkWeek(sessions, weekStart, now);
  const running = isThisWeek
    ? sessions.find(session => isRunningNow(session, now))
    : undefined;
  const daysWorked = summary.days.filter(day => day.totalMs > 0).length;
  const loading = week.sessions === null && !week.error;

  return (
    <WorkRecordLayout
      flat
      title={name || 'Employee'}
      onBack={() => navigation.goBack()}
      actionIcon="plus"
      actionLabel="Add entry"
      onAction={() =>
        navigation.navigate('TeamEntryEditor', {
          mode: 'add',
          workerId,
          workerName: name,
        })
      }>
      <View style={[s.card, t.summary]}>
        <View style={t.weekRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Previous week"
            onPress={() => setWeekStart(value => shiftWorkWeek(value, -1))}
            hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
            style={t.arrow}>
            <MaterialCommunityIcons
              name="chevron-left"
              size={22}
              color={Colors.slateText}
            />
          </TouchableOpacity>
          <View style={t.weekLabelWrap}>
            <Text style={t.weekLabel}>{weekRangeLabel(weekStart)}</Text>
            <Text style={s.sml}>{isThisWeek ? 'This week' : ' '}</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Next week"
            accessibilityState={{disabled: isThisWeek}}
            disabled={isThisWeek}
            onPress={() => setWeekStart(value => shiftWorkWeek(value, 1))}
            hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
            style={[t.arrow, isThisWeek && t.arrowDisabled]}>
            <MaterialCommunityIcons
              name="chevron-right"
              size={22}
              color={Colors.slateText}
            />
          </TouchableOpacity>
        </View>
        <Text
          style={t.total}
          accessibilityLabel={`Week total ${formatWorkDuration(
            summary.totalMs,
          )}`}>
          {loading || week.error ? '—' : formatWorkDuration(summary.totalMs)}
        </Text>
        <Text style={s.sml}>
          {loading
            ? ' '
            : `${daysWorked} day${daysWorked === 1 ? '' : 's'} worked` +
              (summary.reviewCount
                ? ` · ${summary.reviewCount} to review`
                : '')}
        </Text>
        {running ? (
          <View style={t.livePill}>
            <View style={t.liveDot} />
            <Text style={t.liveText}>
              Clocked in since {clock(running.startedAt)}
            </Text>
          </View>
        ) : null}
      </View>

      {loading ? (
        <ActivityIndicator color={Colors.gradient1} style={t.loader} />
      ) : null}
      {week.error ? (
        <View style={[s.card, s.warnCard]}>
          <Text style={s.error}>{week.error}</Text>
        </View>
      ) : null}
      {!loading && !week.error && summary.days.length === 0 ? (
        <View style={[s.card, t.empty]}>
          <MaterialCommunityIcons
            name="calendar-blank-outline"
            size={30}
            color={Colors.gray400}
          />
          <Text style={[s.title, t.center]}>No hours this week</Text>
          <Text style={[s.help, t.center]}>
            Use the arrows to see other weeks.
          </Text>
        </View>
      ) : null}

      <WeekHoursList
        days={summary.days}
        now={now}
        perspective="owner"
        onPressSession={session =>
          navigation.navigate('WorkSessionDetails', {
            sessionId: session.id,
            team: true,
            workerName: name,
          })
        }
      />
      {summary.days.length ? (
        <Text style={[s.sml, t.center, t.footnote]}>
          Tap an entry to see its times, history and what{' '}
          {name.split(' ')[0] || 'they'} worked on.
        </Text>
      ) : null}
    </WorkRecordLayout>
  );
};

export default TeamMemberHours;

const t = StyleSheet.create({
  summary: {alignItems: 'center', gap: 4},
  weekRow: {flexDirection: 'row', alignItems: 'center', gap: 14},
  arrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.slate100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowDisabled: {opacity: 0.35},
  weekLabelWrap: {alignItems: 'center', minWidth: 150},
  weekLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.slateText,
  },
  total: {
    marginTop: 6,
    fontFamily: Fonts.fontBold,
    fontSize: 30,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  livePill: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: Colors.successBg,
    borderWidth: 1,
    borderColor: Colors.successBorder,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.success,
  },
  liveText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.successText,
  },
  loader: {marginTop: 16},
  empty: {alignItems: 'center', gap: 8, paddingVertical: 24},
  center: {textAlign: 'center'},
  footnote: {marginTop: 4, paddingHorizontal: 12},
});
