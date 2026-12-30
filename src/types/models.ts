export type UserRole = 'me' | 'her';

export interface CurrentUser {
  email: string;
  role: UserRole;
  display: string;
}

export interface HerConfig {
  email: string;
  display?: string;
  addedBy?: string;
  addedAt?: string;
}

export interface TimezoneConfig {
  meTz: string;
  herTz: string;
  meCity: string;
  herCity: string;
}

export interface NextVisit {
  date: string;
  note?: string;
  setBy?: UserRole;
  setAt?: string;
}

export interface AtlasMedia {
  type: 'image' | 'video';
  /**
   * Older records keep the photo or clip itself here as base64 text. New
   * uploads go to Firebase Storage and leave this empty, so the database
   * stays small and every screen stops downloading every photo.
   */
  data?: string;
  /** Firebase Storage download URL for media saved since Dec 2026. */
  url?: string;
  /** Firebase Storage path, kept so the file can be deleted later. */
  storagePath?: string;
  name?: string;
}

export interface AtlasEntry {
  id: number;
  who: UserRole;
  section?: AtlasSection;
  title: string;
  body: string;
  thought?: string;
  media?: AtlasMedia[];
  mood?: string;
  tags?: string[];
  date: string;
}

export type AtlasSection = 'stories' | 'protected';

export interface Transaction {
  id: string;
  type: 'in' | 'out';
  kind?: FinanceKind;
  name: string;
  amount: number;
  cat?: string;
  note?: string;
  symbol?: string;
  optionType?: 'covered_call' | 'put';
  store?: SubwayStore;
  /** Calendar day the option traded, YYYY-MM-DD. Missing on older rows, which use `date`. */
  tradeDate?: string;
  pending?: boolean;
  date: string;
  by: UserRole;
}

export type FinanceKind = 'general' | 'option' | 'spending' | 'subway_cash' | 'subway_expense';
export type SubwayStore = 'walmart' | 'maple_grove' | 'brooklyn_park';

export type WorkColumn = 'todo' | 'doing' | 'done';

export interface WorkTask {
  id: string;
  title: string;
  col: WorkColumn;
  note?: string;
  media?: AtlasMedia[];
  date: string;
  by: string;
}

export type GameStatus = 'playing' | 'finished' | 'wishlist' | 'dropped';

export interface Game {
  id: string;
  name: string;
  platform?: string;
  status: GameStatus;
  cover?: string;
  coverThumb?: string;
  url?: string;
  clips?: string[];
  story?: string;
  media?: AtlasMedia[];
  now?: boolean;
  c1?: string;
  c2?: string;
  date: string;
  by: UserRole;
}

export interface DriveDoc {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  webContentLink?: string;
  size?: string;
  createdTime?: string;
}

export type DriveOwner = 'me_personal' | 'me_work' | 'parents' | 'her';

export type FunOwner = 'me' | 'her';

export interface FunSavedMedia {
  type: 'image' | 'video';
  name: string;
  url?: string;
  data?: string;
  dataChunks?: string[];
  storagePath?: string;
  preview?: string;
  storageKey?: string;
  size?: number;
}

export interface FunPack {
  id: string;
  owner: FunOwner;
  title: string;
  date: string;
  by?: UserRole;
  files: FunSavedMedia[];
}

export type QotdCategory = 'sweet' | 'silly' | 'memory' | 'future' | 'deep' | 'romantic' | 'spicy' | 'task';

export interface QotdAnswer {
  text: string;
  at: string;
  seenAt?: string;
}

export interface QotdVotes {
  meVotedHer?: boolean | null;
  herVotedMe?: boolean | null;
}

export interface QotdDay {
  date: string;
  q: string;
  category: QotdCategory;
  me: QotdAnswer | null;
  her: QotdAnswer | null;
  votes?: QotdVotes;
}

export type QotdScoreView = 'week' | 'month' | 'all';

export type WorkoutDayType = 'push' | 'pull' | 'legs' | 'rest';

export interface WorkoutExercise {
  id: string;
  name: string;
  sets: number;
  reps: string;
  form: string;
  image?: string;
  video?: string;
  order: number;
}

export interface WorkoutProgramDay {
  type: WorkoutDayType;
  title: string;
  message?: string;
  exercises: WorkoutExercise[];
}

export interface WorkoutSetLog {
  set: number;
  weight?: number;
  reps?: number;
}

export interface WorkoutSession {
  date: string;
  dayType: WorkoutDayType;
  startedAt: string;
  finishedAt?: string;
  completed: Record<string, boolean>;
  logs: Record<string, WorkoutSetLog[]>;
}

export type PageId = 'home' | 'finance' | 'work' | 'atlas' | 'games' | 'us' | 'train' | 'whoop' | 'documents' | 'fun' | 'settings';

export interface RoseMessage { role: 'user' | 'assistant'; content: string; }
export type RoseModel = 'haiku' | 'sonnet';
export interface WeeklyActivity {
  weekKey: string;
  suggestion: string;
  createdAt: string;
  seenBy?: { me?: boolean; her?: boolean };
}
