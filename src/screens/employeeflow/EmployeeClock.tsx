import React, {useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {FocusAwareStatusBar} from '../../components/ui/FocusAwareStatusBar';
import LinearGradient from 'react-native-linear-gradient';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useNavigation} from '@react-navigation/native';
import {Colors, Fonts} from '../../constants/Themes';
import {useTimeClock} from '../../hooks/useTimeClock';
import {useCompanyName} from '../../hooks/useCompanyName';
import {WorkDetailsSheet} from '../../components/work/WorkDetailsSheet';
import {cachedDateFormatter} from '../../utils/intlCache';
import {formatWorkDuration, formatWorkTimer} from '../../utils/workSessionFlow';
import {useExitAppOnBack} from '../../utils/ExitApp';
import { RFPercentage } from 'react-native-responsive-fontsize';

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
  const navigation = useNavigation<any>();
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

  const initials =
    String(work.user?.name || '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('') || '?';
  const openHours = () => navigation.navigate('EmployeeHours');
  const todaySessions = clockState.todaySessions.slice(0, 4);

  return (
    <View style={s.safe}>
      <FocusAwareStatusBar
        barStyle="light-content"
        translucent
        backgroundColor="transparent"
      />
      
      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <LinearGradient
          colors={[Colors.gradient1, Colors.gradient2]}
          start={{x: 0, y: 0}}
          end={{x: 1, y: 1}}
          style={[s.band, {paddingTop: insets.top + 14}]}>
          <View style={s.topRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Company details"
              disabled={!companyName}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('EmployeeCompany')}
              style={s.companyChip}>
              <MaterialCommunityIcons
                name="office-building-outline"
                size={15}
                color={Colors.white}
              />
              <Text style={s.company} numberOfLines={1}>
                {companyName ?? ' '}
              </Text>
              {companyName ? (
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={16}
                  color={Colors.white}
                />
              ) : null}
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Your profile"
              activeOpacity={0.8}
              onPress={() => navigation.navigate('EmployeeProfile')}
              style={s.avatar}>
              <Text style={s.avatarText}>{initials}</Text>
            </TouchableOpacity>
          </View>
          <Text style={s.hello} numberOfLines={1}>
            {greeting(now)}
            {firstName ? `, ${firstName}` : ''}
          </Text>
          <Text style={s.date}>{longDate(now)}</Text>
        </LinearGradient>

        <View style={s.content}>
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
              <View style={[s.pillDot, running ? s.dotOn : s.dotOff]} />
              <Text
                style={[s.pillText, running ? s.pillTextOn : s.pillTextOff]}>
                {running
                  ? `Clocked in at ${clock(running.startedAt)}`
                  : 'Not clocked in'}
              </Text>
            </View>

            <View style={s.timerBlock}>
              <Text
                style={[s.timer, !running && s.timerIdle]}
                accessibilityLabel={
                  running
                    ? `Working for ${formatWorkDuration(
                        now - running.startedAt,
                      )}`
                    : 'Timer stopped'
                }>
                {formatWorkTimer(
                  running
                    ? Math.min(now, running.autoStopAt) - running.startedAt
                    : 0,
                )}
              </Text>
              <Text style={s.timerCaption}>
                {running
                  ? `Stops automatically at ${clock(running.autoStopAt)}`
                  : 'Hours · Minutes · Seconds'}
              </Text>
            </View>

            <View
              style={[
                s.halo,
                running ? s.haloOut : s.haloIn,
                buttonDisabled && !busy && s.haloOff,
              ]}>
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
                      size={36}
                      color={Colors.white}
                    />
                    
                  </>
                )}
              </TouchableOpacity>
            </View>

            {!running && !blockedReason && !toReview ? (
              <Text style={s.hint}>Tap Clock In when you start work</Text>
            ) : null}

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
                <Text style={s.link}>
                  Saved on this phone · Tap to send now
                </Text>
              </TouchableOpacity>
            ) : work.error ? (
              <Text style={s.error}>{work.error}</Text>
            ) : null}
          </View>

          <View style={s.tiles}>
            {(
              [
                ['Today', totals.todayMs, 'calendar-today'],
                ['This week', totals.weekMs, 'calendar-week'],
              ] as const
            ).map(([label, ms, icon]) => (
              <TouchableOpacity
                key={label}
                accessibilityRole="button"
                accessibilityLabel={`${label} hours`}
                activeOpacity={0.85}
                onPress={openHours}
                style={s.tile}>
                <View style={s.tileIcon}>
                  <MaterialCommunityIcons
                    name={icon}
                    size={18}
                    color={Colors.gradient1}
                  />
                </View>
                <Text style={s.tileLabel}>{label}</Text>
                <Text style={s.tileValue}>
                  {clockState.loadingTotals ? '—' : formatWorkDuration(ms)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {clockState.weekError ? (
            <Text style={s.error}>{clockState.weekError}</Text>
          ) : null}

          <View style={s.sectionRow}>
            <Text style={s.section}>Today's activity</Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={openHours}
              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
              <Text style={s.link}>See all hours</Text>
            </TouchableOpacity>
          </View>
          <View style={s.activity}>
            {todaySessions.length ? (
              todaySessions.map((session, index) => {
                const live = session.status === 'active';
                return (
                  <View
                    key={session.id}
                    style={[s.activityRow, index > 0 && s.divider]}>
                    <View style={[s.activityIcon, live && s.activityIconLive]}>
                      <MaterialCommunityIcons
                        name={live ? 'timer-outline' : 'check'}
                        size={16}
                        color={live ? Colors.successText : Colors.gradient1}
                      />
                    </View>
                    <View style={s.grow}>
                      <Text style={s.activityTime}>
                        {clock(session.startedAt)} –{' '}
                        {live || !session.endedAt
                          ? 'now'
                          : clock(session.endedAt)}
                      </Text>
                      {session.workDetails ? (
                        <Text style={s.activitySub} numberOfLines={1}>
                          {session.workDetails}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[s.activityDuration, live && s.liveText]}>
                      {formatWorkDuration(
                        live
                          ? Math.min(now, session.autoStopAt) -
                              session.startedAt
                          : session.durationMs,
                      )}
                    </Text>
                  </View>
                );
              })
            ) : (
              <View style={s.emptyActivity}>
                <MaterialCommunityIcons
                  name="clock-outline"
                  size={22}
                  color={Colors.gray300}
                />
                <Text style={s.emptyText}>No shifts yet today</Text>
              </View>
            )}
          </View>
        </View>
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

const BUTTON = RFPercentage(10);
const HALO = BUTTON + 28;
const CARD_SHADOW = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.07,
  shadowRadius: 18,
  shadowOffset: {width: 0, height: 8},
  elevation: 3,
};
const s = StyleSheet.create({
  safe: {flex: 1, backgroundColor: Colors.gray50},
  scroll: {paddingBottom: 28},
  band: {
    paddingHorizontal: 20,
    paddingBottom: 76,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 18,
  },
  companyChip: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingLeft: 11,
    paddingRight: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  company: {
    flexShrink: 1,
    fontFamily: Fonts.fontMedium,
    fontSize: 13,
    color: Colors.white,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  avatarText: {fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.white},
  hello: {fontFamily: Fonts.semiBold, fontSize: RFPercentage(2.2), color: Colors.white},
  date: {
    marginTop: 3,
    fontFamily: Fonts.fontRegular,
    fontSize: 14,
    color: 'rgba(255,255,255,0.85)',
  },
  content: {paddingHorizontal: 16, marginTop: -52, gap: 14},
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
    ...CARD_SHADOW,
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
    paddingTop: 20,
    paddingBottom: 22,
    paddingHorizontal: 18,
    borderRadius: 24,
    backgroundColor: Colors.white,
    gap: 14,
    ...CARD_SHADOW,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  pillOn: {backgroundColor: Colors.successBg},
  pillOff: {backgroundColor: Colors.slate100},
  pillDot: {width: 8, height: 8, borderRadius: 4},
  dotOn: {backgroundColor: Colors.success},
  dotOff: {backgroundColor: Colors.gray300},
  pillText: {fontFamily: Fonts.semiBold, fontSize: 12.5},
  pillTextOn: {color: Colors.successText},
  pillTextOff: {color: Colors.secondaryText},
  timerBlock: {alignItems: 'center', gap: 2},
  timer: {
    fontFamily: Fonts.fontBold,
    fontSize: RFPercentage(4.4),
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  timerIdle: {color: Colors.slateText, opacity: 0.35},
  timerCaption: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  halo: {
    width: HALO,
    height: HALO,
    borderRadius: HALO / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  haloIn: {backgroundColor: 'rgba(16, 185, 129, 0.10)'},
  haloOut: {backgroundColor: 'rgba(239, 68, 68, 0.10)'},
  haloOff: {backgroundColor: Colors.slate100},
  button: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: {width: 0, height: 6},
    elevation: 5,
  },
  buttonIn: {backgroundColor: Colors.success, shadowColor: Colors.success},
  buttonOut: {backgroundColor: Colors.red500, shadowColor: Colors.red500},
  buttonDisabled: {
    backgroundColor: Colors.gray300,
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonText: {fontFamily: Fonts.semiBold, fontSize: 17, color: Colors.white},
  hint: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    color: Colors.secondaryText,
  },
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
    fontSize: RFPercentage(2.2),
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
    padding: 14,
    borderRadius: 18,
    backgroundColor: Colors.white,
    gap: 2,
    ...CARD_SHADOW,
    shadowOpacity: 0.05,
    elevation: 1,
  },
  tileIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.blueBg200,
    marginBottom: 8,
  },
  tileLabel: {
    fontFamily: Fonts.fontMedium,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  tileValue: {
    fontFamily: Fonts.fontBold,
    fontSize: RFPercentage(2.2),
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingHorizontal: 4,
  },
  section: {fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.slateText},
  activity: {
    borderRadius: 18,
    backgroundColor: Colors.white,
    overflow: 'hidden',
    ...CARD_SHADOW,
    shadowOpacity: 0.05,
    elevation: 1,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  divider: {borderTopWidth: 1, borderTopColor: Colors.lightBlueBorder},
  activityIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.blueBg200,
  },
  activityIconLive: {backgroundColor: Colors.successBg},
  activityTime: {
    fontFamily: Fonts.fontMedium,
    fontSize: 14.5,
    color: Colors.slateText,
  },
  activitySub: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  activityDuration: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  liveText: {color: Colors.successText},
  emptyActivity: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 22,
  },
  emptyText: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    color: Colors.secondaryText,
  },
});
