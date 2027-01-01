import AsyncStorage from '@react-native-async-storage/async-storage';
import auth, {EmailAuthProvider} from '@react-native-firebase/auth';
import type {FirebaseAuthTypes} from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import {
  createTeamRequestId,
  leaveCompany,
  TeamServiceError,
} from './teamService';
import {
  markSelfLeave,
  resumeEmployeeGuard,
  suspendEmployeeGuard,
} from '../utils/employeeRoute';

export class EmployeeAccountError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'EmployeeAccountError';
  }
}

/** Leave the current company. Pass the same requestId when retrying. */
export const leaveTeam = async (requestId: string): Promise<void> => {
  markSelfLeave();
  await leaveCompany(requestId);
};

const reauthError = (error: any) => {
  const code = error?.code;
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return new EmployeeAccountError(
      'wrong-password',
      'That password is not right.',
    );
  }
  if (code === 'auth/too-many-requests') {
    return new EmployeeAccountError(
      'too-many-requests',
      'Too many attempts. Wait a moment and try again.',
    );
  }
  if (code === 'auth/network-request-failed') {
    return new EmployeeAccountError(
      'network',
      'No connection. Reconnect and try again.',
    );
  }
  return new EmployeeAccountError(
    'unknown',
    'Could not confirm your password. Try again.',
  );
};

/**
 * Permanently deletes an employee account (Apple requires in-app deletion).
 *
 *  1. Re-authenticate (Firebase needs a recent sign-in to delete).
 *  2. Leave the company on the server, so the owner's team list updates.
 *     Past work records stay with the company: they are the owner's records.
 *  3. Delete the Users profile, then the Firebase sign-in.
 */
export const deleteEmployeeAccount = async (input: {
  password: string;
  companyId?: string | null;
}): Promise<void> => {
  const user = auth().currentUser;
  if (!user?.email) {
    throw new EmployeeAccountError('unauthenticated', 'Please sign in again.');
  }
  const password =
    input.password || (await AsyncStorage.getItem('password')) || '';
  if (!password) {
    throw new EmployeeAccountError(
      'missing-password',
      'Enter your password to continue.',
    );
  }
  try {
    await user.reauthenticateWithCredential(
      EmailAuthProvider.credential(user.email, password),
    );
  } catch (error) {
    throw reauthError(error);
  }
  suspendEmployeeGuard();
  try {
    await removeAccount(user, input.companyId);
  } catch (error) {
    resumeEmployeeGuard();
    throw error;
  }
  await AsyncStorage.multiRemove(['email', 'password', 'role']);
};

const removeAccount = async (
  user: FirebaseAuthTypes.User,
  companyId?: string | null,
) => {
  if (companyId) {
    try {
      await leaveTeam(createTeamRequestId());
    } catch (error) {
      // Already out of the company is fine; anything else stops the delete.
      if (
        !(
          error instanceof TeamServiceError &&
          error.code === 'failed-precondition'
        )
      ) {
        throw error;
      }
    }
  }
  await firestore().collection('Users').doc(user.uid).delete();
  await user.delete();
};
