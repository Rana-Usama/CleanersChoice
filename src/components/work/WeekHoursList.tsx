import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../constants/Themes';
import type {WorkSession} from '../../types/workSession';
import {cachedDateFormatter} from '../../utils/intlCache';
import {formatWorkDuration} from '../../utils/workSessionFlow';
import {countedWorkMs, WorkWeekDay} from '../../utils/workWeek';

const dayLabel = (time: number) =>
  cachedDateFormatter('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(time));
const clock = (time: number) =>
  cachedDateFormatter('en-US', {hour: 'numeric', minute: '2-digit'}).format(
    new Date(time),
  );

/** A record changed after it was saved (by the worker or the owner). */
export const wasEdited = (session: WorkSession) =>
  (session.editHistory || []).some(entry => entry.action === 'edit');

/**
 * Small tag after the times, from the viewer's side: the employee (worker)
 * or the company owner looking at Team Hours.
 */
export const entryTag = (
  session: WorkSession,
  perspective: 'worker' | 'owner' = 'worker',
): string | null => {
  const owner = perspective === 'owner';
  if (session.source === 'manualOwner') {
    return owner ? 'Added by you' : 'Added by manager';
  }
  const edits = (session.editHistory || []).filter(
    entry => entry.action === 'edit',
  );
  if (!edits.length) {
    return null;
  }
  const byOwner = edits[edits.length - 1].actorRole === 'owner';
  if (owner) {
    return byOwner ? 'Edited by you' : 'Edited by employee';
  }
  return byOwner ? 'Edited by manager' : 'Edited';
};

type Badge = {label: string; bg: string; fg: string; border: string} | null;
const badgeFor = (session: WorkSession): Badge =>
  session.status === 'active'
    ? {
        label: 'Running',
        bg: Colors.successBg,
        fg: Colors.successText,
        border: Colors.successBorder,
      }
    : session.status === 'needsReview'
    ? {
        label: 'Needs review',
        bg: Colors.amberBg50,
        fg: Colors.amberDarkText,
        border: Colors.amberBorder,
      }
    : session.status === 'discarded'
    ? {
        label: 'Deleted',
        bg: Colors.slate100,
        fg: Colors.secondaryText,
        border: Colors.lightBlueBorder,
      }
    : null;

const rangeLabel = (session: WorkSession) => {
  const start = clock(session.startedAt);
  if (session.status === 'active') {
    return `${start} – now`;
  }
  if (session.endedAt === null) {
    return `${start} – ?`;
  }
  return `${start} – ${clock(session.endedAt)}`;
};

/**
 * One week of time-clock entries, grouped by the day they started. Shared by
 * the employee's My Hours and (Phase 4) the owner's Employee Hours.
 */
export const WeekHoursList = ({
  days,
  now,
  onPressSession,
  perspective = 'worker',
}: {
  days: WorkWeekDay[];
  now: number;
  onPressSession(session: WorkSession): void;
  perspective?: 'worker' | 'owner';
}) => (
  <View style={s.list}>
    {days.map(day => (
      <View key={day.dayStart} style={s.card}>
        <View style={s.dayHeader}>
          <Text style={s.day}>{dayLabel(day.dayStart)}</Text>
          <Text style={s.dayTotal}>{formatWorkDuration(day.totalMs)}</Text>
        </View>
        {day.sessions.map(session => {
          const badge = badgeFor(session);
          const deleted = session.status === 'discarded';
          const tag = entryTag(session, perspective);
          return (
            <TouchableOpacity
              key={session.id}
              accessibilityRole="button"
              accessibilityLabel={`${rangeLabel(session)}${
                badge ? `, ${badge.label}` : ''
              }`}
              activeOpacity={0.7}
              onPress={() => onPressSession(session)}
              style={s.row}>
              <View style={s.grow}>
                <View style={s.timeRow}>
                  <Text style={[s.time, deleted && s.struck]}>
                    {rangeLabel(session)}
                  </Text>
                  {tag ? <Text style={s.edited}>{tag}</Text> : null}
                </View>
                {session.workDetails ? (
                  <Text style={s.details} numberOfLines={2}>
                    {session.workDetails}
                  </Text>
                ) : null}
              </View>
              {badge ? (
                <View
                  style={[
                    s.badge,
                    {backgroundColor: badge.bg, borderColor: badge.border},
                  ]}>
                  <Text style={[s.badgeText, {color: badge.fg}]}>
                    {badge.label}
                  </Text>
                </View>
              ) : (
                <Text style={s.duration}>
                  {formatWorkDuration(countedWorkMs(session, now))}
                </Text>
              )}
              <MaterialCommunityIcons
                name="chevron-right"
                size={18}
                color={Colors.gray400}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    ))}
  </View>
);

const s = StyleSheet.create({
  list: {gap: 12},
  card: {
    borderRadius: 18,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.lightBlueBorder,
    overflow: 'hidden',
  },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: Colors.gray50,
    borderBottomWidth: 1,
    borderBottomColor: Colors.lightBlueBorder,
  },
  day: {fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.slateText},
  dayTotal: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.lightBlueBorder,
    marginTop: -1,
  },
  grow: {flex: 1, minWidth: 0, gap: 3},
  timeRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
  time: {
    fontFamily: Fonts.fontMedium,
    fontSize: 14.5,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  struck: {textDecorationLine: 'line-through', color: Colors.gray400},
  edited: {
    fontFamily: Fonts.fontMedium,
    fontSize: 11,
    color: Colors.secondaryText,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: Colors.slate100,
    overflow: 'hidden',
  },
  details: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.secondaryText,
  },
  duration: {
    fontFamily: Fonts.semiBold,
    fontSize: 14.5,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  badge: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {fontFamily: Fonts.semiBold, fontSize: 11.5},
});
