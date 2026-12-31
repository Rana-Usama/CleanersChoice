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
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Colors, Fonts} from '../../constants/Themes';
import {useTimeClock} from '../../hooks/useTimeClock';
import {useCompanyName} from '../../hooks/useCompanyName';
import {WorkDetailsSheet} from '../../components/work/WorkDetailsSheet';
import {cachedDateFormatter} from '../../utils/intlCache';
import {formatWorkDuration, formatWorkTimer} from '../../utils/workSessionFlow';
import {useExitAppOnBack} from '../../utils/ExitApp';

const clock = (time: number) =>
  cachedDateFormatter('en-US', {hour: 'numeric', minute: '2-digit'}).format(
    new Date(time),
  );
const longDate = (time: number) =>
  cachedDateFormatter('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date(time));
const shortDay = (time: number) =>
  cachedDateFormatter('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(time));
const greeting = (time: number) => {
  const hour = new Date(time).getHours();
  return hour < 12
    ? 'Good morning'
    : hour < 17
    ? 'Good afternoon'
    : 'Good evening';
};

type Sheet = 'clockOut' | 'details' | null;

/** Employee home: one big Clock In / Clock Out button and the day's and week's hours. */
const EmployeeClock = () => {
  useExitAppOnBack();
  const insets = useSafeAreaInsets();
  const clockState = useTimeClock();
  const {
    work,
    running,
    now,
    toReview,
    busy,
    blockedReason,
    canClockIn,
    totals,
  } = clockState;
  const companyName = useCompanyName(work.user?.companyId);
  const firstName = String(work.user?.name || '')
    .trim()
    .split(/\s+/)[0];
  const [sheet, setSheet] = useState<Sheet>(null);
  const [saving, setSaving] = useState(false);

  const clockOut = async (workDetails?: string) => {
    if (!running) {
      return;
    }
    setSaving(true);
    try {
      await work.stop(running, workDetails ? {workDetails} : undefined);
    } finally {
      setSaving(false);
      setSheet(null);
    }
  };
  const saveDetails = async (details: string) => {
    if (!running) {
      return;
    }
    setSaving(true);
    try {
      await work.setDetails(running, details);
    } finally {
      setSaving(false);
      setSheet(null);
    }
  };

  const buttonDisabled = running ? busy : !canClockIn;
  const onButton = () => {
    if (running) {
      setSheet('clockOut');
    } else {
      work.clockIn();
    }
  };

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
        style={[s.band, {paddingTop: insets.top + 18}]}>
        <Text style={s.company} numberOfLines={1}>
          {companyName ?? ' '}
        </Text>
        <Text style={s.hello} numberOfLines={1}>
          {greeting(now)}
          {firstName ? `, ${firstName}` : ''}
        </Text>
        <Text style={s.date}>{longDate(now)}</Text>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {toReview ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Fix the session you did not clock out of"
            activeOpacity={0.85}
            disabled={busy}
            onPress={() => {
              work.review(toReview);
            }}
            style={s.banner}>
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={20}
              color={Colors.amberDarkText}
            />
            <View style={s.grow}>
              <Text style={s.bannerTitle}>
                You didn't clock out on {shortDay(toReview.startedAt)}
              </Text>
              <Text style={s.bannerText}>
                Set your finish time to clock in again.
              </Text>
            </View>
            <Text style={s.bannerAction}>Fix</Text>
          </TouchableOpacity>
        ) : null}

        <View style={s.card}>
          <View style={[s.pill, running ? s.pillOn : s.pillOff]}>
            {running ? <View style={s.liveDot} /> : null}
            <Text style={[s.pillText, running ? s.pillTextOn : s.pillTextOff]}>
              {running
                ? `Clocked in at ${clock(running.startedAt)}`
                : 'Not clocked in'}
            </Text>
          </View>

          <Text
            style={[s.timer, !running && s.timerIdle]}
            accessibilityLabel={
              running
                ? `Working for ${formatWorkDuration(now - running.startedAt)}`
                : 'Timer stopped'
            }>
            {formatWorkTimer(
              running
                ? Math.min(now, running.autoStopAt) - running.startedAt
                : 0,
            )}
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={running ? 'Clock out' : 'Clock in'}
            accessibilityState={{disabled: buttonDisabled, busy}}
            activeOpacity={0.85}
            disabled={buttonDisabled}
            onPress={onButton}
            style={[
              s.button,
              running ? s.buttonOut : s.buttonIn,
              buttonDisabled && !busy && s.buttonDisabled,
            ]}>
            {busy ? (
              <ActivityIndicator size="large" color={Colors.white} />
            ) : (
              <>
                <MaterialCommunityIcons
                  name={running ? 'stop' : 'play'}
                  size={40}
                  color={Colors.white}
                />
                <Text style={s.buttonText}>
                  {running ? 'Clock Out' : 'Clock In'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {running ? (
            running.workDetails ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Edit work details"
                onPress={() => setSheet('details')}
                style={s.details}>
                <MaterialCommunityIcons
                  name="note-text-outline"
                  size={18}
                  color={Colors.secondaryText}
                />
                <Text style={[s.detailsText, s.grow]} numberOfLines={2}>
                  {running.workDetails}
                </Text>
                <Text style={s.link}>Edit</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setSheet('details')}
                style={s.addDetails}>
                <MaterialCommunityIcons
                  name="plus"
                  size={16}
                  color={Colors.gradient1}
                />
                <Text style={s.link}>Add what you're working on</Text>
              </TouchableOpacity>
            )
          ) : null}

          {blockedReason ? (
            <View style={s.notice} accessibilityRole="alert">
              <MaterialCommunityIcons
                name="lock-outline"
                size={18}
                color={Colors.amberDarkText}
              />
              <Text style={[s.noticeText, s.grow]}>{blockedReason}</Text>
            </View>
          ) : null}

          {work.pending ? (
            <TouchableOpacity
              accessibilityRole="button"
              disabled={work.busy}
              onPress={() => {
                work.retry();
              }}
              style={s.pending}>
              <MaterialCommunityIcons
                name="cloud-upload-outline"
                size={16}
                color={Colors.gradient1}
              />
              <Text style={s.link}>Saved on this phone · Tap to send now</Text>
            </TouchableOpacity>
          ) : work.error ? (
            <Text style={s.error}>{work.error}</Text>
          ) : null}
        </View>

        <View style={s.tiles}>
          <View style={s.tile}>
            <Text style={s.tileLabel}>Today</Text>
            <Text style={s.tileValue}>
              {clockState.loadingTotals
                ? '—'
                : formatWorkDuration(totals.todayMs)}
            </Text>
          </View>
          <View style={s.tile}>
            <Text style={s.tileLabel}>This week</Text>
            <Text style={s.tileValue}>
              {clockState.loadingTotals
                ? '—'
                : formatWorkDuration(totals.weekMs)}
            </Text>
          </View>
        </View>
        {clockState.weekError ? (
          <Text style={s.error}>{clockState.weekError}</Text>
        ) : null}
      </ScrollView>

      <WorkDetailsSheet
        visible={sheet !== null}
        mode={sheet === 'clockOut' ? 'clockOut' : 'edit'}
        initial={running?.workDetails ?? ''}
        busy={saving}
        onSave={details => {
          if (sheet === 'clockOut') {
            clockOut(details);
          } else {
            saveDetails(details);
          }
        }}
        onSkip={() => {
          clockOut();
        }}
        onClose={() => setSheet(null)}
      />
    </View>
  );
};

export default EmployeeClock;

const BUTTON = 168;
const s = StyleSheet.create({
  safe: {flex: 1, backgroundColor: Colors.gray50},
  band: {
    paddingHorizontal: 20,
    paddingBottom: 64,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  company: {
    fontFamily: Fonts.fontMedium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
  },
  hello: {
    marginTop: 4,
    fontFamily: Fonts.semiBold,
    fontSize: 24,
    color: Colors.white,
  },
  date: {
    marginTop: 2,
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    color: 'rgba(255,255,255,0.8)',
  },
  content: {paddingHorizontal: 16, paddingBottom: 24, marginTop: -44, gap: 14},
  grow: {flex: 1, minWidth: 0},
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: Colors.amberBg50,
    borderWidth: 1,
    borderColor: Colors.amberBorder,
  },
  bannerTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.amberDarkText,
  },
  bannerText: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    color: Colors.amberDarkText,
  },
  bannerAction: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.amberDarkText,
  },
  card: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 18,
    borderRadius: 24,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.lightBlueBorder,
    gap: 16,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: {width: 0, height: 6},
    elevation: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillOn: {
    backgroundColor: Colors.successBg,
    borderColor: Colors.successBorder,
  },
  pillOff: {
    backgroundColor: Colors.slate100,
    borderColor: Colors.lightBlueBorder,
  },
  pillText: {fontFamily: Fonts.semiBold, fontSize: 12.5},
  pillTextOn: {color: Colors.successText},
  pillTextOff: {color: Colors.secondaryText},
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.success,
  },
  timer: {
    fontFamily: Fonts.fontBold,
    fontSize: 40,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  timerIdle: {color: Colors.gray300},
  button: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: {width: 0, height: 8},
    elevation: 6,
  },
  buttonIn: {backgroundColor: Colors.success, shadowColor: Colors.success},
  buttonOut: {backgroundColor: Colors.red500, shadowColor: Colors.red500},
  buttonDisabled: {
    backgroundColor: Colors.gray300,
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonText: {fontFamily: Fonts.semiBold, fontSize: 17, color: Colors.white},
  details: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.gray50,
  },
  detailsText: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    color: Colors.slateText,
  },
  addDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  link: {fontFamily: Fonts.fontMedium, fontSize: 13.5, color: Colors.gradient1},
  notice: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.amberBg50,
    borderWidth: 1,
    borderColor: Colors.amberBorder,
  },
  noticeText: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    lineHeight: 19,
    color: Colors.amberDarkText,
  },
  pending: {flexDirection: 'row', alignItems: 'center', gap: 6},
  error: {
    textAlign: 'center',
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    color: Colors.amberDarkText,
  },
  tiles: {flexDirection: 'row', gap: 12},
  tile: {
    flex: 1,
    padding: 16,
    borderRadius: 18,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.lightBlueBorder,
    gap: 2,
  },
  tileLabel: {
    fontFamily: Fonts.fontMedium,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  tileValue: {
    fontFamily: Fonts.fontBold,
    fontSize: 22,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
});
