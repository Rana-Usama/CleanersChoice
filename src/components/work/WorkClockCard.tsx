import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../constants/Themes';
import {useWorkTicker} from '../../hooks/useWorkTicker';
import {useWorkWeekSessions} from '../../hooks/useWorkWeekSessions';
import {cachedDateFormatter} from '../../utils/intlCache';
import {
  canStartWork,
  canUseWorkRecords,
  formatWorkDuration,
  formatWorkTimer,
} from '../../utils/workSessionFlow';
import {workWeekTotals} from '../../utils/workWeek';
import {useWorkSessions} from './WorkSessionProvider';
import {WorkButton} from './WorkUI';

const clock = (time: number) =>
  cachedDateFormatter('en-US', {hour: 'numeric', minute: '2-digit'}).format(
    new Date(time),
  );
const shortDay = (time: number) =>
  cachedDateFormatter('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(time));

/**
 * The Dashboard time clock: one Clock In / Clock Out button, a live timer
 * while working, today's and this week's confirmed hours, and a banner for a
 * session that stopped itself and needs its real finish time.
 */
export const WorkClockCard = () => {
  const work = useWorkSessions();
  const session = work.current;
  const active = session?.status === 'active' && session.cleanerId === work.uid;
  const tick = useWorkTicker(active);
  const now = active ? tick : work.now;
  const week = useWorkWeekSessions(now);

  if (
    !canUseWorkRecords(work.user) ||
    (!work.enabled && !work.hasHistory && !work.current)
  ) {
    return null;
  }

  const toReview = work.reviews.find(s => s.source === 'clock') || null;
  const busy = work.busy || work.pending;
  const blockedReason = toReview
    ? null
    : !canStartWork(work.user, work.now, work.companyActive === true)
    ? 'Renew your subscription to clock in. Your past hours stay available.'
    : !work.enabled
    ? 'The time clock is currently unavailable.'
    : null;
  const canClockIn =
    !active && !toReview && !blockedReason && work.ready && !busy;

  // The running session is counted live; the week query may not have it yet.
  const listed = week.sessions || [];
  const sessions =
    active && session && !listed.some(s => s.id === session.id)
      ? [...listed, session]
      : listed;
  const totals = workWeekTotals(sessions, now);

  return (
    <View style={s.section}>
      <View style={s.header}>
        <Text style={s.heading}>Time clock</Text>
        <Text style={s.date}>{shortDay(work.now)}</Text>
      </View>

      <View style={s.card}>
        {toReview && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Fix the session you did not clock out of"
            activeOpacity={0.8}
            disabled={busy}
            onPress={() => {
              void work.review(toReview);
            }}
            style={s.banner}>
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={18}
              color={Colors.amberDarkText}
            />
            <Text style={s.bannerText}>
              You didn't clock out on {shortDay(toReview.startedAt)}. Set your
              finish time to clock in again.
            </Text>
            <MaterialCommunityIcons
              name="chevron-right"
              size={18}
              color={Colors.amberDarkText}
            />
          </TouchableOpacity>
        )}

        {active && session ? (
          <View style={s.running}>
            <View style={s.status}>
              <View style={s.liveDot} />
              <Text style={s.statusText}>
                Clocked in at {clock(session.startedAt)}
              </Text>
            </View>
            <Text
              style={s.timer}
              accessibilityLabel={`Working for ${formatWorkDuration(
                now - session.startedAt,
              )}`}>
              {formatWorkTimer(
                Math.min(now, session.autoStopAt) - session.startedAt,
              )}
            </Text>
            <WorkButton
              variant="danger"
              icon="stop"
              label="Clock Out"
              busy={work.busy}
              disabled={work.pending}
              onPress={() => {
                void work.stop();
              }}
              style={s.button}
            />
          </View>
        ) : (
          <View style={s.idle}>
            <View style={s.status}>
              <View style={[s.liveDot, s.idleDot]} />
              <Text style={s.statusText}>Not clocked in</Text>
            </View>
            <WorkButton
              icon="play"
              label="Clock In"
              busy={work.busy}
              disabled={!canClockIn}
              onPress={() => {
                void work.clockIn();
              }}
              style={s.button}
            />
            {!!blockedReason && <Text style={s.note}>{blockedReason}</Text>}
          </View>
        )}

        <View style={s.totals}>
          <View style={s.total}>
            <Text style={s.totalLabel}>Today</Text>
            <Text style={s.totalValue}>
              {week.sessions ? formatWorkDuration(totals.todayMs) : '—'}
            </Text>
          </View>
          <View style={s.divider} />
          <View style={s.total}>
            <Text style={s.totalLabel}>This week</Text>
            <Text style={s.totalValue}>
              {week.sessions ? formatWorkDuration(totals.weekMs) : '—'}
            </Text>
          </View>
        </View>

        {!!week.error && <Text style={s.error}>{week.error}</Text>}
        {!!work.error && (
          <Text accessibilityRole="alert" style={s.error}>
            {work.error}
          </Text>
        )}
        {work.pending && (
          <WorkButton
            variant="ghost"
            label="Retry unfinished clock update"
            disabled={work.busy}
            onPress={() => {
              void work.retry();
            }}
          />
        )}
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  section: {gap: 10},
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  heading: {fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.slateText},
  date: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  card: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.lightBlueBorder,
    borderRadius: 14,
    padding: 14,
    gap: 14,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: Colors.amberBg50,
    borderWidth: 1,
    borderColor: Colors.amberBorder,
  },
  bannerText: {
    flex: 1,
    fontFamily: Fonts.fontMedium,
    fontSize: 12.5,
    lineHeight: 18,
    color: Colors.amberDarkText,
  },
  running: {alignItems: 'center', gap: 8},
  idle: {gap: 10},
  status: {flexDirection: 'row', alignItems: 'center', gap: 8},
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.success,
  },
  idleDot: {backgroundColor: Colors.gray400},
  statusText: {
    fontFamily: Fonts.fontMedium,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  timer: {
    fontFamily: Fonts.fontBold,
    fontSize: 34,
    lineHeight: 42,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  button: {minHeight: 52, alignSelf: 'stretch'},
  note: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12,
    lineHeight: 17,
    color: Colors.secondaryText,
  },
  totals: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: Colors.slate100,
    paddingTop: 12,
  },
  total: {flex: 1, alignItems: 'center', gap: 2},
  divider: {width: 1, alignSelf: 'stretch', backgroundColor: Colors.slate100},
  totalLabel: {
    fontFamily: Fonts.fontRegular,
    fontSize: 11.5,
    color: Colors.secondaryText,
  },
  totalValue: {
    fontFamily: Fonts.fontBold,
    fontSize: 16,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  error: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    color: Colors.amberDarkText,
  },
});
