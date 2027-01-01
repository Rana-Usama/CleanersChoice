import React, {useCallback, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {KeyboardAwareScrollView} from 'react-native-keyboard-aware-scroll-view';
import {RFPercentage} from 'react-native-responsive-fontsize';
import auth from '@react-native-firebase/auth';
import {Colors, Fonts, Icons} from '../../constants/Themes';
import GradientButton from '../../components/GradientButton';
import {useJoinCompany} from '../../hooks/useJoinCompany';
import {formatInviteCode} from '../../types/team';
import {cachedDateFormatter} from '../../utils/intlCache';
import {showToast} from '../../utils/ToastMessage';
import {signOutUser} from '../../utils/signOut';
import {useExitAppOnBack} from '../../utils/ExitApp';
import {useBottomSafePadding} from '../../hooks/useBottomSafePadding';

const expiryText = (expiresAt: number) =>
  cachedDateFormatter('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(expiresAt));

/** Shows "K7PM-4XQ2" while typing; the hook stores the bare 8 characters. */
const displayCode = (code: string) =>
  code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;

const JoinCompany = ({navigation, route}: any) => {
  // Set when the owner removed this employee while the app was open.
  const removed = route?.params?.removed === true;
  // Set when the employee tapped Leave company on their Profile.
  const left = route?.params?.left === true;
  useExitAppOnBack();
  const {paddingBottom} = useBottomSafePadding(RFPercentage(3));
  const [signingOut, setSigningOut] = useState(false);
  const onJoined = useCallback(() => {
    navigation.reset({index: 0, routes: [{name: 'EmployeeHome'}]});
  }, [navigation]);
  const join = useJoinCompany(onJoined);
  const email = auth().currentUser?.email;

  const signOut = async () => {
    setSigningOut(true);
    try {
      await signOutUser();
      navigation.reset({index: 0, routes: [{name: 'SignIn'}]});
    } catch {
      showToast({
        type: 'error',
        title: 'Sign out failed',
        message: 'Please try again.',
      });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar
        barStyle="dark-content"
        translucent
        backgroundColor="transparent"
      />
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        enableOnAndroid
        extraHeight={Platform.OS === 'ios' ? 80 : 32}
        contentContainerStyle={[styles.content, {paddingBottom}]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <TouchableOpacity
            onPress={signOut}
            disabled={signingOut || join.busy}
            hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
            accessibilityRole="button">
            {signingOut ? (
              <ActivityIndicator size="small" color={Colors.gradient1} />
            ) : (
              <Text style={styles.signOut}>Sign out</Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.badge}>
          <Image
            source={Icons.employee}
            style={styles.badgeIcon}
            resizeMode="contain"
          />
        </View>
        <Text style={styles.title}>Join your team</Text>
        <Text style={styles.subtitle}>
          {join.step === 'enter'
            ? 'Enter the code your manager sent you. It looks like K7PM-4XQ2.'
            : 'Check this is the right company before you join.'}
        </Text>

        {left && join.step === 'enter' ? (
          <View style={styles.leftNotice} accessibilityRole="alert">
            <Text style={styles.leftTitle}>You left your team</Text>
            <Text style={styles.leftText}>
              Your past hours stay with your old company. Enter a new code to
              join another team.
            </Text>
          </View>
        ) : null}

        {removed && !left && join.step === 'enter' ? (
          <View style={styles.notice} accessibilityRole="alert">
            <Text style={styles.noticeTitle}>
              You were removed from your team
            </Text>
            <Text style={styles.noticeText}>
              Your past hours are kept. Ask your manager for a new code to join
              again.
            </Text>
          </View>
        ) : null}

        {join.step === 'enter' || !join.preview ? (
          <View style={styles.section}>
            <Text style={styles.label}>Invite code</Text>
            <TextInput
              value={displayCode(join.code)}
              onChangeText={join.setCode}
              onSubmitEditing={() => join.canCheck && join.check()}
              placeholder="XXXX-XXXX"
              placeholderTextColor={Colors.placeholderColor}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              spellCheck={false}
              maxLength={9}
              returnKeyType="go"
              editable={!join.busy}
              accessibilityLabel="Invite code"
              style={[
                styles.codeInput,
                join.error ? styles.codeInputError : null,
              ]}
            />
            {join.error ? <Text style={styles.error}>{join.error}</Text> : null}
            <GradientButton
              title="Continue"
              onPress={join.check}
              loading={join.busy}
              disabled={!join.canCheck}
              style={[
                styles.button,
                !join.canCheck && !join.busy && styles.buttonDisabled,
              ]}
              textStyle={styles.buttonText}
            />
            <View style={styles.hint}>
              <Text style={styles.hintTitle}>No code yet?</Text>
              <Text style={styles.hintText}>
                Ask your manager to add you from the Team screen in their
                CleanersChoice app. Codes work once and last 7 days.
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.section}>
            <View style={styles.companyCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {join.preview.companyName.trim().charAt(0).toUpperCase()}
                </Text>
              </View>
              <Text style={styles.joiningLabel}>You're joining</Text>
              <Text style={styles.companyName} numberOfLines={2}>
                {join.preview.companyName}
              </Text>
              <View style={styles.divider} />
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Invited as</Text>
                <Text style={styles.detailValue} numberOfLines={1}>
                  {join.preview.inviteName}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Code</Text>
                <Text style={styles.detailValue}>
                  {formatInviteCode(join.code)}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Expires</Text>
                <Text style={styles.detailValue}>
                  {expiryText(join.preview.expiresAt)}
                </Text>
              </View>
            </View>
            {join.error ? <Text style={styles.error}>{join.error}</Text> : null}
            <GradientButton
              title="Join team"
              onPress={join.join}
              loading={join.busy}
              disabled={join.busy}
              style={styles.button}
              textStyle={styles.buttonText}
            />
            <TouchableOpacity
              onPress={join.changeCode}
              disabled={join.busy}
              style={styles.secondary}
              accessibilityRole="button">
              <Text style={styles.secondaryText}>Use a different code</Text>
            </TouchableOpacity>
          </View>
        )}

        {email ? <Text style={styles.footer}>Signed in as {email}</Text> : null}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
};

export default JoinCompany;

const styles = StyleSheet.create({
  safeArea: {flex: 1, backgroundColor: Colors.background},
  content: {flexGrow: 1, paddingHorizontal: RFPercentage(2.5)},
  topRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingTop: RFPercentage(1.5),
    minHeight: RFPercentage(4),
  },
  signOut: {
    color: Colors.gradient1,
    fontFamily: Fonts.fontMedium,
    fontSize: RFPercentage(1.8),
  },
  badge: {
    alignSelf: 'center',
    marginTop: RFPercentage(3),
    width: RFPercentage(9),
    height: RFPercentage(9),
    borderRadius: RFPercentage(4.5),
    backgroundColor: Colors.successBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeIcon: {width: RFPercentage(5.5), height: RFPercentage(5.5)},
  title: {
    marginTop: RFPercentage(2),
    textAlign: 'center',
    color: Colors.primaryText,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(2.8),
  },
  subtitle: {
    marginTop: RFPercentage(0.8),
    textAlign: 'center',
    color: Colors.secondaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.8),
    lineHeight: RFPercentage(2.7),
    paddingHorizontal: RFPercentage(1),
  },
  section: {marginTop: RFPercentage(4)},
  notice: {
    marginTop: RFPercentage(3),
    padding: RFPercentage(1.8),
    borderRadius: RFPercentage(1.6),
    backgroundColor: Colors.amberBg50,
    borderWidth: 1,
    borderColor: Colors.amberBorder,
  },
  leftNotice: {
    marginTop: RFPercentage(3),
    padding: RFPercentage(1.8),
    borderRadius: RFPercentage(1.6),
    backgroundColor: Colors.blueBg50,
    borderWidth: 1,
    borderColor: Colors.lavenderBorder,
  },
  leftTitle: {
    color: Colors.primaryText,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(1.75),
  },
  leftText: {
    marginTop: RFPercentage(0.4),
    color: Colors.secondaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.65),
    lineHeight: RFPercentage(2.4),
  },
  noticeTitle: {
    color: Colors.amberDarkText,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(1.75),
  },
  noticeText: {
    marginTop: RFPercentage(0.4),
    color: Colors.amberDarkText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.65),
    lineHeight: RFPercentage(2.4),
  },
  label: {
    color: Colors.primaryText,
    fontFamily: Fonts.fontMedium,
    fontSize: RFPercentage(1.8),
    marginBottom: RFPercentage(1),
  },
  codeInput: {
    height: RFPercentage(7.5),
    borderRadius: RFPercentage(1.6),
    borderWidth: 1.4,
    borderColor: Colors.inputBorder,
    backgroundColor: Colors.inputBg,
    textAlign: 'center',
    color: Colors.primaryText,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(3),
    letterSpacing: RFPercentage(0.5),
    paddingVertical: 0,
  },
  codeInputError: {borderColor: Colors.error},
  error: {
    marginTop: RFPercentage(1),
    color: Colors.error,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.65),
    textAlign: 'center',
  },
  button: {
    marginTop: RFPercentage(3),
    width: '100%',
    height: RFPercentage(6.5),
  },
  buttonDisabled: {opacity: 0.5},
  buttonText: {fontFamily: Fonts.semiBold, fontSize: RFPercentage(2)},
  hint: {
    marginTop: RFPercentage(3),
    padding: RFPercentage(2),
    borderRadius: RFPercentage(1.6),
    backgroundColor: Colors.blueBg50,
    borderWidth: 1,
    borderColor: Colors.blueTintBorder,
  },
  hintTitle: {
    color: Colors.primaryText,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(1.75),
  },
  hintText: {
    marginTop: RFPercentage(0.5),
    color: Colors.secondaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.65),
    lineHeight: RFPercentage(2.4),
  },
  companyCard: {
    alignItems: 'center',
    padding: RFPercentage(2.5),
    borderRadius: RFPercentage(2),
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  avatar: {
    width: RFPercentage(7),
    height: RFPercentage(7),
    borderRadius: RFPercentage(3.5),
    backgroundColor: Colors.blueBg100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: Colors.gradient1,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(3),
  },
  joiningLabel: {
    marginTop: RFPercentage(1.5),
    color: Colors.secondaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.7),
  },
  companyName: {
    marginTop: RFPercentage(0.3),
    textAlign: 'center',
    color: Colors.primaryText,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(2.5),
  },
  divider: {
    alignSelf: 'stretch',
    height: 1,
    backgroundColor: Colors.cardBorder,
    marginVertical: RFPercentage(2),
  },
  detailRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: RFPercentage(0.6),
  },
  detailLabel: {
    color: Colors.secondaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.75),
  },
  detailValue: {
    flexShrink: 1,
    marginLeft: RFPercentage(2),
    color: Colors.primaryText,
    fontFamily: Fonts.fontMedium,
    fontSize: RFPercentage(1.75),
  },
  secondary: {
    alignSelf: 'center',
    marginTop: RFPercentage(2),
    padding: RFPercentage(1),
  },
  secondaryText: {
    color: Colors.gradient1,
    fontFamily: Fonts.fontMedium,
    fontSize: RFPercentage(1.85),
  },
  footer: {
    marginTop: 'auto',
    paddingTop: RFPercentage(4),
    textAlign: 'center',
    color: Colors.textMuted,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.6),
  },
});
