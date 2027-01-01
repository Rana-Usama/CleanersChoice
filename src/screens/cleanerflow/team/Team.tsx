import React from 'react';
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
import {useAppAlert} from '../../../components/AlertProvider';
import {useTeam} from '../../../hooks/useTeam';
import {
  formatInviteCode,
  inviteState,
  joinedWithOtherInvite,
} from '../../../types/team';
import type {CompanyInvite, CompanyMember} from '../../../types/team';
import {inviteExpiryLabel, shareInvite} from '../../../utils/teamInvite';
import {cachedDateFormatter} from '../../../utils/intlCache';

const joinedLabel = (time: number) =>
  `Joined ${cachedDateFormatter('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(time))}`;

const initial = (name: string) => name.trim().charAt(0).toUpperCase() || '?';

const Team = ({navigation}: any) => {
  const ownerId = auth().currentUser?.uid ?? null;
  const team = useTeam(ownerId);
  const {showAlert} = useAppAlert();
  const now = Date.now();
  const companyName = team.company?.name ?? 'our team';
  const addEmployee = () => navigation.navigate('AddEmployee');
  const empty =
    !team.loading &&
    !team.error &&
    !team.employees.length &&
    !team.invites.length;

  const confirmRemove = (member: CompanyMember) =>
    showAlert({
      title: `Remove ${member.name}?`,
      message: `${member.name} will no longer be able to clock in for ${companyName}. Their past hours stay in your records.`,
      variant: 'destructive',
      buttons: [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            await team.remove(member);
          },
        },
      ],
    });

  const confirmCancel = (invite: CompanyInvite) =>
    showAlert({
      title: 'Cancel this invite?',
      message: `Code ${formatInviteCode(
        invite.code,
      )} will stop working. You can add ${invite.name} again later.`,
      variant: 'confirm',
      buttons: [
        {text: 'Keep', style: 'cancel'},
        {
          text: 'Cancel invite',
          style: 'destructive',
          onPress: async () => {
            await team.cancel(invite);
          },
        },
      ],
    });

  return (
    <WorkRecordLayout
      flat
      title="Team"
      onBack={() => navigation.goBack()}
      actionIcon="account-plus"
      actionLabel="Add employee"
      onAction={addEmployee}>
      {team.loading ? (
        <View style={[s.card, t.center]}>
          <ActivityIndicator color={Colors.gradient1} />
        </View>
      ) : null}

      {team.error ? (
        <View style={[s.card, s.warnCard]}>
          <Text style={s.error}>{team.error}</Text>
        </View>
      ) : null}

      {empty ? (
        <View style={[s.card, t.emptyCard]}>
          <View style={t.emptyIcon}>
            <MaterialCommunityIcons
              name="account-group"
              size={30}
              color={Colors.gradient1}
            />
          </View>
          <Text style={[s.title, t.centerText]}>Build your team</Text>
          <Text style={[s.help, t.centerText]}>
            Add your employees. They sign in on their own phone and clock in and
            out — you see their hours here.
          </Text>
          <View style={t.steps}>
            {[
              'Add an employee to get an invite code',
              'Share the code — they sign up as Employee and enter it',
              'They clock in and out from their phone',
            ].map((step, index) => (
              <View key={step} style={t.step}>
                <View style={t.stepNumber}>
                  <Text style={t.stepNumberText}>{index + 1}</Text>
                </View>
                <Text style={[s.sml, s.grow]}>{step}</Text>
              </View>
            ))}
          </View>
          <WorkButton
            label="Add employee"
            icon="account-plus"
            onPress={addEmployee}
            style={t.fullButton}
          />
        </View>
      ) : null}

      {team.employees.length ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Team Hours"
          activeOpacity={0.85}
          onPress={() => navigation.navigate('TeamHours')}
          style={[s.card, t.hoursLink]}>
          <View style={t.hoursIcon}>
            <MaterialCommunityIcons
              name="clock-time-four-outline"
              size={20}
              color={Colors.gradient1}
            />
          </View>
          <View style={s.grow}>
            <Text style={s.navTitle}>Team Hours</Text>
            <Text style={s.sml}>Everyone's hours this week</Text>
          </View>
          <MaterialCommunityIcons
            name="chevron-right"
            size={20}
            color={Colors.gray400}
          />
        </TouchableOpacity>
      ) : null}

      {team.employees.length ? (
        <>
          <Text style={[s.eyebrow, t.sectionLabel]}>
            Employees · {team.employees.length}
          </Text>
          <View style={[s.card, s.cardFlush]}>
            {team.employees.map((member, index) => {
              const busy = team.busyKey === `remove:${member.uid}`;
              return (
                <View
                  key={member.uid}
                  style={[t.memberRow, index > 0 && t.rowDivider]}>
                  <View style={t.avatar}>
                    <Text style={t.avatarText}>{initial(member.name)}</Text>
                  </View>
                  <View style={s.grow}>
                    <Text style={s.navTitle} numberOfLines={1}>
                      {member.name}
                    </Text>
                    <Text style={s.sml}>{joinedLabel(member.joinedAt)}</Text>
                    {joinedWithOtherInvite(member.name, member.invitedAs) ? (
                      <View style={t.flagRow}>
                        <MaterialCommunityIcons
                          name="alert-circle-outline"
                          size={14}
                          color={Colors.amberDarkText}
                        />
                        <Text
                          style={[s.sml, s.warnText, s.grow]}
                          numberOfLines={2}>
                          Used the invite for {member.invitedAs}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  {busy ? (
                    <ActivityIndicator color={Colors.secondaryText} />
                  ) : (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${member.name}`}
                      disabled={!!team.busyKey}
                      onPress={() => confirmRemove(member)}
                      hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                      style={t.iconButton}>
                      <MaterialCommunityIcons
                        name="account-remove-outline"
                        size={20}
                        color={Colors.secondaryText}
                      />
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      {team.invites.length ? (
        <>
          <Text style={[s.eyebrow, t.sectionLabel]}>
            Invited · {team.invites.length}
          </Text>
          {team.invites.map(invite => {
            const expired = inviteState(invite, now) === 'expired';
            const busy = team.busyKey?.endsWith(`:${invite.code}`);
            // An email is shown as the lock line below, so only the phone goes here.
            const contact = invite.email
              ? invite.phone
              : invite.phone || invite.email;
            return (
              <View key={invite.code} style={[s.card, expired && s.warnCard]}>
                <View style={s.rowBetween}>
                  <Text style={[s.navTitle, s.grow]} numberOfLines={1}>
                    {invite.name}
                  </Text>
                  <View
                    style={[t.pill, expired ? t.pillExpired : t.pillPending]}>
                    <Text
                      style={[
                        t.pillText,
                        expired ? t.pillTextExpired : t.pillTextPending,
                      ]}>
                      {expired ? 'Expired' : 'Waiting to join'}
                    </Text>
                  </View>
                </View>
                <View style={t.codeBox}>
                  <Text
                    style={[t.code, expired && t.codeExpired]}
                    selectable
                    accessibilityLabel={`Invite code ${invite.code
                      .split('')
                      .join(' ')}`}>
                    {formatInviteCode(invite.code)}
                  </Text>
                </View>
                <Text style={[s.sml, expired && s.warnText]}>
                  {inviteExpiryLabel(invite, now)}
                  {contact ? ` · ${contact}` : ''}
                </Text>
                {invite.email ? (
                  <View style={t.flagRow}>
                    <MaterialCommunityIcons
                      name="lock-outline"
                      size={14}
                      color={Colors.secondaryText}
                    />
                    <Text style={[s.sml, s.grow]} numberOfLines={1}>
                      Only {invite.email} can use this code
                    </Text>
                  </View>
                ) : null}
                <View style={t.actions}>
                  {expired ? (
                    <WorkButton
                      label="New code"
                      icon="refresh"
                      variant="warn"
                      busy={team.busyKey === `resend:${invite.code}`}
                      disabled={!!team.busyKey}
                      onPress={() => {
                        team.resend(invite);
                      }}
                      style={t.action}
                    />
                  ) : (
                    <WorkButton
                      label="Share"
                      icon="share-variant"
                      disabled={!!busy}
                      onPress={() => {
                        shareInvite(invite, companyName);
                      }}
                      style={t.action}
                    />
                  )}
                  <WorkButton
                    label="Cancel"
                    variant="ghost"
                    accessibilityLabel={`Cancel invite for ${invite.name}`}
                    busy={team.busyKey === `cancel:${invite.code}`}
                    disabled={!!team.busyKey}
                    onPress={() => confirmCancel(invite)}
                    style={t.action}
                  />
                </View>
                {!expired ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!!team.busyKey}
                    onPress={() => {
                      team.resend(invite);
                    }}
                    style={s.footerLink}>
                    {team.busyKey === `resend:${invite.code}` ? (
                      <ActivityIndicator
                        size="small"
                        color={Colors.gradient1}
                      />
                    ) : (
                      <Text style={t.link}>Lost the code? Make a new one</Text>
                    )}
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
        </>
      ) : null}

      {!empty && !team.loading ? (
        <Text style={[s.sml, t.centerText, t.footnote]}>
          Each employee signs in on their own phone. Codes work once and last 7
          days.
        </Text>
      ) : null}
    </WorkRecordLayout>
  );
};

export default Team;

const t = StyleSheet.create({
  center: {alignItems: 'center', paddingVertical: 28},
  centerText: {textAlign: 'center'},
  emptyCard: {alignItems: 'center', paddingVertical: 24, gap: 12},
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  steps: {alignSelf: 'stretch', gap: 10, marginTop: 4},
  step: {flexDirection: 'row', alignItems: 'center', gap: 10},
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.gradient1,
  },
  fullButton: {alignSelf: 'stretch', marginTop: 6},
  hoursLink: {flexDirection: 'row', alignItems: 'center', gap: 12},
  hoursIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: {marginTop: 6, marginLeft: 4},
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  rowDivider: {borderTopWidth: 1, borderTopColor: Colors.lightBlueBorder},
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.gradient1,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.gray50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillPending: {
    backgroundColor: Colors.blueBg50,
    borderColor: Colors.blueTintBorder,
  },
  pillExpired: {backgroundColor: Colors.white, borderColor: Colors.amberBorder},
  pillText: {fontFamily: Fonts.semiBold, fontSize: 11.5},
  pillTextPending: {color: Colors.gradient1},
  pillTextExpired: {color: Colors.amberDarkText},
  codeBox: {
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.gradient2,
    backgroundColor: Colors.blueBg50,
  },
  code: {
    fontFamily: Fonts.fontBold,
    fontSize: 24,
    letterSpacing: 3,
    color: Colors.slateText,
    fontVariant: ['tabular-nums'],
  },
  codeExpired: {color: Colors.gray400, textDecorationLine: 'line-through'},
  actions: {flexDirection: 'row', gap: 10},
  flagRow: {flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2},
  action: {flex: 1, minHeight: 42},
  link: {fontFamily: Fonts.fontMedium, fontSize: 13, color: Colors.gradient1},
  footnote: {marginTop: 4, paddingHorizontal: 12},
});
