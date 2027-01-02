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
import {WorkButton} from '../../../components/work/WorkUI';
import {workStyles as s} from '../../../components/work/workTheme';
import {useWorkSessions} from '../../../components/work/WorkSessionProvider';
import {useTeam} from '../../../hooks/useTeam';
import {useTeamWeek} from '../../../hooks/useTeamWeek';
import {
  summarizeTeamWeek,
  teamHoursRows,
  TeamHoursRow,
} from '../../../utils/teamHours';
import {
  shiftWorkWeek,
  startOfWorkWeek,
  weekRangeLabel,
} from '../../../utils/workWeek';
import {formatWorkDuration} from '../../../utils/workSessionFlow';
import {cachedDateFormatter} from '../../../utils/intlCache';

const clock = (time: number) =>
  cachedDateFormatter('en-US', {hour: 'numeric', minute: '2-digit'}).format(
    new Date(time),
  );
const initial = (name: string) => name.trim().charAt(0).toUpperCase() || '?';

const rowStatus = (row: TeamHoursRow) =>
  row.running
    ? {
        text: `Clocked in since ${clock(row.running.startedAt)}`,
        tone: 'live' as const,
      }
    : row.reviewCount
    ? {text: `${row.reviewCount} to review`, tone: 'warn' as const}
    : row.daysWorked
    ? {
        text: `${row.daysWorked} day${row.daysWorked === 1 ? '' : 's'} worked`,
        tone: 'muted' as const,
      }
    : {text: 'No hours this week', tone: 'muted' as const};

/** The owner's weekly view of everyone's hours (Team Time Clock). */
const TeamHours = ({navigation}: any) => {
  const ownerId = auth().currentUser?.uid ?? null;
  const {now} = useWorkSessions();
  const thisWeek = startOfWorkWeek(now);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const isThisWeek = weekStart >= thisWeek;
  const team = useTeam(ownerId);
  const week = useTeamWeek(ownerId, weekStart);
  const summary = summarizeTeamWeek(week.sessions ?? [], weekStart, now);
  const rows = teamHoursRows(summary, team.allEmployees);
  const loading = team.loading || (week.sessions === null && !week.error);
  const manage = () => navigation.navigate('Team');
  const addEmployee = () => navigation.navigate('AddEmployee');

  const headline = [
    ...(isThisWeek
      ? [
          summary.clockedInCount
            ? `${summary.clockedInCount} clocked in now`
            : 'No one clocked in',
        ]
      : []),
    ...(summary.reviewCount ? [`${summary.reviewCount} to review`] : []),
  ].join(' · ');

  return (
    <WorkRecordLayout
      flat
      title="Team Hours"
      onBack={() => navigation.goBack()}
      actionIcon="account-plus"
      actionLabel="Add employee"
      onAction={addEmployee}>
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
          accessibilityLabel={`Team total ${formatWorkDuration(
            summary.totalMs,
          )}`}>
          {loading || week.error ? '—' : formatWorkDuration(summary.totalMs)}
        </Text>
        <View style={t.headlineRow}>
          {isThisWeek && summary.clockedInCount ? (
            <View style={t.liveDot} />
          ) : null}
          <Text style={s.sml}>
            {loading ? ' ' : `Team total${headline ? ` · ${headline}` : ''}`}
          </Text>
        </View>
      </View>

      {/* Adding people stays one tap away once the team has started. */}
      {!loading && rows.length ? (
        <View style={t.actions}>
          {(
            [
              ['Add employee', 'account-plus-outline', addEmployee],
              ['Manage team', 'account-cog-outline', manage],
            ] as const
          ).map(([label, icon, onPress]) => (
            <TouchableOpacity
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              activeOpacity={0.85}
              onPress={onPress}
              style={[s.card, t.action]}>
              <View style={t.actionIcon}>
                <MaterialCommunityIcons
                  name={icon}
                  size={18}
                  color={Colors.gradient1}
                />
              </View>
              <Text style={t.actionText} numberOfLines={1}>
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {loading ? (
        <ActivityIndicator color={Colors.gradient1} style={t.loader} />
      ) : null}
      {week.error ? (
        <View style={[s.card, s.warnCard]}>
          <Text style={s.error}>{week.error}</Text>
        </View>
      ) : null}

      {!loading && rows.length === 0 ? (
        <View style={[s.card, t.empty]}>
          <MaterialCommunityIcons
            name="account-group-outline"
            size={30}
            color={Colors.gradient1}
          />
          <Text style={[s.title, t.center]}>No employees yet</Text>
          <Text style={[s.help, t.center]}>
            Add employees and their hours appear here.
          </Text>
          <WorkButton
            label="Add employee"
            icon="account-plus"
            onPress={addEmployee}
          />
        </View>
      ) : null}

      {!loading && rows.length ? (
        <View style={[s.card, s.cardFlush]}>
          {rows.map((row, index) => {
            const status = rowStatus(row);
            return (
              <TouchableOpacity
                key={row.workerId}
                accessibilityRole="button"
                accessibilityLabel={`${row.name}, ${formatWorkDuration(
                  row.weekMs,
                )}, ${status.text}`}
                activeOpacity={0.7}
                onPress={() =>
                  navigation.navigate('TeamMemberHours', {
                    workerId: row.workerId,
                    name: row.name,
                    weekStart,
                  })
                }
                style={[t.row, index > 0 && t.rowDivider]}>
                <View style={t.avatar}>
                  <Text style={t.avatarText}>{initial(row.name)}</Text>
                  {row.running ? <View style={t.avatarDot} /> : null}
                </View>
                <View style={s.grow}>
                  <View style={t.nameRow}>
                    <Text style={[s.navTitle, t.name]} numberOfLines={1}>
                      {row.name}
                    </Text>
                    {row.removed ? (
                      <Text style={t.removed}>Removed</Text>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      s.sml,
                      status.tone === 'live' && t.live,
                      status.tone === 'warn' && s.warnText,
                    ]}
                    numberOfLines={1}>
                    {status.text}
                  </Text>
                </View>
                <Text style={[t.hours, !row.weekMs && t.hoursZero]}>
                  {formatWorkDuration(row.weekMs)}
                </Text>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={18}
                  color={Colors.gray400}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {!loading && rows.length ? (
        <Text style={[s.sml, t.center, t.footnote]}>
          Tap someone to see each clock-in, clock-out and what they worked on.
        </Text>
      ) : null}
    </WorkRecordLayout>
  );
};

export default TeamHours;

const t = StyleSheet.create({
  actions: {flexDirection: 'row', gap: 10},
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  actionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.blueBg200,
  },
  actionText: {
    flexShrink: 1,
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.slateText,
  },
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
  headlineRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.success,
  },
  loader: {marginTop: 16},
  empty: {alignItems: 'center', gap: 10, paddingVertical: 24},
  center: {textAlign: 'center'},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  rowDivider: {borderTopWidth: 1, borderTopColor: Colors.lightBlueBorder},
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.gradient1,
  },
  avatarDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.success,
    borderWidth: 2,
    borderColor: Colors.white,
  },
  nameRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  name: {flexShrink: 1},
  removed: {
    fontFamily: Fonts.fontMedium,
    fontSize: 11,
    color: Colors.secondaryText,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: Colors.slate100,
    overflow: 'hidden',
  },
  live: {color: Colors.successText},
  hours: {
    fontFamily: Fonts.fontBold,
    fontSize: 16,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  hoursZero: {color: Colors.gray400},
  footnote: {marginTop: 4, paddingHorizontal: 12},
});
