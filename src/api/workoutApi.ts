import { get, onValue, ref, set } from 'firebase/database';
import { DEFAULT_WORKOUT_PROGRAM } from '../data/workoutProgram';
import type { WorkoutDayType, WorkoutProgramDay, WorkoutSession } from '../types/models';
import { db } from './firebaseClient';

const PROGRAM_PATH = 'workout/program';
const SESSIONS_PATH = 'workout/sessions';

function cleanUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizeProgram(value: unknown): Record<WorkoutDayType, WorkoutProgramDay> {
  return {
    ...DEFAULT_WORKOUT_PROGRAM,
    ...(value && typeof value === 'object' ? value as Partial<Record<WorkoutDayType, WorkoutProgramDay>> : {})
  };
}

export async function ensureWorkoutProgramSeeded(): Promise<void> {
  const snap = await get(ref(db, `${PROGRAM_PATH}/push`));
  if (!snap.exists()) {
    await set(ref(db, PROGRAM_PATH), cleanUndefined(DEFAULT_WORKOUT_PROGRAM));
  }
}

export function subscribeWorkoutProgram(
  callback: (program: Record<WorkoutDayType, WorkoutProgramDay>) => void,
  onError: (error: Error) => void
): () => void {
  return onValue(ref(db, PROGRAM_PATH), snapshot => callback(normalizeProgram(snapshot.val())), onError);
}

export function subscribeWorkoutSessions(
  callback: (sessions: WorkoutSession[]) => void,
  onError: (error: Error) => void
): () => void {
  return onValue(ref(db, SESSIONS_PATH), snapshot => {
    const raw = snapshot.val() as Record<string, WorkoutSession> | null;
    const sessions = Object.values(raw || {}).sort((a, b) => b.date.localeCompare(a.date));
    callback(sessions);
  }, onError);
}

export function saveWorkoutSession(session: WorkoutSession): Promise<void> {
  return set(ref(db, `${SESSIONS_PATH}/${session.date}`), cleanUndefined(session));
}
