import type { User } from 'firebase/auth';
import {
  browserLocalPersistence,
  onAuthStateChanged,
  sendPasswordResetEmail as fbSendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as fbSignOut
} from 'firebase/auth';
import type { CurrentUser } from '../types/models';
import { ownerDisplay, ownerEmail } from '../config/firebase';
import { auth } from './firebaseClient';
import { getHerConfig } from './databaseApi';

export async function configureAuthPersistence(): Promise<void> {
  await setPersistence(auth, browserLocalPersistence);
}

export async function signIn(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email, password);
}

export const passwordResetSentMessage = 'If an account exists for that email, a reset link is on its way.';

export async function sendPasswordResetEmail(email: string): Promise<void> {
  await fbSendPasswordResetEmail(auth, email);
}

export function passwordResetFailureMessage(error: unknown): string | null {
  const code = authErrorCode(error);
  if (code === 'auth/user-not-found') return null;
  if (code === 'auth/too-many-requests') return 'Too many attempts. Wait a little and try again.';
  if (code === 'auth/network-request-failed' || isNetworkFailure(error)) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  return 'Could not send a reset email. Try again in a moment.';
}

export async function signOut(): Promise<void> {
  await fbSignOut(auth);
}

export function onAuthChanged(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export const notAuthorizedMessage = 'This account isn\'t set up for this app. Ask the owner to add your email in Settings.';

/**
 * Any email with a Firebase Authentication account can sign in, but only the
 * owner and the one email configured in Settings as "her access" should get
 * into the app. Anything else — including an email that used to be "her"
 * before access was removed — must be rejected rather than silently given
 * the "her" role, which is what used to happen here.
 */
export async function resolveCurrentUser(email: string): Promise<CurrentUser> {
  const normalized = email.toLowerCase();
  if (normalized === ownerEmail) {
    return { email: normalized, role: 'me', display: ownerDisplay };
  }

  const her = await getHerConfig();
  if (her?.email && her.email.toLowerCase() === normalized) {
    return { email: normalized, role: 'her', display: her.display || 'Her' };
  }

  throw new Error('not-authorized');
}

function authErrorCode(error: unknown): string {
  return typeof error === 'object' && error && 'code' in error ? String((error as { code: string }).code) : '';
}

function isNetworkFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return message.includes('network') || message.includes('failed to fetch') || message.includes('offline') || message.includes('load failed');
}

export function cleanAuthError(error: unknown): string {
  const code = authErrorCode(error);
  if (code === 'auth/user-not-found') return 'no Firebase user exists for this email';
  if (code === 'auth/wrong-password' || code === 'auth/invalid-login-credentials') return 'email or password is wrong';
  if (code === 'auth/too-many-requests') return 'too many tries — wait a little and try again';
  if (code === 'auth/operation-not-allowed') return 'enable Email/Password sign-in in Firebase Authentication';
  return error instanceof Error ? error.message : 'sign-in failed';
}
