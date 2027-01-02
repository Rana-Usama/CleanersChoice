import React, {useRef, useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {useNavigation} from '@react-navigation/native';
import auth from '@react-native-firebase/auth';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../constants/Themes';
import {useWorkSessions} from '../../components/work/WorkSessionProvider';
import {WorkButton} from '../../components/work/WorkUI';
import {BlurSheet} from '../../components/ui/BlurSheet';
import ModalWrapper from '../../components/ModalWrapper';
import CustomModal from '../../components/CustomModal';
import {FocusAwareStatusBar} from '../../components/ui/FocusAwareStatusBar';
import {useAppAlert} from '../../components/AlertProvider';
import {useCompanyName} from '../../hooks/useCompanyName';
import {
  createTeamRequestId,
  isRetryableTeamError,
  TeamServiceError,
} from '../../services/teamService';
import {
  deleteEmployeeAccount,
  EmployeeAccountError,
  leaveTeam,
} from '../../services/employeeAccountService';
import {showToast} from '../../utils/ToastMessage';
import {signOutUser} from '../../utils/signOut';
import { RFPercentage } from 'react-native-responsive-fontsize';

type RowProps = {
  icon: string;
  label: string;
  sub?: string;
  tone?: 'default' | 'warn' | 'danger';
  busy?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  chevron?: boolean;
};

const TONE = {
  default: {
    icon: Colors.gradient1,
    text: Colors.slateText,
    bg: Colors.blueBg200,
  },
  warn: {
    icon: Colors.amberDarkText,
    text: Colors.slateText,
    bg: Colors.amberBg50,
  },
  danger: {icon: Colors.red500, text: Colors.red500, bg: '#FEF2F2'},
};

const Row = ({
  icon,
  label,
  sub,
  tone = 'default',
  busy,
  disabled,
  onPress,
  chevron = true,
}: RowProps) => {
  const colors = TONE[tone];
  const content = (
    <>
      <View style={[s.rowIcon, {backgroundColor: colors.bg}]}>
        <MaterialCommunityIcons name={icon} size={19} color={colors.icon} />
      </View>
      <View style={s.grow}>
        <Text style={[s.rowLabel, {color: colors.text}]} numberOfLines={1}>
          {label}
        </Text>
        {sub ? (
          <Text style={s.rowSub} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {busy ? (
        <ActivityIndicator size="small" color={colors.icon} />
      ) : onPress && chevron ? (
        <MaterialCommunityIcons
          name="chevron-right"
          size={20}
          color={Colors.gray400}
        />
      ) : null}
    </>
  );
  return onPress ? (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={onPress}
      style={[s.row, disabled && s.rowDisabled]}>
      {content}
    </TouchableOpacity>
  ) : (
    <View style={s.row}>{content}</View>
  );
};

/** Employee profile: who you are, your company, notifications, leave, sign out, delete. */
const EmployeeProfile = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const work = useWorkSessions();
  const {showAlert} = useAppAlert();
  const companyId: string | null = work.user?.companyId ?? null;
  const companyName = useCompanyName(companyId);
  const name = String(work.user?.name || '').trim();
  const email = work.user?.email || auth().currentUser?.email || '';
  const clockedIn =
    work.current?.status === 'active' && work.current.cleanerId === work.uid;

  const [busy, setBusy] = useState<'signOut' | 'leave' | null>(null);
  const leaveRequest = useRef<string | null>(null);
  // Same confirmation pop-ups as the Cleaner/Customer Settings screen.
  const [confirm, setConfirm] = useState<'logout' | 'delete' | null>(null);
  // Fallback only: no saved password on this phone (or it is out of date).
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const clockOutFirst = (action: string) =>
    showAlert({
      title: 'Clock out first',
      message: `You're clocked in. Clock out on the Clock tab before you ${action}.`,
      variant: 'info',
    });

  const logOut = async () => {
    setBusy('signOut');
    try {
      await signOutUser();
      showToast({
        type: 'success',
        title: 'Logged Out',
        message: 'You have been logged out successfully.',
      });
      setConfirm(null);
      navigation.reset({index: 0, routes: [{name: 'SignIn'}]});
    } catch {
      showToast({
        type: 'error',
        title: 'Logout failed',
        message: 'Please try again.',
      });
    } finally {
      setBusy(null);
    }
  };

  const leave = async () => {
    leaveRequest.current = leaveRequest.current ?? createTeamRequestId();
    setBusy('leave');
    try {
      await leaveTeam(leaveRequest.current);
      leaveRequest.current = null;
      showToast({
        type: 'success',
        title: 'Left team',
        message: companyName
          ? `You left ${companyName}.`
          : 'You left your team.',
      });
      navigation.reset({
        index: 0,
        routes: [{name: 'JoinCompany', params: {left: true}}],
      });
    } catch (error) {
      if (!isRetryableTeamError(error)) {
        leaveRequest.current = null;
      }
      showToast({
        type: 'error',
        title: 'Could not leave',
        message:
          error instanceof TeamServiceError
            ? error.message
            : 'Please try again.',
      });
    } finally {
      setBusy(null);
    }
  };

  const confirmLeave = () => {
    if (clockedIn) {
      clockOutFirst('leave your company');
      return;
    }
    showAlert({
      title: `Leave ${companyName ?? 'your company'}?`,
      message:
        "You won't be able to clock in for them any more. Your past hours stay with the company. You can join another team with a new code.",
      variant: 'destructive',
      buttons: [
        {text: 'Stay', style: 'cancel'},
        {text: 'Leave', style: 'destructive', onPress: leave},
      ],
    });
  };

  const openDelete = () => {
    if (clockedIn) {
      clockOutFirst('delete your account');
      return;
    }
    setConfirm('delete');
  };

  /**
   * Like Settings: re-authenticates with the password saved at login. Only
   * when that is missing or out of date does it ask for the password.
   * Behind the scenes the employee also leaves the company first, so the
   * owner's team updates (employeeAccountService).
   */
  const deleteAccount = async (typedPassword?: string) => {
    const typed = typedPassword !== undefined;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteEmployeeAccount({password: typedPassword ?? '', companyId});
      setConfirm(null);
      setDeleteOpen(false);
      showToast({
        type: 'success',
        title: 'Account Deleted',
        message:
          'Your account and all associated data have been permanently removed.',
      });
      navigation.reset({index: 0, routes: [{name: 'OnBoarding'}]});
    } catch (error) {
      const code = error instanceof EmployeeAccountError ? error.code : '';
      const message =
        error instanceof EmployeeAccountError ||
        error instanceof TeamServiceError
          ? error.message
          : 'Could not delete your account. Try again.';
      if (typed) {
        setDeleteError(message);
      } else if (code === 'missing-password' || code === 'wrong-password') {
        setConfirm(null);
        setPassword('');
        setDeleteError(
          code === 'wrong-password'
            ? 'Your saved password is out of date. Enter your current password.'
            : '',
        );
        setDeleteOpen(true);
      } else {
        setConfirm(null);
        showToast({type: 'error', title: 'Delete Failed', message});
      }
    } finally {
      setDeleting(false);
    }
  };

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
        <Text style={s.heading}>Profile</Text>

        <View style={[s.card, s.person]}>
          <View style={s.avatar}>
            <Text style={s.avatarText}>
              {name.charAt(0).toUpperCase() || '?'}
            </Text>
          </View>
          <View style={s.grow}>
            <Text style={s.name} numberOfLines={1}>
              {name || 'Employee'}
            </Text>
            {email ? (
              <Text style={s.email} numberOfLines={1}>
                {email}
              </Text>
            ) : null}
          </View>
        </View>

        <Text style={s.section}>Company</Text>
        <View style={s.card}>
          <Row
            icon="domain"
            label={companyName ?? '—'}
            sub="Owner, team and contact details"
            disabled={!companyId}
            onPress={() => navigation.navigate('EmployeeCompany')}
          />
        </View>

        <Text style={s.section}>Settings</Text>
        <View style={s.card}>
          <Row
            icon="bell-outline"
            label="Notifications"
            sub="Clock reminders and updates about your hours"
            onPress={() => {
              Linking.openSettings().catch(() =>
                showToast({
                  type: 'error',
                  title: 'Notifications',
                  message: 'Open your phone Settings to change notifications.',
                }),
              );
            }}
          />
        </View>

        <Text style={s.section}>Account</Text>
        <View style={s.card}>
          {companyId ? (
            <>
              <Row
                icon="account-arrow-right-outline"
                label="Leave company"
                tone="warn"
                busy={busy === 'leave'}
                disabled={!!busy}
                onPress={confirmLeave}
              />
              <View style={s.divider} />
            </>
          ) : null}
          <Row
            icon="logout"
            label="Logout"
            busy={busy === 'signOut'}
            disabled={!!busy}
            onPress={() => setConfirm('logout')}
            chevron={false}
          />
          <View style={s.divider} />
          <Row
            icon="trash-can-outline"
            label="Delete Account"
            tone="danger"
            disabled={!!busy}
            onPress={openDelete}
          />
        </View>
      </ScrollView>

      <BlurSheet
        visible={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        dismissible={!deleting}
        sheetStyle={[
          s.sheet,
          {paddingBottom: Math.max(insets.bottom, 16) + 8},
        ]}>
        <View style={s.handle} />
        <View style={s.sheetIcon}>
          <MaterialCommunityIcons
            name="trash-can-outline"
            size={26}
            color={Colors.red500}
          />
        </View>
        <Text style={s.sheetTitle}>Confirm your password</Text>
        <Text style={s.sheetBody}>
          For your security, enter your password to permanently delete your
          account.
        </Text>
        <TextInput
          accessibilityLabel="Password"
          value={password}
          onChangeText={text => {
            setPassword(text);
            setDeleteError('');
          }}
          editable={!deleting}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Enter your password to confirm"
          placeholderTextColor={Colors.gray400}
          style={[s.input, !!deleteError && s.inputError]}
        />
        {deleteError ? <Text style={s.error}>{deleteError}</Text> : null}
        <WorkButton
          variant="danger"
          label="Delete Account"
          busy={deleting}
          disabled={deleting || !password}
          onPress={() => deleteAccount(password)}
        />
        <WorkButton
          variant="ghost"
          label="Cancel"
          disabled={deleting}
          onPress={() => setDeleteOpen(false)}
        />
      </BlurSheet>

      {/*
        The same ModalWrapper + CustomModal pop-ups as Settings. Inside a
        Modal so they also cover the tab bar (no tab switch mid-delete).
      */}
      <Modal
        visible={confirm !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          if (!deleting && busy !== 'signOut') {
            setConfirm(null);
          }
        }}>
        <ModalWrapper visible={confirm === 'logout'} blurAmount={10}>
          <CustomModal
            title="Logout"
            subTitle="Are you sure you want to log out from your account?"
            onPress={() => busy !== 'signOut' && setConfirm(null)}
            onPress2={logOut}
            loader={busy === 'signOut'}
            buttonTitle="Logout"
          />
        </ModalWrapper>
        <ModalWrapper visible={confirm === 'delete'} blurAmount={10}>
          <CustomModal
            title="Delete Account"
            subTitle={`Are you sure you want to permanently delete your account? You'll be removed from ${
              companyName ?? 'your company'
            }. Hours you already worked stay with the company.`}
            onPress={() => !deleting && setConfirm(null)}
            onPress2={() => deleteAccount()}
            loader={deleting}
            buttonTitle="Delete"
          />
        </ModalWrapper>
      </Modal>
    </SafeAreaView>
  );
};

export default EmployeeProfile;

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
  person: {flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16},
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: Fonts.semiBold,
    fontSize: 22,
    color: Colors.gradient1,
  },
  grow: {flex: 1, minWidth: 0},
  name: {fontFamily: Fonts.semiBold, fontSize: 18, color: Colors.slateText},
  email: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    color: Colors.secondaryText,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowDisabled: {opacity: 0.5},
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {fontFamily: Fonts.fontMedium, fontSize: 15},
  rowSub: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  divider: {height: 1, backgroundColor: Colors.lightBlueBorder, marginLeft: 62},
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.gray300,
    marginBottom: 6,
  },
  sheetIcon: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    textAlign: 'center',
    fontFamily: Fonts.semiBold,
    fontSize: 18,
    color: Colors.slateText,
  },
  sheetBody: {
    textAlign: 'center',
    fontFamily: Fonts.fontRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Colors.secondaryText,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontFamily: Fonts.fontRegular,
    fontSize: 15,
    color: Colors.slateText,
    backgroundColor: Colors.white,
    marginTop: 4,
  },
  inputError: {borderColor: Colors.red500},
  error: {fontFamily: Fonts.fontRegular, fontSize: 13, color: '#B91C1C'},
});
