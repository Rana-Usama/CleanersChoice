import React, {useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Colors, Fonts} from '../../constants/Themes';
import {useWorkSessions} from '../../components/work/WorkSessionProvider';
import {WeekHoursList} from '../../components/work/WeekHoursList';
import {useWorkWeekSessions} from '../../hooks/useWorkWeekSessions';
import {useWorkTicker} from '../../hooks/useWorkTicker';
import {cachedDateFormatter} from '../../utils/intlCache';
import {formatWorkDuration} from '../../utils/workSessionFlow';
import {
  endOfWorkWeek,
  shiftWorkWeek,
  startOfWorkWeek,
  summarizeWorkWeek,
} from '../../utils/workWeek';

const monthDay = (time: number) =>
  cachedDateFormatter('en-US', {month: 'short', day: 'numeric'}).format(
    new Date(time),
  );

/** "Dec 29 – Jan 4": the Sunday that ends the week, not the next Monday. */
export const weekRangeLabel = (weekStart: number) => {
  const lastDay = new Date(endOfWorkWeek(weekStart));
  lastDay.setDate(lastDay.getDate() - 1);
  return `${monthDay(weekStart)} – ${monthDay(lastDay.getTime())}`;
};

/** Employee's own hours, a week at a time (Monday start), with previous weeks. */
const MyHours = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const work = useWorkSessions();
  const thisWeek = startOfWorkWeek(work.now);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const isThisWeek = weekStart >= thisWeek;
  const week = useWorkWeekSessions(weekStart);

  // Count a running shift live, and include it before the list query has it.
  const running =
    work.current?.status === 'active' &&
    work.current.cleanerId === work.uid &&
    work.current.startedAt >= weekStart &&
    work.current.startedAt < endOfWorkWeek(weekStart)
      ? work.current
      : null;
  const tick = useWorkTicker(!!running);
  const now = running ? tick : work.now;
  const listed = week.sessions || [];
  const sessions =
    running && !listed.some(s => s.id === running.id)
      ? [...listed, running]
      : listed;
  const summary = summarizeWorkWeek(sessions, weekStart, now);
  const daysWorked = summary.days.filter(day => day.totalMs > 0).length;
  const loading = week.sessions === null && !week.error;

  return (
    <View style={s.safe}>
      <StatusBar
        barStyle="light-content"
        translucent
        backgroundColor="transparent"
      />
      <LinearGradient
        colors={[Colors.gradient1, Colors.gradient2]}
        start={{x: 0, y: 0}}
        end={{x: 1, y: 1}}
        style={[s.band, {paddingTop: insets.top + 16}]}>
        <Text style={s.title}>My Hours</Text>
        <View style={s.weekRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Previous week"
            onPress={() => setWeekStart(value => shiftWorkWeek(value, -1))}
            hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
            style={s.arrow}>
            <MaterialCommunityIcons
              name="chevron-left"
              size={22}
              color={Colors.white}
            />
          </TouchableOpacity>
          <View style={s.weekLabelWrap}>
            <Text style={s.weekLabel}>{weekRangeLabel(weekStart)}</Text>
            <Text style={s.weekHint}>{isThisWeek ? 'This week' : ' '}</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Next week"
            accessibilityState={{disabled: isThisWeek}}
            disabled={isThisWeek}
            onPress={() => setWeekStart(value => shiftWorkWeek(value, 1))}
            hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
            style={[s.arrow, isThisWeek && s.arrowDisabled]}>
            <MaterialCommunityIcons
              name="chevron-right"
              size={22}
              color={Colors.white}
            />
          </TouchableOpacity>
        </View>
        <Text
          style={s.total}
          accessibilityLabel={`Week total ${formatWorkDuration(
            summary.totalMs,
          )}`}>
          {loading ? '—' : formatWorkDuration(summary.totalMs)}
        </Text>
        <Text style={s.totalSub}>
          {loading
            ? ' '
            : `${daysWorked} day${daysWorked === 1 ? '' : 's'} worked` +
              (summary.reviewCount
                ? ` · ${summary.reviewCount} to review`
                : '')}
        </Text>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}>
        {loading ? (
          <ActivityIndicator color={Colors.gradient1} style={s.loader} />
        ) : null}
        {week.error ? <Text style={s.error}>{week.error}</Text> : null}
        {!loading && !week.error && summary.days.length === 0 ? (
          <View style={s.empty}>
            <MaterialCommunityIcons
              name="calendar-blank-outline"
              size={36}
              color={Colors.gray400}
            />
            <Text style={s.emptyTitle}>
              No hours {isThisWeek ? 'yet this week' : 'this week'}
            </Text>
            <Text style={s.emptyText}>
              {isThisWeek
                ? 'Clock in from the Clock tab and your entries appear here.'
                : 'Use the arrows to see other weeks.'}
            </Text>
          </View>
        ) : null}
        <WeekHoursList
          days={summary.days}
          now={now}
          onPressSession={session =>
            navigation.navigate('WorkSessionDetails', {sessionId: session.id})
          }
        />
        {summary.days.length ? (
          <Text style={s.footnote}>
            Tap an entry to fix its times or add what you worked on. Only you
            and your manager see your hours.
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
};

export default MyHours;

const s = StyleSheet.create({
  safe: {flex: 1, backgroundColor: Colors.gray50},
  band: {
    paddingHorizontal: 16,
    paddingBottom: 22,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    alignItems: 'center',
  },
  title: {
    alignSelf: 'flex-start',
    fontFamily: Fonts.semiBold,
    fontSize: 22,
    color: Colors.white,
  },
  weekRow: {flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 14},
  arrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowDisabled: {opacity: 0.35},
  weekLabelWrap: {alignItems: 'center', minWidth: 150},
  weekLabel: {fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.white},
  weekHint: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
  },
  total: {
    marginTop: 10,
    fontFamily: Fonts.fontBold,
    fontSize: 32,
    color: Colors.white,
    fontVariant: ['tabular-nums'],
  },
  totalSub: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
  },
  content: {padding: 16, gap: 12, paddingBottom: 28},
  loader: {marginTop: 24},
  error: {
    textAlign: 'center',
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    color: Colors.amberDarkText,
  },
  empty: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 36,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.slateText,
  },
  emptyText: {
    textAlign: 'center',
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    color: Colors.secondaryText,
  },
  footnote: {
    textAlign: 'center',
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    lineHeight: 18,
    color: Colors.secondaryText,
    paddingHorizontal: 12,
  },
});
