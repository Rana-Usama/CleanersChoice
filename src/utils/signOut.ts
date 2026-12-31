import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import firestore, {deleteField} from '@react-native-firebase/firestore';
import {clearAdminCache} from '../services/adminService';

/**
 * Ends the session the same way for every role. Callers show their own toast
 * and reset navigation to SignIn afterwards.
 */
export const signOutUser = async (): Promise<void> => {
  const currentUser = auth().currentUser;
  if (currentUser) {
    // Must run while still signed in (rules need the uid). Best-effort:
    // an offline / failed write must not block the user from logging out.
    try {
      await firestore().collection('Users').doc(currentUser.uid).update({
        fcmToken: deleteField(),
      });
    } catch {
      // Ignored — continue logging out.
    }
  }
  await AsyncStorage.multiRemove(['email', 'password', 'role']);
  clearAdminCache();
  await AsyncStorage.setItem('logout', 'yes');
  // auth-state listeners (UnreadMessages, Messages, WorkSession) tear their
  // subscriptions down on this.
  if (auth().currentUser) {
    await auth().signOut();
  }
};
