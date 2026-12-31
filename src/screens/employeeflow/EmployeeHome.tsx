import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {RFPercentage} from 'react-native-responsive-fontsize';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import {Colors, Fonts, Icons} from '../../constants/Themes';
import {TEAM_COLLECTIONS} from '../../types/team';
import {showToast} from '../../utils/ToastMessage';
import {signOutUser} from '../../utils/signOut';
import {useExitAppOnBack} from '../../utils/ExitApp';

/**
 * Phase 2 placeholder: confirms the employee joined. Phase 3 replaces the body
 * with the Clock screen (Clock · My Hours · Profile tabs).
 */
const EmployeeHome = ({navigation}: any) => {
  useExitAppOnBack();
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const uid = auth().currentUser?.uid;
    if (!uid) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const user = await firestore().collection('Users').doc(uid).get();
        const companyId = user.data()?.companyId;
        if (!companyId) {
          return;
        }
        const company = await firestore()
          .collection(TEAM_COLLECTIONS.companies)
          .doc(companyId)
          .get();
        if (!cancelled) {
          setCompanyName(company.data()?.name ?? null);
        }
      } catch (error) {
        console.log('[EmployeeHome] company load failed', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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
    <SafeAreaView style={styles.safeArea}>
      <StatusBar
        barStyle="dark-content"
        translucent
        backgroundColor="transparent"
      />
      <View style={styles.center}>
        <View style={styles.badge}>
          <Image
            source={Icons.employee}
            style={styles.badgeIcon}
            resizeMode="contain"
          />
        </View>
        <Text style={styles.title}>You're on the team</Text>
        <Text style={styles.body}>
          {companyName
            ? `You've joined ${companyName}.`
            : "You've joined your company."}
          {'\n'}The time clock is coming next.
        </Text>
      </View>
      <TouchableOpacity
        onPress={signOut}
        disabled={signingOut}
        style={styles.signOut}>
        {signingOut ? (
          <ActivityIndicator size="small" color={Colors.gradient1} />
        ) : (
          <Text style={styles.signOutText}>Sign out</Text>
        )}
      </TouchableOpacity>
    </SafeAreaView>
  );
};

export default EmployeeHome;

const styles = StyleSheet.create({
  safeArea: {flex: 1, backgroundColor: Colors.background},
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: RFPercentage(3),
  },
  badge: {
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
    color: Colors.primaryText,
    fontFamily: Fonts.semiBold,
    fontSize: RFPercentage(2.6),
  },
  body: {
    marginTop: RFPercentage(1),
    textAlign: 'center',
    color: Colors.secondaryText,
    fontFamily: Fonts.fontRegular,
    fontSize: RFPercentage(1.85),
    lineHeight: RFPercentage(2.8),
  },
  signOut: {
    alignSelf: 'center',
    padding: RFPercentage(2),
    marginBottom: RFPercentage(2),
  },
  signOutText: {
    color: Colors.gradient1,
    fontFamily: Fonts.fontMedium,
    fontSize: RFPercentage(1.9),
  },
});
