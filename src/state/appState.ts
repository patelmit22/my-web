import type { WhoopSummary } from '../api/whoop';
import type { HomeDeskData } from '../utils/homeDesk';
import type { WhoopTab } from '../pages/WhoopPage';
import type { RoseMessage, RoseModel, WeeklyActivity } from '../types/models';
import type { OptionCsvPreview, OptionDraft } from '../utils/financeOptions';
import type { AtlasEntry, AtlasPinConfig, AtlasSection, CurrentUser, DriveDoc, DriveOwner, FinanceKind, FunOwner, FunPack, Game, HerConfig, NextVisit, PageId, QotdDay, QotdScoreView, TimezoneConfig, Transaction, WorkTask, WorkoutDayType, WorkoutProgramDay, WorkoutSession } from '../types/models';
import { isAtlasUnlockedThisSession } from '../utils/pin';
import type { MediaPick } from '../utils/media';
import { DEFAULT_TIMEZONE_CONFIG } from '../utils/timezones';

export interface AppState {
  rosePanelOpen: boolean;
  roseConvo: RoseMessage[];
  roseBusy: boolean;
  roseGreeting: string;
  roseModel: RoseModel;
  weeklyActivity: WeeklyActivity | null;
  currentUser: CurrentUser | null;
  activePage: PageId;
  atlasSection: AtlasSection;
  atlasSearch: string;
  entryFilter: 'all' | 'me' | 'her';
  txnKind: FinanceKind;
  financeView: 'personal' | 'subway';
  financeExpandedPanels: Record<string, boolean>;
  editingTxnId: string | null;
  optionDraft: OptionDraft | null;
  optionImportOpen: boolean;
  optionImportText: string;
  optionImportPreview: OptionCsvPreview | null;
  gameFilter: 'all' | Game['status'];
  selectedMood: string;
  txnType: Transaction['type'];
  mediaPicks: MediaPick[];
  gameMediaPicks: MediaPick[];
  gameCoverPicks: MediaPick[];
  workMediaPicks: MediaPick[];
  selectedGameId: string | null;
  gameDetailEditing: boolean;
  selectedTaskId: string | null;
  driveOwner: DriveOwner;
  driveDocs: DriveDoc[];
  driveConnected: boolean;
  driveBusy: boolean;
  driveStatus: string;
  docFiles: File[];
  docFileNames: string[];
  funOwner: FunOwner;
  funMediaPicks: MediaPick[];
  funPacks: FunPack[];
  funStatus: string;
  qotdDays: QotdDay[];
  qotdDraft: string;
  qotdScoreView: QotdScoreView;
  lightboxUrls: string[];
  lightboxIndex: number;
  herConfig: HerConfig | null;
  timezoneConfig: TimezoneConfig;
  nextVisit: NextVisit | null;
  entries: AtlasEntry[];
  txns: Transaction[];
  tasks: WorkTask[];
  games: Game[];
  workoutProgram: Record<WorkoutDayType, WorkoutProgramDay> | null;
  workoutSessions: WorkoutSession[];
  trainSelectedDate: string;
  trainExpandedLogs: Record<string, boolean>;
  trainShowOverview: boolean;
  whoop: WhoopSummary | null;
  whoopStatus: 'idle' | 'loading' | 'ready' | 'error';
  whoopNotice: 'connected' | 'error' | null;
  whoopReason: string | null;
  whoopTab: WhoopTab;
  homeDesk: HomeDeskData | null;
  deskEditingCountdown: boolean;
  deskChoosingMood: boolean;
  atlasPinConfig: AtlasPinConfig | null;
  atlasUnlocked: boolean;
  atlasPinError: string;
}

export const state: AppState = {
  rosePanelOpen: false,
  roseConvo: [],
  roseBusy: false,
  roseGreeting: '',
  roseModel: 'haiku',
  weeklyActivity: null,
  currentUser: null,
  activePage: 'home',
  atlasSection: 'stories',
  atlasSearch: '',
  entryFilter: 'all',
  txnKind: 'option',
  financeView: 'personal',
  financeExpandedPanels: {},
  editingTxnId: null,
  optionDraft: null,
  optionImportOpen: false,
  optionImportText: '',
  optionImportPreview: null,
  gameFilter: 'all',
  selectedMood: '',
  txnType: 'in',
  mediaPicks: [],
  gameMediaPicks: [],
  gameCoverPicks: [],
  workMediaPicks: [],
  selectedGameId: null,
  gameDetailEditing: false,
  selectedTaskId: null,
  driveOwner: 'me_personal',
  driveDocs: [],
  driveConnected: false,
  driveBusy: false,
  driveStatus: '',
  docFiles: [],
  docFileNames: [],
  funOwner: 'me',
  funMediaPicks: [],
  funPacks: [],
  funStatus: '',
  qotdDays: [],
  qotdDraft: '',
  qotdScoreView: 'week',
  lightboxUrls: [],
  lightboxIndex: 0,
  herConfig: null,
  timezoneConfig: DEFAULT_TIMEZONE_CONFIG,
  nextVisit: null,
  entries: [],
  txns: [],
  tasks: [],
  games: [],
  workoutProgram: null,
  workoutSessions: [],
  trainSelectedDate: '',
  trainExpandedLogs: {},
  trainShowOverview: true,
  whoop: null,
  whoopStatus: 'idle',
  whoopNotice: null,
  whoopReason: null,
  whoopTab: 'sleep',
  homeDesk: null,
  deskEditingCountdown: false,
  deskChoosingMood: false,
  atlasPinConfig: null,
  atlasUnlocked: isAtlasUnlockedThisSession(),
  atlasPinError: ''
};
