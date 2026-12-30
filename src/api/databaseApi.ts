import { child, get, onValue, ref, remove, runTransaction, set, update } from 'firebase/database';
import type { WeeklyActivity } from '../types/models';
import { omitUndefined } from '../utils/omitUndefined';
import { weekKeyForDate } from '../utils/qotdDates';
import type { AtlasEntry, AtlasPinConfig, FunPack, Game, HerConfig, NextVisit, QotdAnswer, QotdCategory, QotdDay, TimezoneConfig, Transaction, UserRole, WorkTask } from '../types/models';
import { db } from './firebaseClient';

export type DataPath = 'entries' | 'txns' | 'tasks' | 'games' | 'funPacks' | 'qotd';
export type DataMap = {
  entries: AtlasEntry;
  txns: Transaction;
  tasks: WorkTask;
  games: Game;
  funPacks: FunPack;
  qotd: QotdDay;
};

export function subscribeList<TPath extends DataPath>(
  path: TPath,
  callback: (items: DataMap[TPath][]) => void,
  onError: (error: Error) => void
): () => void {
  return onValue(
    ref(db, path),
    snap => {
      const items: DataMap[TPath][] = [];
      snap.forEach(childSnap => {
        items.push(childSnap.val());
      });
      callback(items);
    },
    error => onError(error)
  );
}

export function saveEntry(entry: AtlasEntry): Promise<void> {
  return set(ref(db, `entries/${entry.id}`), entry);
}

export function deleteEntry(id: number | string): Promise<void> {
  return remove(ref(db, `entries/${id}`));
}

export function saveTransaction(transaction: Transaction): Promise<void> {
  return set(ref(db, `txns/${transaction.id}`), omitUndefined(transaction));
}

export function saveTransactions(transactions: Transaction[]): Promise<void> {
  const updates: Record<string, unknown> = {};
  transactions.forEach(transaction => {
    updates[`txns/${transaction.id}`] = omitUndefined(transaction);
  });
  return update(ref(db), updates);
}

export function deleteTransaction(id: string): Promise<void> {
  return remove(ref(db, `txns/${id}`));
}

export function saveTask(task: WorkTask): Promise<void> {
  return set(ref(db, `tasks/${task.id}`), task);
}

export function updateTaskColumn(id: string, col: WorkTask['col']): Promise<void> {
  return set(ref(db, `tasks/${id}/col`), col);
}

export function deleteTask(id: string): Promise<void> {
  return remove(ref(db, `tasks/${id}`));
}

export async function saveGame(game: Game, existingGames: Game[]): Promise<void> {
  // `set()` replaces the whole record and throws if any value is undefined
  // (for example coverThumb on a game with no thumbnail). Write defined fields
  // only, so a missing optional is skipped and an existing cover stays put.
  const saved = omitUndefined(game);
  const updates: Record<string, unknown> = {};
  if (saved.now) {
    existingGames.filter(other => other.now && other.id !== saved.id).forEach(other => {
      updates[`games/${other.id}/now`] = false;
    });
  }
  Object.entries(saved).forEach(([key, value]) => {
    updates[`games/${saved.id}/${key}`] = value;
  });
  await update(ref(db), updates);
}

export function deleteGame(id: string): Promise<void> {
  return remove(ref(db, `games/${id}`));
}

export function saveFunPack(pack: FunPack): Promise<void> {
  return set(ref(db, `funPacks/${pack.id}`), pack);
}

export function deleteFunPack(id: string): Promise<void> {
  return remove(ref(db, `funPacks/${id}`));
}

export function subscribeQotd(callback: (days: QotdDay[]) => void, onError: (error: Error) => void): () => void {
  return onValue(
    ref(db, 'qotd'),
    snap => {
      const days: QotdDay[] = [];
      snap.forEach(childSnap => {
        const value = childSnap.val() || {};
        days.push({
          date: childSnap.key || value.date || '',
          q: value.q || '',
          category: value.category || 'sweet',
          me: normalizeQotdAnswer(value.me),
          her: normalizeQotdAnswer(value.her),
          votes: {
            meVotedHer: value.votes?.meVotedHer ?? null,
            herVotedMe: value.votes?.herVotedMe ?? null
          }
        });
      });
      callback(days.filter(day => day.date).sort((a, b) => b.date.localeCompare(a.date)));
    },
    error => onError(error)
  );
}

export async function markQotdSeen(
  dateKey: string,
  role: UserRole,
  question: string,
  category: QotdCategory
): Promise<void> {
  const dayRef = ref(db, `qotd/${dateKey}`);
  const snap = await get(dayRef);
  const updates: Record<string, unknown> = {};
  if (!snap.child('q').exists()) updates.q = question;
  if (!snap.child('category').exists()) updates.category = category;
  if (Object.keys(updates).length) await update(dayRef, updates);

  await runTransaction(child(dayRef, `${role}/seenAt`), current => {
    return current || new Date().toISOString();
  });
}

export async function saveQotdAnswer(
  dateKey: string,
  role: UserRole,
  text: string,
  question: string,
  category: QotdCategory
): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText) throw new Error('answer is empty');

  const dayRef = ref(db, `qotd/${dateKey}`);
  const snap = await get(dayRef);
  const now = new Date().toISOString();
  const existingSeenAt = snap.child(`${role}/seenAt`).val();
  const updates: Record<string, unknown> = {
    [`${role}`]: {
      text: cleanText,
      at: now,
      seenAt: typeof existingSeenAt === 'string' && existingSeenAt ? existingSeenAt : now
    }
  };

  if (!snap.child('q').exists()) updates.q = question;
  if (!snap.child('category').exists()) updates.category = category;
  await update(dayRef, updates);
}

export function voteQotd(dateKey: string, voter: UserRole, active: boolean): Promise<void> {
  const field = voter === 'me' ? 'meVotedHer' : 'herVotedMe';
  return set(ref(db, `qotd/${dateKey}/votes/${field}`), active);
}

export async function getHerConfig(): Promise<HerConfig | null> {
  const snap = await get(ref(db, 'config/her'));
  return snap.val();
}

export function subscribeHerConfig(callback: (config: HerConfig | null) => void): () => void {
  return onValue(ref(db, 'config/her'), snap => callback(snap.val()));
}

export function saveHerConfig(config: HerConfig): Promise<void> {
  return set(ref(db, 'config/her'), config);
}

export function removeHerConfig(): Promise<void> {
  return remove(ref(db, 'config/her'));
}

export function subscribeAtlasPinConfig(callback: (config: AtlasPinConfig | null) => void): () => void {
  return onValue(ref(db, 'config/atlasPin'), snap => callback(snap.val()));
}

export function saveAtlasPinConfig(config: AtlasPinConfig): Promise<void> {
  return set(ref(db, 'config/atlasPin'), config);
}

export function removeAtlasPinConfig(): Promise<void> {
  return remove(ref(db, 'config/atlasPin'));
}

export function subscribeTimezoneConfig(
  callback: (config: Partial<TimezoneConfig> | null) => void,
  onError: (error: Error) => void
): () => void {
  return onValue(ref(db, 'config/timezones'), snap => callback(snap.val()), error => onError(error));
}

export function saveTimezoneConfig(config: TimezoneConfig): Promise<void> {
  return set(ref(db, 'config/timezones'), config);
}

export function subscribeNextVisit(
  callback: (visit: NextVisit | null) => void,
  onError: (error: Error) => void
): () => void {
  return onValue(ref(db, 'config/nextVisit'), snap => callback(snap.val()), error => onError(error));
}

export function saveNextVisit(visit: NextVisit): Promise<void> {
  return set(ref(db, 'config/nextVisit'), visit);
}

export function clearNextVisit(): Promise<void> {
  return remove(ref(db, 'config/nextVisit'));
}

function normalizeQotdAnswer(value: unknown): QotdAnswer | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Partial<QotdAnswer>;
  if (!source.text && !source.at && !source.seenAt) return null;
  return {
    text: typeof source.text === 'string' ? source.text : '',
    at: typeof source.at === 'string' ? source.at : '',
    seenAt: typeof source.seenAt === 'string' ? source.seenAt : undefined
  };
}


export function subscribeWeekly(cb: (w: WeeklyActivity | null) => void): () => void {
  return onValue(ref(db, `weekly/${weekKeyForDate()}`), snap => cb(snap.val()));
}

export async function getWeekly(weekKey: string): Promise<WeeklyActivity | null> {
  const snap = await get(ref(db, `weekly/${weekKey}`));
  return snap.val();
}

export async function saveWeekly(weekKey: string, suggestion: string): Promise<void> {
  // Concurrent logins must not overwrite an existing suggestion or its seen flags.
  await runTransaction(ref(db, `weekly/${weekKey}`), existing => existing || {
    weekKey, suggestion, createdAt: new Date().toISOString(), seenBy: { me: false, her: false }
  });
}

export async function markWeeklySeen(weekKey: string, role: 'me' | 'her'): Promise<void> {
  await set(ref(db, `weekly/${weekKey}/seenBy/${role}`), true);
}
