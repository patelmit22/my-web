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
  return db.ref(`homeDesk/${uid}`);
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
  const ref = db.ref(`homeDesk/${uid}`);
  const listener = ref.on('value', snap => callback(normalizeHomeDesk(snap.val())), error => onError(error));
  return () => ref.off('value', listener);
}

export function saveHabitName(id: string, name: string): Promise<void> {
  const habit = deskRef().child('habits');
  return habit.transaction((current: unknown) => {
    const list = Array.isArray(current) && current.length ? current : DEFAULT_HABITS;
    return list.map(item => item && typeof item === 'object' && (item as { id?: string }).id === id
      ? { ...(item as object), name: name.slice(0, 24) }
      : item);
  }).then(() => undefined);
}

export function saveHabitCheck(date: string, id: string, level: number): Promise<void> {
  const dots = Math.max(0, Math.min(7, Math.round(level)));
  return deskRef().child(`checks/${date}/${id}`).set(dots);
}

export function saveMood(date: string, mood: MoodId): Promise<void> {
  if (!isMoodId(mood)) return Promise.resolve();
  return deskRef().child(`moods/${date}`).set(mood);
}

export function saveCountdown(countdown: DeskCountdown): Promise<void> {
  return deskRef().child('countdown').set(countdown);
}

export function saveGoal(date: string, goal: DeskGoal): Promise<void> {
  return deskRef().child(`goals/${date}`).set(goal);
}

export function saveGratitude(date: string, text: string): Promise<void> {
  return deskRef().child(`gratitude/${date}`).set(text.slice(0, 200));
}

export function saveShelf(field: 'reading' | 'listening', text: string): Promise<void> {
  return deskRef().child(field).set(text.slice(0, 80));
}
