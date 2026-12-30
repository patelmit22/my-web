import { child, onValue, ref, runTransaction, set } from 'firebase/database';
import { auth, db } from './firebaseClient';
import {
  DEFAULT_HABITS,
  emptyHomeDesk,
  isMoodId,
  normalizeHomeDesk,
  type DeskCountdown,
  type DeskGoal,
  type HomeDeskData,
  type MoodId
} from '../utils/homeDesk';

function deskRef() {
  const uid = auth.currentUser?.uid || '';
  if (!/^[A-Za-z0-9]{8,128}$/.test(uid)) throw new Error('sign in required');
  return ref(db, `homeDesk/${uid}`);
}

export function subscribeHomeDesk(
  callback: (desk: HomeDeskData) => void,
  onError: (error: Error) => void
): () => void {
  const uid = auth.currentUser?.uid || '';
  if (!/^[A-Za-z0-9]{8,128}$/.test(uid)) {
    callback(emptyHomeDesk());
    return () => undefined;
  }
  return onValue(ref(db, `homeDesk/${uid}`), snap => callback(normalizeHomeDesk(snap.val())), error => onError(error));
}

export function saveHabitName(id: string, name: string): Promise<void> {
  return runTransaction(child(deskRef(), 'habits'), (current: unknown) => {
    const list = Array.isArray(current) && current.length ? current : DEFAULT_HABITS;
    return list.map(item => item && typeof item === 'object' && (item as { id?: string }).id === id
      ? { ...(item as object), name: name.slice(0, 24) }
      : item);
  }).then(() => undefined);
}

export function saveHabitCheck(date: string, id: string, level: number): Promise<void> {
  const dots = Math.max(0, Math.min(7, Math.round(level)));
  return set(child(deskRef(), `checks/${date}/${id}`), dots);
}

export function saveMood(date: string, mood: MoodId): Promise<void> {
  if (!isMoodId(mood)) return Promise.resolve();
  return set(child(deskRef(), `moods/${date}`), mood);
}

export function saveCountdown(countdown: DeskCountdown): Promise<void> {
  return set(child(deskRef(), 'countdown'), countdown);
}

export function saveGoal(date: string, goal: DeskGoal): Promise<void> {
  return set(child(deskRef(), `goals/${date}`), goal);
}

export function saveGratitude(date: string, text: string): Promise<void> {
  return set(child(deskRef(), `gratitude/${date}`), text.slice(0, 200));
}

export function saveShelf(field: 'reading' | 'listening', text: string): Promise<void> {
  return set(child(deskRef(), field), text.slice(0, 80));
}
