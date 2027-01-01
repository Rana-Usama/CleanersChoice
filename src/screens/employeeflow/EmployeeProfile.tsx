import React, {useRef, useState} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import {SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {useNavigation} from '@react-navigation/native';
import auth from '@react-native-firebase/auth';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../constants/Themes';
import {useWorkSessions} from '../../components/work/WorkSessionProvider';
import {WorkButton} from '../../components/work/WorkUI';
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

  const signOut = async () => {
    setBusy('signOut');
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
    setPassword('');
    setDeleteError('');
    setDeleteOpen(true);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteEmployeeAccount({password, companyId});
      setDeleteOpen(false);
      showToast({
        type: 'success',
        title: 'Account deleted',
        message: 'Your account has been permanently deleted.',
      });
      navigation.reset({index: 0, routes: [{name: 'OnBoarding'}]});
    } catch (error) {
      setDeleteError(
        error instanceof EmployeeAccountError ||
          error instanceof TeamServiceError
          ? error.message
          : 'Could not delete your account. Try again.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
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
            sub="Your hours go to this company"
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
            label="Sign out"
            busy={busy === 'signOut'}
            disabled={!!busy}
            onPress={signOut}
            chevron={false}
          />
          <View style={s.divider} />
          <Row
            icon="trash-can-outline"
            label="Delete account"
            tone="danger"
            disabled={!!busy}
            onPress={openDelete}
          />
        </View>
      </ScrollView>

      <Modal
        visible={deleteOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => !deleting && setDeleteOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.overlay}>
          <TouchableWithoutFeedback
            onPress={() => !deleting && setDeleteOpen(false)}>
            <View style={s.backdrop} />
          </TouchableWithoutFeedback>
          <View
            style={[s.sheet, {paddingBottom: Math.max(insets.bottom, 16) + 8}]}>
            <View style={s.handle} />
            <View style={s.sheetIcon}>
              <MaterialCommunityIcons
                name="trash-can-outline"
                size={26}
                color={Colors.red500}
              />
            </View>
            <Text style={s.sheetTitle}>Delete your account?</Text>
            <Text style={s.sheetBody}>
              This permanently deletes your CleanersChoice login and profile,
              and removes you from {companyName ?? 'your company'}. Hours you
              already worked stay with the company for their records. This can't
              be undone.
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
              label="Delete my account"
              busy={deleting}
              disabled={deleting || !password}
              onPress={confirmDelete}
            />
            <WorkButton
              variant="ghost"
              label="Cancel"
              disabled={deleting}
              onPress={() => setDeleteOpen(false)}
            />
          </View>
        </KeyboardAvoidingView>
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
    fontSize: 22,
    color: Colors.slateText,
    marginBottom: 4,
  },
  section: {
    marginTop: 8,
    marginLeft: 4,
    fontFamily: Fonts.semiBold,
    fontSize: 11.5,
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
  overlay: {flex: 1, justifyContent: 'flex-end'},
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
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
