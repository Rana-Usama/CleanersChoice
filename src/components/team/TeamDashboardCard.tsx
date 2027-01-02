import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import auth from '@react-native-firebase/auth';
import {useIsFocused, useNavigation} from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../constants/Themes';
import {useTeam} from '../../hooks/useTeam';
import {useTeamWeek} from '../../hooks/useTeamWeek';
import {useWorkSessions} from '../work/WorkSessionProvider';
import {summarizeTeamWeek} from '../../utils/teamHours';
import {startOfWorkWeek} from '../../utils/workWeek';
import {formatWorkDuration} from '../../utils/workSessionFlow';

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * Dashboard entry to the team: this week's team hours, who is clocked in now,
 * entries to review and invites waiting. Same look as the Invoice earnings row.
 */
export const TeamDashboardCard = () => {
  const navigation = useNavigation<any>();
  const focused = useIsFocused();
  // Ticks every 15s, so running shifts and "clocked in" stay current.
  const {now} = useWorkSessions();
  // Listen only while the Dashboard is on screen.
  const ownerId = focused ? auth().currentUser?.uid ?? null : null;
  const team = useTeam(ownerId);
  const weekStart = startOfWorkWeek(now);
  const week = useTeamWeek(team.employees.length ? ownerId : null, weekStart);
  const summary = summarizeTeamWeek(week.sessions ?? [], weekStart, now);
  const employees = team.employees.length;
  const invites = team.invites.length;
  const loading =
    team.loading || (employees > 0 && week.sessions === null && !week.error);

  const details = [
    summary.clockedInCount
      ? `${summary.clockedInCount} clocked in now`
      : 'No one clocked in',
    plural(employees, 'employee'),
    ...(summary.reviewCount ? [`${summary.reviewCount} to review`] : []),
    ...(invites ? [`${plural(invites, 'invite')} waiting`] : []),
  ].join(' · ');

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Team"
      activeOpacity={0.85}
      // With employees: their hours. Before that: the Team screen to add them.
      onPress={() => navigation.navigate(employees > 0 ? 'TeamHours' : 'Team')}
      style={styles.card}>
      <View style={styles.icon}>
        <Icon name="account-group" size={20} color={Colors.gradient1} />
      </View>
      <View style={styles.grow}>
        <Text style={styles.label}>Team</Text>
        {loading ? (
          <ActivityIndicator
            size="small"
            color={Colors.gradient1}
            style={styles.loader}
          />
        ) : employees > 0 ? (
          <>
            <Text style={styles.value}>
              {week.error ? '—' : formatWorkDuration(summary.totalMs)}
              <Text style={styles.unit}> this week</Text>
            </Text>
            <View style={styles.subRow}>
              {summary.clockedInCount ? <View style={styles.liveDot} /> : null}
              <Text style={styles.sub} numberOfLines={2}>
                {week.error || details}
              </Text>
            </View>
          </>
        ) : invites > 0 ? (
          <>
            <Text style={styles.title}>Waiting for employees to join</Text>
            <Text style={styles.sub} numberOfLines={1}>
              {plural(invites, 'invite')} waiting
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.title}>Add your employees</Text>
            <Text style={styles.sub} numberOfLines={2}>
              They clock in and out from their own phone.
            </Text>
          </>
        )}
      </View>
      {employees > 0 || invites > 0 ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Add employee"
          activeOpacity={0.8}
          hitSlop={{top: 8, bottom: 8, left: 6, right: 6}}
          onPress={() => navigation.navigate('AddEmployee')}
          style={styles.add}>
          <Icon
            name="account-plus-outline"
            size={16}
            color={Colors.gradient1}
          />
          <Text style={styles.addText}>Add</Text>
        </TouchableOpacity>
      ) : null}
      <Icon name="chevron-right" size={20} color={Colors.gray400} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.lightBlueBorder,
    borderRadius: 14,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.blueBg200,
  },
  grow: {flex: 1, minWidth: 0},
  label: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12,
    color: Colors.secondaryText,
  },
  value: {fontFamily: Fonts.fontBold, fontSize: 18, color: Colors.slateText},
  unit: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  title: {fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.slateText},
  subRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.success,
  },
  sub: {
    flexShrink: 1,
    fontFamily: Fonts.fontRegular,
    fontSize: 11.5,
    color: Colors.secondaryText,
  },
  loader: {alignSelf: 'flex-start', marginTop: 6},
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: Colors.blueBg200,
  },
  addText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12.5,
    color: Colors.gradient1,
  },
});
