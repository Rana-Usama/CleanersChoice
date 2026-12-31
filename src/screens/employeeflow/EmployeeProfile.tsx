import React, {useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useNavigation} from '@react-navigation/native';
import auth from '@react-native-firebase/auth';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import {Colors, Fonts} from '../../constants/Themes';
import {useWorkSessions} from '../../components/work/WorkSessionProvider';
import {useCompanyName} from '../../hooks/useCompanyName';
import {showToast} from '../../utils/ToastMessage';
import {signOutUser} from '../../utils/signOut';

/**
 * Employee profile. Phase 3 Step 6 adds Notifications, Leave company and
 * Delete account; this version covers who you are, your company and Sign out.
 */
const EmployeeProfile = () => {
  const navigation = useNavigation<any>();
  const work = useWorkSessions();
  const companyName = useCompanyName(work.user?.companyId);
  const [signingOut, setSigningOut] = useState(false);
  const name = String(work.user?.name || '').trim();
  const email = work.user?.email || auth().currentUser?.email || '';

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
    <SafeAreaView style={s.safe} edges={['top']}>
      <ScrollView contentContainerStyle={s.content}>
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
              <Text style={s.sub} numberOfLines={1}>
                {email}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={s.card}>
          <View style={s.row}>
            <MaterialCommunityIcons
              name="domain"
              size={20}
              color={Colors.gradient1}
            />
            <View style={s.grow}>
              <Text style={s.label}>Company</Text>
              <Text style={s.value} numberOfLines={1}>
                {companyName ?? '—'}
              </Text>
            </View>
          </View>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          disabled={signingOut}
          onPress={signOut}
          style={[s.card, s.row]}>
          <MaterialCommunityIcons
            name="logout"
            size={20}
            color={Colors.red500}
          />
          <Text style={[s.value, s.grow, s.danger]}>Sign out</Text>
          {signingOut ? (
            <ActivityIndicator size="small" color={Colors.red500} />
          ) : null}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

export default EmployeeProfile;

const s = StyleSheet.create({
  safe: {flex: 1, backgroundColor: Colors.gray50},
  content: {padding: 16, gap: 12},
  heading: {
    fontFamily: Fonts.semiBold,
    fontSize: 22,
    color: Colors.slateText,
    marginBottom: 4,
  },
  card: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.lightBlueBorder,
  },
  person: {flexDirection: 'row', alignItems: 'center', gap: 14},
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.blueBg200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: Fonts.semiBold,
    fontSize: 20,
    color: Colors.gradient1,
  },
  grow: {flex: 1, minWidth: 0},
  name: {fontFamily: Fonts.semiBold, fontSize: 17, color: Colors.slateText},
  sub: {
    fontFamily: Fonts.fontRegular,
    fontSize: 13.5,
    color: Colors.secondaryText,
  },
  row: {flexDirection: 'row', alignItems: 'center', gap: 12},
  label: {
    fontFamily: Fonts.fontRegular,
    fontSize: 12.5,
    color: Colors.secondaryText,
  },
  value: {fontFamily: Fonts.fontMedium, fontSize: 15, color: Colors.slateText},
  danger: {color: Colors.red500},
});
