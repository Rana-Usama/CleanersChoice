import React, {useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import ImageView from 'react-native-image-viewing';
import CachedImage from '../../components/CachedImage';
import {FocusAwareStatusBar} from '../../components/ui/FocusAwareStatusBar';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../constants/Themes';
import {useWorkSessions} from '../../components/work/WorkSessionProvider';
import {useCompanyName} from '../../hooks/useCompanyName';
import {isOnShift, useEmployeeCompany} from '../../hooks/useEmployeeCompany';
import {cachedDateFormatter} from '../../utils/intlCache';
import {showToast} from '../../utils/ToastMessage';
import {weekdayIndex} from '../../utils/companyProfile';
import { RFPercentage } from 'react-native-responsive-fontsize';

const clock = (time: number) =>
  cachedDateFormatter('en-US', {hour: 'numeric', minute: '2-digit'}).format(
    new Date(time),
  );
const fullDate = (time: number) =>
  cachedDateFormatter('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(time));
const initial = (name: string) => name.trim().charAt(0).toUpperCase() || '?';
const digits = (phone: string) => phone.replace(/[^\d+]/g, '');
const LONG_ABOUT = 180;
const LONG_DETAILS = 90;

/** Tap-to-expand text for long descriptions and package details. */
const ExpandableText = ({
  value,
  lines,
  limit,
  style,
}: {
  value: string;
  lines: number;
  limit: number;
  style: any;
}) => {
  const [open, setOpen] = useState(false);
  const long = value.length > limit;
  return (
    <>
      <Text style={style} numberOfLines={open || !long ? undefined : lines}>
        {value}
      </Text>
      {long ? (
        <Text
          accessibilityRole="button"
          onPress={() => setOpen(prev => !prev)}
          style={s.more}>
          {open ? 'Show less' : 'Read more'}
        </Text>
      ) : null}
    </>
  );
};

/** Employee's view of their company: business, owner contact, and the team. */
const EmployeeCompany = () => {
  const work = useWorkSessions();
  const companyId: string | null = work.user?.companyId ?? null;
  const companyName = useCompanyName(companyId);
  const {contact, roster, joinedAt, error, loading} = useEmployeeCompany(
    companyId,
    work.uid,
  );
  const now = work.now;
  const business = contact?.businessName || companyName || 'Your company';
  const place = [contact?.city, contact?.state].filter(Boolean).join(', ');
  const ownerName = contact?.ownerName || 'Owner';
  const people = roster ?? [];
  const onShift = people.filter(entry => isOnShift(entry, now));
  // On shift first, then by name; you appear where you fall.
  const sorted = [...people].sort(
    (a, b) =>
      Number(isOnShift(b, now)) - Number(isOnShift(a, now)) ||
      a.name.localeCompare(b.name),
  );

  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const images = useMemo(() => contact?.images ?? [], [contact?.images]);
  const viewerImages = useMemo(() => images.map(uri => ({uri})), [images]);
  const today = weekdayIndex(now);
  const hasProfile =
    !!contact &&
    (!!contact.description ||
      contact.services.length > 0 ||
      contact.packages.length > 0 ||
      contact.hasHours ||
      images.length > 0);

  const open = (url: string) =>
    Linking.openURL(url).catch(() =>
      showToast({
        type: 'error',
        title: 'Could not open',
        message: 'Try again from your phone app.',
      }),
    );

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <FocusAwareStatusBar
        barStyle="dark-content"
        translucent
        backgroundColor="transparent"
      />
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}>
        <Text style={s.heading}>Company</Text>

        <View style={s.card}>
          {images.length ? (
            <TouchableOpacity
              activeOpacity={0.9}
              accessibilityLabel="Open business photos"
              onPress={() => setViewerIndex(0)}>
              <CachedImage
                source={{uri: images[0]}}
                resizeMode="cover"
                style={s.cover}
                highPriority
              />
            </TouchableOpacity>
          ) : null}
          <View style={s.company}>
            <View style={s.logo}>
              <Text style={s.logoText}>{initial(business)}</Text>
            </View>
            <View style={s.grow}>
              <Text style={s.business} numberOfLines={2}>
                {business}
              </Text>
              {place ? <Text style={s.sub}>{place}</Text> : null}
              <Text style={s.sub}>
                {joinedAt ? `Member since ${fullDate(joinedAt)}` : ' '}
                {roster ? ` · ${people.length + 1} people` : ''}
              </Text>
            </View>
          </View>
        </View>

        {contact?.description ? (
          <>
            <Text style={s.section}>About</Text>
            <View style={[s.card, s.padded]}>
              <ExpandableText
                value={contact.description}
                lines={4}
                limit={LONG_ABOUT}
                style={s.body}
              />
            </View>
          </>
        ) : null}

        <Text style={s.section}>Owner</Text>
        <View style={s.card}>
          <View style={s.person}>
            {contact?.ownerPhoto ? (
              <Image source={{uri: contact.ownerPhoto}} style={s.avatarImage} />
            ) : (
              <View style={s.avatar}>
                <Text style={s.avatarText}>{initial(ownerName)}</Text>
              </View>
            )}
            <View style={s.grow}>
              <Text style={s.name} numberOfLines={1}>
                {ownerName}
              </Text>
              <Text style={s.sub}>{contact?.ownerPhone || 'Your manager'}</Text>
            </View>
          </View>
          {contact?.ownerPhone ? (
            <View style={s.actions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Call ${ownerName}`}
                onPress={() =>
                  open(`tel:${digits(contact.ownerPhone as string)}`)
                }
                style={s.action}>
                <MaterialCommunityIcons
                  name="phone"
                  size={18}
                  color={Colors.gradient1}
                />
                <Text style={s.actionText}>Call</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Text ${ownerName}`}
                onPress={() =>
                  open(`sms:${digits(contact.ownerPhone as string)}`)
                }
                style={s.action}>
                <MaterialCommunityIcons
                  name="message-text-outline"
                  size={18}
                  color={Colors.gradient1}
                />
                <Text style={s.actionText}>Text</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        <View style={s.teamHeader}>
          <Text style={s.section}>Team · {people.length + 1}</Text>
          {onShift.length ? (
            <View style={s.shiftSummary}>
              <View style={s.liveDot} />
              <Text style={s.shiftSummaryText}>
                {onShift.length} on shift now
              </Text>
            </View>
          ) : null}
        </View>
        <View style={s.card}>
          <View style={s.row}>
            <View style={s.smallAvatar}>
              <Text style={s.smallAvatarText}>{initial(ownerName)}</Text>
            </View>
            <Text style={[s.rowName, s.grow]} numberOfLines={1}>
              {ownerName}
            </Text>
            <Text style={s.tag}>Owner</Text>
          </View>
          {loading ? (
            <ActivityIndicator color={Colors.gradient1} style={s.loader} />
          ) : null}
          {error ? <Text style={s.error}>{error}</Text> : null}
          {sorted.map(entry => {
            const shift = isOnShift(entry, now);
            const me = entry.uid === work.uid;
            return (
              <View key={entry.uid} style={[s.row, s.rowDivider]}>
                <View style={s.smallAvatar}>
                  <Text style={s.smallAvatarText}>{initial(entry.name)}</Text>
                  {shift ? <View style={s.avatarDot} /> : null}
                </View>
                <View style={s.grow}>
                  <Text style={s.rowName} numberOfLines={1}>
                    {entry.name}
                  </Text>
                  {shift ? (
                    <Text style={s.onShift}>
                      On shift since {clock(entry.onShiftSince as number)}
                    </Text>
                  ) : null}
                </View>
                {me ? <Text style={[s.tag, s.tagMe]}>You</Text> : null}
              </View>
            );
          })}
        </View>

        {contact && contact.services.length ? (
          <>
            <Text style={s.section}>Services</Text>
            <View style={[s.card, s.padded, s.chips]}>
              {contact.services.map(service => (
                <View key={service.id} style={s.chip}>
                  <MaterialCommunityIcons
                    name={service.icon}
                    size={15}
                    color={Colors.gradient1}
                  />
                  <Text style={s.chipText}>{service.name}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {contact && contact.packages.length ? (
          <>
            <Text style={s.section}>Packages · {contact.packages.length}</Text>
            <View style={s.card}>
              {contact.packages.map((pkg, index) => (
                <View
                  key={`${pkg.name}-${index}`}
                  style={[s.package, index > 0 && s.rowDivider]}>
                  <View style={s.packageTop}>
                    <MaterialCommunityIcons
                      name="package-variant"
                      size={18}
                      color={Colors.gradient1}
                    />
                    <Text style={[s.rowName, s.grow]} numberOfLines={2}>
                      {pkg.name}
                    </Text>
                    {pkg.price ? (
                      <Text style={s.price}>{pkg.price}</Text>
                    ) : null}
                  </View>
                  {pkg.details ? (
                    <ExpandableText
                      value={pkg.details}
                      lines={2}
                      limit={LONG_DETAILS}
                      style={s.packageDetails}
                    />
                  ) : null}
                </View>
              ))}
            </View>
          </>
        ) : null}

        {contact?.hasHours ? (
          <>
            <Text style={s.section}>Business hours</Text>
            <View style={s.card}>
              {contact.hours.map((day, index) => {
                const isToday = index === today;
                return (
                  <View
                    key={day.day}
                    style={[
                      s.hoursRow,
                      index > 0 && s.rowDivider,
                      isToday && s.todayRow,
                    ]}>
                    <Text
                      style={[s.dayName, isToday && s.todayText]}
                      numberOfLines={1}>
                      {day.label}
                      {isToday ? ' · Today' : ''}
                    </Text>
                    <Text
                      style={[
                        s.dayHours,
                        !day.hours && s.closed,
                        isToday && s.todayText,
                      ]}>
                      {day.hours ?? 'Closed'}
                    </Text>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        {images.length ? (
          <>
            <Text style={s.section}>Photos · {images.length}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.photos}>
              {images.map((uri, index) => (
                <TouchableOpacity
                  key={`${uri}-${index}`}
                  activeOpacity={0.85}
                  accessibilityLabel={`Photo ${index + 1}`}
                  onPress={() => setViewerIndex(index)}>
                  <CachedImage
                    source={{uri}}
                    resizeMode="cover"
                    style={s.photo}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        ) : null}

        {contact && !hasProfile ? (
          <View style={[s.card, s.padded, s.emptyProfile]}>
            <MaterialCommunityIcons
              name="storefront-outline"
              size={22}
              color={Colors.secondaryText}
            />
            <Text style={[s.sub, s.grow]}>
              Your manager hasn't added a business description, services,
              packages or hours yet.
            </Text>
          </View>
        ) : null}

        <Text style={s.footnote}>
          Your team sees names and who is on shift. Your hours stay between you
          and your manager.
        </Text>
      </ScrollView>
      <ImageView
        images={viewerImages}
        imageIndex={viewerIndex ?? 0}
        visible={viewerIndex !== null}
        onRequestClose={() => setViewerIndex(null)}
        swipeToCloseEnabled
        doubleTapToZoomEnabled
      />
    </SafeAreaView>
  );
};

export default EmployeeCompany;

const s = StyleSheet.create({
  safe: {flex: 1, backgroundColor: Colors.gray50},
  content: {padding: 16, gap: 10, paddingBottom: 32},
  heading: {
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(2.2),
    color: Colors.slateText,
    marginBottom: 4,
  },
  section: {
    marginTop: 8,
    marginLeft: 4,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(1.4),
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Colors.secondaryText,
  },
  card: {
    borderRadius: 18,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.lightBlueBorder,
    overflow: 'hidden',
  },
  company: {flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16},
  logo: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: Colors.gradient1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {fontFamily: Fonts.fontBold, fontSize: 26, color: Colors.white},
  grow: {flex: 1, minWidth: 0},
  business: {fontFamily: Fonts.semiBold, fontSize: 18, color: Colors.slateText},
  sub: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    color: Colors.secondaryText,
  },
  person: {flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16},
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.slate100,
  },
  avatarText: {
    fontFamily: Fonts.semiBold,
    fontSize: 19,
    color: Colors.gradient1,
  },
  name: {fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.slateText},
  actions: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: Colors.lightBlueBorder,
  },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  actionText: {
    fontFamily: Fonts.fontMedium,
    fontSize: 14.5,
    color: Colors.gradient1,
  },
  teamHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shiftSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    marginRight: 4,
  },
  shiftSummaryText: {
    fontFamily: Fonts.fontMedium,
    fontSize: 12.5,
    color: Colors.successText,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.success,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowDivider: {borderTopWidth: 1, borderTopColor: Colors.lightBlueBorder},
  smallAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallAvatarText: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.gradient1,
  },
  avatarDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.success,
    borderWidth: 2,
    borderColor: Colors.white,
  },
  rowName: {
    fontFamily: Fonts.fontMedium,
    fontSize: 15,
    color: Colors.slateText,
  },
  onShift: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    color: Colors.successText,
  },
  tag: {
    fontFamily: Fonts.fontMedium,
    fontSize: 11.5,
    color: Colors.secondaryText,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: Colors.slate100,
    overflow: 'hidden',
  },
  tagMe: {color: Colors.gradient1, backgroundColor: Colors.blueBg200},
  loader: {paddingVertical: 14},
  error: {
    padding: 14,
    fontFamily: Fonts.fontRegular,
    fontSize: 13,
    color: Colors.amberDarkText,
  },
  cover: {width: '100%', height: 150, backgroundColor: Colors.slate100},
  padded: {padding: 16},
  body: {
    fontFamily: Fonts.fontRegular,
    fontSize: 14.5,
    lineHeight: 21,
    color: Colors.slateText,
  },
  more: {
    marginTop: 6,
    fontFamily: Fonts.fontMedium,
    fontSize: 13.5,
    color: Colors.gradient1,
  },
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 14},
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: Colors.blueBg200,
  },
  chipText: {
    fontFamily: Fonts.fontMedium,
    fontSize: 13,
    color: Colors.gradient1,
  },
  package: {paddingHorizontal: 14, paddingVertical: 12, gap: 4},
  packageTop: {flexDirection: 'row', alignItems: 'center', gap: 10},
  price: {fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.gradient1},
  packageDetails: {
    marginLeft: 28,
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    lineHeight: 19,
    color: Colors.secondaryText,
  },
  hoursRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  todayRow: {backgroundColor: Colors.blueBg200},
  dayName: {
    flexShrink: 1,
    fontFamily: Fonts.fontRegular,
    fontSize: 14,
    color: Colors.slateText,
  },
  dayHours: {
    fontFamily: Fonts.fontMedium,
    fontSize: 14,
    color: Colors.slateText,
  },
  closed: {color: Colors.secondaryText, fontFamily: Fonts.fontRegular},
  todayText: {color: Colors.gradient1, fontFamily: Fonts.semiBold},
  photos: {gap: 10, paddingHorizontal: 2},
  photo: {
    width: 120,
    height: 120,
    borderRadius: 14,
    backgroundColor: Colors.slate100,
  },
  emptyProfile: {flexDirection: 'row', alignItems: 'center', gap: 12},
  footnote: {
    marginTop: 4,
    textAlign: 'center',
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    lineHeight: 18,
    color: Colors.secondaryText,
    paddingHorizontal: 12,
  },
});
