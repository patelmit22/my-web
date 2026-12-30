import { mountRoseFab, renderRoseFab, unmountRoseFab, handleRoseAction } from './components/RoseFab';
import { mountRoseGreeting, resetRoseGreeting } from './components/RoseGreeting';
import { roseGreeting, roseWeekly } from './api/rose';
import { isMoodId } from './utils/homeDesk';
import { cachedWhoopSummary, connectWhoop, fetchWhoopSummary } from './api/whoop';
import { saveCountdown, saveGoal, saveGratitude, saveHabitCheck, saveHabitName, saveMood, saveShelf, subscribeHomeDesk } from './api/homeDeskApi';
import { subscribeWeekly, getWeekly, saveWeekly, markWeeklySeen } from './api/databaseApi';
import { weekKeyForDate as isoWeekKey } from './utils/qotdDates';
import { cleanAuthError, configureAuthPersistence, onAuthChanged, passwordResetFailureMessage, passwordResetSentMessage, resolveCurrentUser, sendPasswordResetEmail, signIn, signOut } from './api/authApi';
import {
  clearNextVisit as clearNextVisitApi,
  deleteEntry,
  deleteFunPack as deleteFunPackApi,
  deleteGame,
  deleteTask,
  deleteTransaction,
  markQotdSeen,
  type DataMap,
  type DataPath,
  removeHerConfig,
  saveEntry as saveEntryApi,
  saveFunPack as saveFunPackApi,
  saveGame as saveGameApi,
  saveHerConfig,
  saveNextVisit as saveNextVisitApi,
  saveQotdAnswer,
  saveTask,
  saveTimezoneConfig as saveTimezoneConfigApi,
  saveTransaction,
  saveTransactions,
  subscribeHerConfig,
  subscribeNextVisit,
  subscribeList,
  subscribeQotd,
  subscribeTimezoneConfig,
  updateTaskColumn,
  voteQotd
} from './api/databaseApi';
import { ensureWorkoutProgramSeeded, saveWorkoutSession, subscribeWorkoutProgram, subscribeWorkoutSessions } from './api/workoutApi';
import { renderMobileChrome, renderSidebar } from './components/Sidebar';
import { ensureRoute, prefetchRoute, renderRoute, ROUTES } from './pages/loadPage';
import { onIdle } from './utils/idle';
import { Lightbox } from './components/Lightbox';
import { openModal, closeModal } from './components/Modal';
import { renderModalShell } from './components/Modals';
import { Toast } from './components/Toast';
import { connectDrive, deleteDriveDoc, driveCacheAge, isDriveConnected, listDriveDocs, loadCachedDriveDocs, uploadDriveDoc, wasDriveConnected } from './api/driveApi';
import { deleteStorageFile, getStorageFileUrl, uploadFunMedia } from './api/storageApi';
import { localDateKey, questionForDate } from './data/qotdQuestions';
import { state } from './state/appState';
import type { AtlasEntry, AtlasSection, DriveOwner, FinanceKind, FunOwner, FunPack, FunSavedMedia, Game, GameStatus, NextVisit, PageId, TimezoneConfig, Transaction, WorkColumn, WorkTask, WorkoutDayType, WorkoutProgramDay, WorkoutSession } from './types/models';
import { checked, formValue, morphHtml, morphNode, qs } from './utils/dom';
import { debounce } from './utils/debounce';
import { compressImageFile, compressImage, fileToPick, releasePicks, serializeMedia, type MediaPick } from './utils/media';
import { mediaSrc } from './utils/mediaSrc';
import { compareTxnsByTradeDateDesc, draftFromOption, financeKindOf, optionEntryName, optionTransactionsFromCsv, parseOptionCsv, parseTradeDate, readOptionDraft } from './utils/financeOptions';
import { hasQotdAnswer } from './utils/qotdScore';
import { DEFAULT_TIMEZONE_CONFIG, isValidTimezone, mergeTimezoneConfig } from './utils/timezones';
import { dateFromSessionKey, dayTypeFor, sessionKey } from './utils/workoutSchedule';
import { renderAuthPage } from './pages/AuthPage';

export class DashboardApp {
  private readonly toast = new Toast();
  private readonly lightbox = new Lightbox();
  private readonly unsubs: Array<() => void> = [];
  /**
   * Work board, Games and Fun vault records carry photos and clips. Their
   * listeners start the first time someone opens that tab, so signing in and
   * landing on Home no longer downloads every one of those files.
   */
  private readonly lazyDataStarters = new Map<PageId, () => () => void>();
  /** Lists whose first live Firebase snapshot has arrived (not just the light cache). */
  private readonly liveLists = new Set<DataPath>();
  private readonly reportedDataErrors = new Set<string>();
  private readonly funViewerUrls: string[] = [];
  private pageCleanup: (() => void) | null = null;
  private driveAutoLoadKey = '';
  private readonly queueEntrySearch = debounce(() => this.refreshEntriesList(), 160);
  private readonly queueDeskSave = debounce((target: HTMLInputElement) => { void this.saveDeskInput(target); }, 280);

  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    await configureAuthPersistence();
    this.bindGlobalEvents();
    onAuthChanged(async user => {
      if (!user) {
        this.disposeDataSubscriptions();
        this.disposePageEffects();
        unmountRoseFab();
        resetRoseGreeting();
        state.roseConvo = [];
        state.roseGreeting = '';
        state.rosePanelOpen = false;
        state.roseBusy = false;
        state.weeklyActivity = null;
        state.currentUser = null;
        state.whoop = null;
        state.whoopStatus = 'idle';
        state.whoopNotice = null;
        state.whoopReason = null;
        state.whoopTab = 'sleep';
        state.homeDesk = null;
        state.deskEditingCountdown = false;
        state.deskChoosingMood = false;
        this.renderAuth();
        return;
      }
      state.currentUser = await resolveCurrentUser(user.email || '');
      const whoopQuery = new URLSearchParams(window.location.search);
      const whoopFlag = whoopQuery.get('whoop');
      const whoopReason = whoopQuery.get('reason');
      state.whoopNotice = whoopFlag === 'connected' || whoopFlag === 'error' ? whoopFlag : null;
      state.whoopReason = whoopReason && /^[a-z0-9_]{1,40}$/.test(whoopReason) ? whoopReason : null;
      resetRoseGreeting();
      this.hydrateCachedData();
      const initial = this.resolveAllowedPage(this.pageFromHash() || 'home');
      state.activePage = initial;
      await ensureRoute(initial);
      this.renderApp();
      mountRoseFab(state);
      this.replaceHistory(initial);
      this.subscribeToData();
      if (state.currentUser.role === 'me') this.loadWhoop();
      onIdle(() => {
        for (const page of ROUTES) prefetchRoute(page);
        void this.loadRoseGreeting();
        void this.ensureRoseWeekly();
        if (state.currentUser?.role === 'me') {
          void ensureWorkoutProgramSeeded().catch(error => this.showDataError('Train program', error));
        }
      });
    });
  }

  private renderAuth(): void {
    this.disposePageEffects();
    morphHtml(this.root, renderAuthPage());
  }

  private renderApp(): void {
    if (!state.currentUser) {
      this.renderAuth();
      return;
    }
    const page = renderRoute(state) ?? `<section class="page active" id="page-${state.activePage}"></section>`;
    morphHtml(this.root, `<div id="app-screen" class="screen active">
      ${renderSidebar(state.activePage === 'whoop' ? 'train' : state.activePage, state.currentUser)}
      ${renderMobileChrome(state.currentUser)}
      <main class="main${state.activePage === 'home' ? ' main--home' : ''}">${page}</main>
    </div>
    <div id="modal-root">${renderModalShell()}</div>`);
    this.mountPageEffects(true);
    void this.renderModalsOnly();
  }

  private renderView(): void {
    if (!state.currentUser) {
      this.renderAuth();
      return;
    }
    const main = document.querySelector<HTMLElement>('.main');
    const modalRoot = document.getElementById('modal-root');
    if (!main || !modalRoot) {
      this.renderApp();
      return;
    }
    void this.paintPage(true);
    void this.renderModalsOnly();
  }

  private renderMainOnly(): void {
    if (!document.querySelector('.main')) {
      this.renderApp();
      return;
    }
    void this.paintPage(false);
  }

  private paintPage(switching: boolean): Promise<void> {
    const page = state.activePage;
    const html = renderRoute(state);
    if (html == null) {
      return ensureRoute(page).then(() => {
        if (state.activePage === page) return this.paintPage(switching);
      });
    }
    const main = document.querySelector<HTMLElement>('.main');
    if (!main) {
      this.renderApp();
      return Promise.resolve();
    }
    this.syncSidebarActiveState();
    main.classList.toggle('main--home', page === 'home');
    const current = main.querySelector<HTMLElement>(':scope > .page');
    const samePage = current?.id === `page-${page}`;
    if (samePage && current) {
      morphHtml(current, html);
      this.mountPageEffects(false);
      return Promise.resolve();
    }
    if (switching) main.classList.add('is-switching');
    morphHtml(main, html);
    this.mountPageEffects(!samePage);
    if (switching) window.setTimeout(() => main.classList.remove('is-switching'), 220);
    return Promise.resolve();
  }

  private mountPageEffects(remount: boolean): void {
    renderRoseFab(state);
    mountRoseGreeting(state, () => this.renderMainOnly());
    if (!remount) return;
    this.disposePageEffects();
    if (state.activePage !== 'home') return;
    void import('./pages/HomePage').then(({ mountHomePage }) => {
      if (state.activePage !== 'home') return;
      this.disposePageEffects();
      this.pageCleanup = mountHomePage(document);
    });
  }

  private disposePageEffects(): void {
    if (!this.pageCleanup) return;
    this.pageCleanup();
    this.pageCleanup = null;
  }

  private renderModalsOnly(): Promise<void> {
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) {
      this.renderApp();
      return Promise.resolve();
    }
    return import('./components/Modals').then(async mod => {
      const html = await mod.renderModals(state);
      const root = document.getElementById('modal-root');
      if (root) morphHtml(root, html);
    });
  }

  private syncSidebarActiveState(): void {
    const active = state.activePage === 'whoop' ? 'train' : state.activePage;
    document.querySelectorAll<HTMLElement>('.sb-item[data-page]').forEach(item => {
      item.classList.toggle('active', item.dataset.page === active);
      if (item.dataset.page === active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
  }

  private bindGlobalEvents(): void {
    document.addEventListener('submit', event => {
      if ((event.target as HTMLElement).id === 'auth-form') {
        event.preventDefault();
        void this.handleSignIn();
      }
    });

    document.addEventListener('click', event => {
      const raw = event.target;
      if (!(raw instanceof Element)) return;
      if (raw.closest('.account-menu, .account-menu-trigger')) return;
      this.closeAccountMenus(false);
    }, true);

    document.addEventListener('click', event => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      event.preventDefault();
      void this.handleAction(target, event);
    });

    document.addEventListener('focusin', event => {
      const raw = event.target;
      if (!(raw instanceof Element)) return;
      if (raw.closest('.account-menu, .account-menu-trigger')) return;
      this.closeAccountMenus(false);
    });

    window.matchMedia('(max-width: 900px)').addEventListener('change', event => {
      if (!event.matches) this.closeAccountMenus(false);
    });

    const prefetchFrom = (event: Event) => {
      const host = (event.target as Element | null)?.closest('[data-page]');
      const page = host instanceof HTMLElement ? host.dataset.page : '';
      if (page && ROUTES.includes(page as PageId)) prefetchRoute(page as PageId);
    };
    document.addEventListener('pointerover', prefetchFrom, { passive: true });
    document.addEventListener('focusin', prefetchFrom, { passive: true });
    document.addEventListener('touchstart', prefetchFrom, { passive: true });

    document.addEventListener('input', event => {
      const target = event.target as HTMLElement;
      if (target.id === 'atlas-search') {
        state.atlasSearch = (target as HTMLInputElement).value;
        this.queueEntrySearch();
      }
      if (target.id === 'qotd-draft') {
        state.qotdDraft = (target as HTMLTextAreaElement).value;
      }
      if (target.id === 'option-csv-text') {
        state.optionImportText = (target as HTMLTextAreaElement).value;
        if (state.optionImportPreview) {
          state.optionImportPreview = null;
          this.renderMainOnly();
        }
      }
      if (target instanceof HTMLInputElement && (target.id === 'm-tdate' || target.id === 'edit-tdate')) {
        const parsed = parseTradeDate(target.value);
        const picker = document.getElementById(`${target.id}-pick`);
        if (parsed && picker instanceof HTMLInputElement) picker.value = parsed;
      }
      if (target.id.startsWith('edit-t')) this.syncOptionDraft();
      if (target instanceof HTMLInputElement && target.classList.contains('doc-rename-input')) {
        const index = Number(target.dataset.docIndex || -1);
        if (index >= 0) state.docFileNames[index] = target.value;
      }
    }, { passive: true });

    document.addEventListener('focusout', event => {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.dataset.trainLog === 'true') {
        void this.saveTrainLogInput(target);
      }
    }, { passive: true });

    document.addEventListener('error', event => {
      const target = event.target as HTMLElement;
      if (target instanceof HTMLImageElement && target.classList.contains('cover-img')) {
        target.hidden = true;
      }
    }, true);

    document.addEventListener('keydown', event => {
      if (this.handleAccountMenuKey(event)) return;
      const target = event.target as HTMLElement;
      if (event.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach(modal => closeModal(modal.id));
        this.lightbox.close();
        this.closeFunViewer();
      }
    });

    window.addEventListener('popstate', () => {
      if (!state.currentUser) return;
      const page = this.pageFromHash() || 'home';
      void this.navigate(page, false);
    });

    window.addEventListener('hashchange', () => {
      if (!state.currentUser) return;
      const page = this.pageFromHash() || 'home';
      void this.navigate(page, false);
    });

    document.addEventListener('change', event => {
      const target = event.target as HTMLInputElement;
      if (target.id === 'm-efiles') this.handleMediaFiles(target.files);
      if (target.id === 'm-gfiles') this.handleGameMediaFiles(target.files);
      if (target.id === 'm-gd-files') this.handleGameMediaFiles(target.files, 'm-gd-prev', 'm-gd-files');
      if (target.id === 'm-gcover-file') this.handleGameCoverFiles(target.files);
      if (target.id === 'm-gd-cover-file') this.handleGameCoverFiles(target.files, 'm-gd-cover-prev', 'm-gd-cover-file');
      if (target.id === 'm-kfiles') this.handleWorkMediaFiles(target.files);
      if (target.id === 'm-kd-files') this.handleWorkMediaFiles(target.files, 'm-kd-prev', 'm-kd-files');
      if (target.id === 'doc-files') this.handleDocumentFiles(target.files);
      if (target.dataset.desk) this.queueDeskSave(target);
      if (target.id === 'fun-files') this.handleFunFiles(target.files);
      if (target.id === 'option-csv-file') void this.loadOptionCsvFile(target.files);
      if (target.id === 'm-tdate-pick' || target.id === 'edit-tdate-pick') {
        const text = document.getElementById(target.id.replace(/-pick$/, ''));
        if (target.value && text instanceof HTMLInputElement) text.value = target.value;
      }
      if (target.id.startsWith('edit-t')) this.syncOptionDraft();
    }, { passive: true });
  }

  private async handleSignIn(): Promise<void> {
    const email = formValue(document, '#email-input').toLowerCase();
    const password = qs<HTMLInputElement>('#password-input').value;
    const button = qs<HTMLButtonElement>('#email-btn');
    const msg = qs<HTMLElement>('#auth-msg');
    msg.className = 'auth-msg';
    if (!email || !email.includes('@')) {
      msg.textContent = 'enter a valid email';
      msg.classList.add('err');
      return;
    }
    if (!password) {
      msg.textContent = 'enter your password';
      msg.classList.add('err');
      return;
    }
    button.disabled = true;
    button.textContent = 'signing in...';
    try {
      await signIn(email, password);
    } catch (error) {
      msg.textContent = cleanAuthError(error);
      msg.classList.add('err');
      button.disabled = false;
      button.textContent = 'sign in →';
    }
  }

  private async handleForgotPassword(control: HTMLElement): Promise<void> {
    if (!(control instanceof HTMLButtonElement) || control.disabled) return;
    const email = formValue(document, '#email-input').toLowerCase();
    const msg = qs<HTMLElement>('#auth-msg');
    msg.className = 'auth-msg';
    if (!isEmailAddress(email)) {
      msg.textContent = 'Enter your email above first.';
      msg.classList.add('err');
      return;
    }
    control.disabled = true;
    control.setAttribute('aria-busy', 'true');
    try {
      await sendPasswordResetEmail(email);
      msg.textContent = passwordResetSentMessage;
      msg.classList.add('ok');
    } catch (error) {
      const failure = passwordResetFailureMessage(error);
      if (failure === null) {
        msg.textContent = passwordResetSentMessage;
        msg.classList.add('ok');
      } else {
        msg.textContent = failure;
        msg.classList.add('err');
      }
    } finally {
      control.disabled = false;
      control.removeAttribute('aria-busy');
    }
  }

  private async handleAction(target: HTMLElement, event: Event): Promise<void> {
    const action = target.dataset.action;
    switch (action) {
      case 'nav':
        await this.navigate(target.dataset.page as PageId);
        break;
      case 'toggle-more':
      case 'toggle-account':
        this.toggleAccountMenu(target);
        break;
      case 'home-story': {
        const entry = state.entries.find(item => String(item.id) === target.dataset.id);
        state.atlasSection = 'stories';
        state.entryFilter = 'all';
        state.atlasSearch = '';
        await this.navigate('atlas');
        if (entry) {
          requestAnimationFrame(() => {
            const card = document.querySelector<HTMLElement>(`[data-entry-id="${entry.id}"]`);
            card?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            card?.focus({ preventScroll: true });
          });
        } else {
          this.resetEntryModal();
          openModal('modal-entry');
        }
        break;
      }
      case 'forgot-password':
        await this.handleForgotPassword(target);
        break;
      case 'signout':
        if (confirm('sign out?')) {
          this.closeAccountMenus(false);
          await signOut();
        }
        break;
      case 'open-entry-modal':
        await this.resetEntryModal();
        openModal('modal-entry');
        break;
      case 'open-txn-modal':
        state.txnKind = (target.dataset.kind as FinanceKind) || 'option';
        state.txnType = this.txnTypeForKind(state.txnKind);
        await this.renderModalsOnly();
        openModal('modal-txn');
        break;
      case 'finance-view':
        state.financeView = target.dataset.view === 'subway' ? 'subway' : 'personal';
        this.renderMainOnly();
        break;
      case 'toggle-finance-panel': {
        const panel = target.dataset.panel || '';
        state.financeExpandedPanels[panel] = !state.financeExpandedPanels[panel];
        this.renderMainOnly();
        break;
      }
      case 'select-txn-kind':
        state.txnKind = target.dataset.kind as FinanceKind;
        state.txnType = this.txnTypeForKind(state.txnKind);
        await this.renderModalsOnly();
        openModal('modal-txn');
        break;
      case 'open-task-modal':
        await this.resetWorkModal();
        openModal('modal-task');
        qs<HTMLSelectElement>('#m-kcol').value = (target.dataset.col as WorkColumn) || 'todo';
        break;
      case 'open-game-modal':
        await this.resetGameModal();
        openModal('modal-game');
        break;
      case 'save-qotd':
        await this.saveQotd();
        break;
      case 'open-rose':
      case 'close-rose':
      case 'clear-rose':
      case 'send-rose':
      case 'rose-quick':
      case 'rose-model-toggle':
        await handleRoseAction(state, target);
        break;
      case 'dismiss-greeting':
        state.roseGreeting = '';
        this.renderMainOnly();
        break;
      case 'rose-weekly-seen': {
        const week = state.weeklyActivity;
        const role = state.currentUser?.role;
        if (week && role) {
          try { await markWeeklySeen(week.weekKey, role); }
          catch { this.toast.show('activity did not save', 'err'); }
        }
        break;
      }
      case 'edit-next-visit':
        await this.navigate('settings');
        document.getElementById('next-visit-date')?.focus();
        break;
      case 'qotd-score-view':
        state.qotdScoreView = (target.dataset.view as typeof state.qotdScoreView) || 'week';
        this.renderMainOnly();
        break;
      case 'vote-qotd':
        await this.voteQotd(target.dataset.date || localDateKey(), target.dataset.next === 'true');
        break;
      case 'train-pick-day':
        state.trainSelectedDate = target.dataset.date || sessionKey();
        this.renderMainOnly();
        break;
      case 'train-toggle-overview':
        state.trainShowOverview = !state.trainShowOverview;
        this.renderMainOnly();
        break;
      case 'train-open-log': {
        const id = target.dataset.id || '';
        const key = this.trainExerciseKey(id);
        state.trainExpandedLogs[key] = !state.trainExpandedLogs[key];
        this.renderMainOnly();
        break;
      }
      case 'train-toggle-complete':
        await this.toggleTrainComplete(target.dataset.id || '');
        break;
      case 'train-finish-session':
        await this.finishTrainSession();
        break;
      case 'whoop-connect':
        await this.startWhoopConnect();
        break;
      case 'desk-habit':
        await this.setDeskHabit(target.dataset.id || '', Number(target.dataset.level || 0));
        break;
      case 'desk-mood':
        await this.saveDeskMood(target.dataset.mood || '');
        break;
      case 'desk-mood-change':
        state.deskChoosingMood = true;
        void this.paintHomeDesk();
        break;
      case 'desk-countdown-edit':
        state.deskEditingCountdown = true;
        void this.paintHomeDesk();
        break;
      case 'desk-countdown-save':
        await this.saveDeskCountdown(target);
        break;
      case 'whoop-tab': {
        const tab = target.dataset.tab;
        if (tab === 'sleep' || tab === 'recovery' || tab === 'strain' || tab === 'workouts' || tab === 'cycles' || tab === 'profile') {
          state.whoopTab = tab;
          this.renderMainOnly();
        }
        break;
      }
      case 'connect-drive':
        await this.connectDriveAndLoad();
        break;
      case 'refresh-drive-docs':
        await this.refreshDriveDocs();
        break;
      case 'select-doc-owner':
        await this.selectDocumentOwner((target.dataset.owner as DriveOwner) || 'me_personal');
        break;
      case 'choose-doc-files':
        qs<HTMLInputElement>('#doc-files').click();
        break;
      case 'remove-doc-file':
        this.removeDocumentFile(Number(target.dataset.index || 0));
        break;
      case 'clear-doc-files':
        this.clearDocumentFiles();
        break;
      case 'upload-docs':
        await this.uploadDocuments();
        break;
      case 'delete-drive-doc':
        if (confirm('delete this document from Google Drive?')) await this.deleteDocument(target.dataset.id || '');
        break;
      case 'select-fun-owner':
        this.selectFunOwner((target.dataset.owner as FunOwner) || 'me');
        break;
      case 'choose-fun-media':
        qs<HTMLInputElement>('#fun-files').click();
        break;
      case 'remove-fun-media':
        this.removeFunMedia(Number(target.dataset.index || 0));
        break;
      case 'save-fun-icloud':
        await this.saveFunToCloudFiles();
        break;
      case 'delete-fun-pack':
        if (confirm('delete this pack? this cannot be undone.')) await this.deleteFunPack(target.dataset.id || '');
        break;
      case 'open-fun-pack':
        await this.openFunPack(target.dataset.id || '');
        break;
      case 'close-fun-viewer':
        this.closeFunViewer();
        break;
      case 'close-modal':
        closeModal(target.dataset.modal || '');
        break;
      case 'select-txn-type':
        state.txnType = target.dataset.value as Transaction['type'];
        document.querySelectorAll('#m-ttype .chip').forEach(chip => chip.classList.remove('sel'));
        target.classList.add('sel');
        break;
      case 'save-txn':
        await this.saveTxn();
        break;
      case 'edit-txn':
        this.beginOptionEdit(target.dataset.id || '');
        break;
      case 'cancel-txn-edit':
        state.editingTxnId = null;
        state.optionDraft = null;
        this.renderMainOnly();
        break;
      case 'save-txn-edit':
        await this.saveOptionEdit();
        break;
      case 'toggle-option-import':
        state.optionImportOpen = !state.optionImportOpen;
        this.renderMainOnly();
        break;
      case 'choose-option-csv':
        document.getElementById('option-csv-file')?.click();
        break;
      case 'preview-option-csv':
        this.previewOptionCsv();
        break;
      case 'save-option-csv':
        await this.saveOptionCsv();
        break;
      case 'delete-txn':
        await this.deleteTxn(target.dataset.id || '');
        break;
      case 'save-task':
        await this.saveWorkTask();
        break;
      case 'open-task-detail':
        releasePicks(state.workMediaPicks);
        state.workMediaPicks = [];
        state.selectedTaskId = target.dataset.id || null;
        await this.renderModalsOnly();
        openModal('modal-task-detail');
        break;
      case 'choose-work-media':
        qs<HTMLInputElement>('#m-kfiles').click();
        break;
      case 'choose-work-detail-media':
        qs<HTMLInputElement>('#m-kd-files').click();
        break;
      case 'remove-work-media':
        this.removeWorkMedia(Number(target.dataset.index || 0));
        break;
      case 'save-task-detail':
        await this.saveWorkTaskDetail();
        break;
      case 'set-task-column':
        await updateTaskColumn(target.dataset.id || '', target.dataset.col as WorkColumn);
        break;
      case 'move-task':
        await this.moveTask(target.dataset.id || '', Number(target.dataset.dir || 0));
        break;
      case 'delete-task':
        if (confirm('delete this task?')) await deleteTask(target.dataset.id || '');
        break;
      case 'atlas-filter':
        state.entryFilter = target.dataset.filter as typeof state.entryFilter;
        this.renderMainOnly();
        break;
      case 'atlas-section':
        state.atlasSection = target.dataset.section as AtlasSection;
        this.renderMainOnly();
        break;
      case 'choose-media':
        qs<HTMLInputElement>('#m-efiles').click();
        break;
      case 'remove-media':
        this.removeMedia(Number(target.dataset.index || 0));
        break;
      case 'pick-mood':
        state.selectedMood = target.dataset.mood || '';
        document.querySelectorAll('#m-emood .chip').forEach(chip => chip.classList.remove('sel'));
        target.classList.add('sel');
        break;
      case 'save-entry':
        await this.saveAtlasEntry();
        break;
      case 'delete-entry':
        if (confirm('delete this story?')) await deleteEntry(target.dataset.id || '');
        break;
      case 'export-atlas-pdf':
        this.exportAtlasPdf();
        break;
      case 'open-lightbox': {
        const entry = state.entries.find(item => String(item.id) === target.dataset.id);
        if (entry) this.lightbox.open(entry, Number(target.dataset.index || 0));
        break;
      }
      case 'close-lightbox':
        this.lightbox.close();
        break;
      case 'lightbox-nav':
        this.lightbox.nav(Number(target.dataset.dir || 0));
        break;
      case 'game-filter':
        state.gameFilter = target.dataset.filter as typeof state.gameFilter;
        this.renderMainOnly();
        break;
      case 'open-game-detail':
        releasePicks(state.gameMediaPicks);
        releasePicks(state.gameCoverPicks);
        state.gameMediaPicks = [];
        state.gameCoverPicks = [];
        state.selectedGameId = target.dataset.id || null;
        state.gameDetailEditing = false;
        await this.renderModalsOnly();
        openModal('modal-game-detail');
        break;
      case 'edit-game-detail':
        state.gameDetailEditing = true;
        await this.renderModalsOnly();
        openModal('modal-game-detail');
        break;
      case 'choose-game-media':
        qs<HTMLInputElement>('#m-gfiles').click();
        break;
      case 'choose-game-cover':
        qs<HTMLInputElement>('#m-gcover-file').click();
        break;
      case 'choose-game-detail-media':
        qs<HTMLInputElement>('#m-gd-files').click();
        break;
      case 'choose-game-detail-cover':
        qs<HTMLInputElement>('#m-gd-cover-file').click();
        break;
      case 'remove-game-media':
        this.removeGameMedia(Number(target.dataset.index || 0));
        break;
      case 'remove-game-cover':
        this.removeGameCover(Number(target.dataset.index || 0));
        break;
      case 'save-game-detail':
        await this.saveGameDetail();
        break;
      case 'save-game':
        await this.saveGame();
        break;
      case 'delete-game':
        if (confirm('remove this game?')) await deleteGame(target.dataset.id || '');
        break;
      case 'save-her':
        await this.saveHer();
        break;
      case 'remove-her':
        if (confirm('remove her access? she will not be able to sign in until added again.')) await removeHerConfig();
        break;
      case 'save-timezones':
        await this.saveTimezones();
        break;
      case 'save-next-visit':
        await this.saveNextVisit();
        break;
      case 'clear-next-visit':
        if (confirm('clear the next visit date?')) await this.clearNextVisit();
        break;
    }
  }

  private toggleAccountMenu(trigger: HTMLElement): void {
    const menu = document.getElementById(trigger.getAttribute('aria-controls') || '');
    if (!(menu instanceof HTMLElement)) return;
    const opening = menu.hidden;
    this.closeAccountMenus(false);
    if (!opening) return;
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    trigger.classList.add('active');
    menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }

  private closeAccountMenus(restoreFocus: boolean): void {
    const open = document.querySelector<HTMLElement>('.account-menu:not([hidden])');
    if (!open) return;
    const trigger = document.querySelector<HTMLElement>(`[aria-controls="${open.id}"]`);
    document.querySelectorAll<HTMLElement>('.account-menu').forEach(menu => {
      menu.hidden = true;
    });
    document.querySelectorAll<HTMLElement>('.account-menu-trigger').forEach(button => {
      button.setAttribute('aria-expanded', 'false');
      button.classList.remove('active');
    });
    if (restoreFocus) trigger?.focus();
  }

  private handleAccountMenuKey(event: KeyboardEvent): boolean {
    const open = document.querySelector<HTMLElement>('.account-menu:not([hidden])');
    if (!open) return false;
    const items = [...open.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeAccountMenus(true);
      return true;
    }
    if (!items.length) return false;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const index = active ? items.indexOf(active) : -1;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown'
        ? items[(index + 1 + items.length) % items.length]
        : items[(index - 1 + items.length) % items.length];
      next.focus();
      return true;
    }
    if (event.key === 'Tab') {
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (active === first || index < 0)) {
        event.preventDefault();
        last.focus();
        return true;
      }
      if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
        return true;
      }
    }
    return false;
  }

  private resolveAllowedPage(page: PageId): PageId {
    if ((page === 'train' || page === 'whoop') && state.currentUser?.role !== 'me') return 'home';
    return page;
  }

  private async saveDeskInput(target: HTMLInputElement): Promise<void> {
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    try {
      if (target.dataset.desk === 'habit-name') await saveHabitName(target.dataset.id || '', target.value);
      if (target.dataset.desk === 'goal' || target.dataset.desk === 'goal-done' || target.dataset.desk === 'goal-progress') await this.persistGoal(key);
      if (target.dataset.desk === 'gratitude') await saveGratitude(key, target.value);
      if (target.dataset.desk === 'reading' || target.dataset.desk === 'listening') await saveShelf(target.dataset.desk, target.value);
    } catch (error) {
      this.showDataError('Home desk', error instanceof Error ? error : new Error('save failed'));
    }
  }

  private async persistGoal(date: string): Promise<void> {
    const text = document.querySelector<HTMLInputElement>('[data-desk="goal"]')?.value || '';
    const done = Boolean(document.querySelector<HTMLInputElement>('[data-desk="goal-done"]')?.checked);
    const slider = Number(document.querySelector<HTMLInputElement>('[data-desk="goal-progress"]')?.value || 0);
    const progress = done ? 100 : Math.max(0, Math.min(100, Math.round(slider)));
    await saveGoal(date, { text: text.slice(0, 80), progress, done: done || progress >= 100 });
  }

  private async setDeskHabit(id: string, dot: number): Promise<void> {
    if (!id || !Number.isInteger(dot)) return;
    const today = localDateKey();
    const desk = state.homeDesk;
    const current = desk?.checks[today]?.[id] || 0;
    const { habitLevelAfterTap, emptyHomeDesk } = await import('./utils/homeDesk');
    const level = habitLevelAfterTap(current, dot);
    const base = desk || emptyHomeDesk();
    state.homeDesk = { ...base, checks: { ...base.checks, [today]: { ...(base.checks[today] || {}), [id]: level } } };
    void this.paintHomeDesk();
    try { await saveHabitCheck(today, id, level); }
    catch (error) { this.showDataError('Home desk', error instanceof Error ? error : new Error('save failed')); }
  }

  private async saveDeskMood(mood: string): Promise<void> {
    if (!isMoodId(mood)) return;
    const key = localDateKey();
    const { emptyHomeDesk } = await import('./utils/homeDesk');
    const base = state.homeDesk || emptyHomeDesk();
    state.deskChoosingMood = false;
    state.homeDesk = { ...base, moods: { ...base.moods, [key]: mood } };
    void this.paintHomeDesk();
    try { await saveMood(key, mood); }
    catch (error) { this.showDataError('Home desk', error instanceof Error ? error : new Error('save failed')); }
  }

  private async saveDeskCountdown(target: HTMLElement): Promise<void> {
    const root = target.closest('.desk-edit') || document;
    const label = root.querySelector<HTMLInputElement>('[data-desk-label]')?.value.trim() || 'New Year 2027';
    const date = root.querySelector<HTMLInputElement>('[data-desk-date]')?.value || '2027-01-01';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    try {
      await saveCountdown({ label: label.slice(0, 40), date });
      state.deskEditingCountdown = false;
    } catch (error) {
      this.showDataError('Home desk', error instanceof Error ? error : new Error('save failed'));
    }
  }

  private loadWhoop(): void {
    if (state.currentUser?.role !== 'me') return;
    const cached = cachedWhoopSummary();
    if (cached) {
      state.whoop = cached.value;
      state.whoopStatus = 'ready';
      this.renderWhoopSurfaces();
      if (cached.fresh) return;
    } else {
      state.whoopStatus = 'loading';
      this.renderWhoopSurfaces();
    }
    void fetchWhoopSummary().then(summary => {
      if (state.currentUser?.role !== 'me') return;
      state.whoop = summary;
      state.whoopStatus = 'ready';
      this.renderWhoopSurfaces();
    }).catch(() => {
      if (state.currentUser?.role !== 'me') return;
      if (cached) return;
      state.whoopStatus = 'error';
      this.renderWhoopSurfaces();
    });
  }

  private renderWhoopSurfaces(): void {
    if (state.activePage === 'whoop') {
      this.renderMainOnly();
      return;
    }
    if (state.activePage === 'home' || state.activePage === 'train') void this.paintWhoopRegion();
  }

  private async paintWhoopRegion(): Promise<void> {
    const page = state.activePage;
    const { renderHomeWhoop, renderTrainWhoop } = await import('./components/WhoopSummary');
    if (state.activePage !== page) return;
    const view = { role: state.currentUser?.role, status: state.whoopStatus, summary: state.whoop, notice: state.whoopNotice, reason: state.whoopReason };
    if (page === 'home') {
      const node = document.querySelector<HTMLElement>('.home-bento');
      if (!node) { this.renderMainOnly(); return; }
      const visit = state.nextVisit && /^\d{4}-\d{2}-\d{2}$/.test(state.nextVisit.date) && state.nextVisit.date >= localDateKey() ? state.nextVisit : null;
      morphHtml(node, renderHomeWhoop(view, { visitDate: visit?.date || null }));
      return;
    }
    const node = document.querySelector<HTMLElement>('.whoop-today');
    if (!node) { this.renderMainOnly(); return; }
    morphHtml(node, renderTrainWhoop(view));
  }

  private async startWhoopConnect(): Promise<void> {
    try {
      await connectWhoop();
    } catch (error) {
      this.toast.show(error instanceof Error ? error.message : 'WHOOP did not connect', 'err');
    }
  }

  private navigate(page: PageId, pushHistory = true): Promise<void> {
    this.closeAccountMenus(false);
    const nextPage = this.resolveAllowedPage(page);
    const oldPage = state.activePage;
    state.activePage = nextPage;
    if (pushHistory && oldPage !== nextPage) this.pushHistory(nextPage);
    this.preparePage(nextPage);
    const painted = this.paintPage(oldPage !== nextPage);
    if (nextPage === 'documents') void this.maybeAutoLoadDriveDocs();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    return painted;
  }

  private preparePage(page: PageId): void {
    this.ensurePageData(page);
    if (page === 'train' && !state.trainSelectedDate) state.trainSelectedDate = sessionKey();
    if (page === 'us') void this.markTodayQotdSeen();
    if (page !== 'documents') return;
    state.driveDocs = loadCachedDriveDocs(state.driveOwner);
    state.driveConnected = isDriveConnected() || wasDriveConnected();
    state.driveStatus = state.driveDocs.length
      ? `showing saved ${driveOwnerLabel(state.driveOwner)} document list`
      : wasDriveConnected()
        ? 'reconnecting to Google Drive...'
        : 'connect Google Drive to load documents';
  }

  private pushHistory(page: PageId): void {
    const hash = page === 'home' ? '' : `#${page}`;
    history.pushState({ page }, '', `${window.location.pathname}${hash}`);
  }

  private replaceHistory(page: PageId): void {
    const pageFromHash = this.pageFromHash();
    const resolvedPage = this.resolveAllowedPage(pageFromHash || page);
    state.activePage = resolvedPage;
    this.preparePage(resolvedPage);
    if (resolvedPage === 'home') {
      history.replaceState({ page: 'home' }, '', window.location.pathname);
    } else {
      history.replaceState({ page: 'home' }, '', window.location.pathname);
      history.pushState({ page: resolvedPage }, '', `${window.location.pathname}#${resolvedPage}`);
    }
    this.renderView();
    if (resolvedPage === 'documents') void this.maybeAutoLoadDriveDocs();
  }

  private pageFromHash(): PageId | null {
    const page = window.location.hash.replace('#', '') as PageId;
    return ['home', 'finance', 'work', 'atlas', 'games', 'us', 'train', 'whoop', 'documents', 'fun', 'settings'].includes(page) ? page : null;
  }

  private subscribeToData(): void {
    this.disposeDataSubscriptions();
    const rerenderSettings = debounce(() => {
      if (state.activePage === 'settings') this.renderMainOnly();
    });
    const rerenderHomeSettings = debounce(() => {
      if (state.activePage === 'home' || state.activePage === 'settings') this.renderMainOnly();
    });
    const rerenderEntries = debounce(() => this.renderActiveDataPage('atlas'));
    const rerenderFinance = debounce(() => this.renderActiveDataPage('finance'));
    const rerenderWork = debounce(() => this.renderActiveDataPage('work'));
    const rerenderGames = debounce(() => this.renderActiveDataPage('games'));
    const rerenderUs = debounce(() => this.renderActiveDataPage('us'));
    const rerenderFun = debounce(() => this.renderActiveDataPage('fun'));
    const rerenderTrain = debounce(() => this.renderActiveDataPage('train'));
    this.unsubs.push(
      subscribeWeekly(w => {
        state.weeklyActivity = w;
        if (state.activePage === 'home') this.renderMainOnly();
      }),
      subscribeHerConfig(config => {
        state.herConfig = config;
        rerenderSettings();
      }),
      subscribeTimezoneConfig(config => {
        state.timezoneConfig = mergeTimezoneConfig(config);
        saveCachedValue('timezoneConfig', state.timezoneConfig);
        rerenderHomeSettings();
      }, error => this.showDataError('Long-distance clocks', error)),
      subscribeNextVisit(visit => {
        state.nextVisit = visit;
        saveCachedValue('nextVisit', state.nextVisit);
        rerenderHomeSettings();
      }, error => this.showDataError('Next visit', error)),
      ...(state.currentUser?.role === 'me' ? [subscribeHomeDesk(desk => {
        state.homeDesk = desk;
        if (state.activePage === 'home') void this.paintHomeDesk();
      }, error => this.showDataError('Home desk', error))] : []),
      subscribeList('entries', entries => {
        this.liveLists.add('entries');
        state.entries = entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        saveCachedList('entries', state.entries);
        rerenderEntries();
      }, error => this.showDataError('Atlas entries', error)),
      subscribeList('txns', txns => {
        this.liveLists.add('txns');
        state.txns = txns.sort(compareTxnsByTradeDateDesc);
        saveCachedList('txns', state.txns);
        rerenderFinance();
      }, error => this.showDataError('Finance', error)),
      subscribeQotd(days => {
        state.qotdDays = days;
        saveCachedList('qotd', state.qotdDays);
        if (state.activePage === 'us') void this.markTodayQotdSeen();
        rerenderUs();
      }, error => this.showDataError('Us questions', error))
    );
    this.lazyDataStarters.set('work', () => subscribeList('tasks', tasks => {
      this.liveLists.add('tasks');
      state.tasks = tasks;
      saveCachedList('tasks', state.tasks);
      rerenderWork();
    }, error => this.showDataError('Work board', error)));
    this.lazyDataStarters.set('games', () => subscribeList('games', games => {
      this.liveLists.add('games');
      state.games = games;
      saveCachedList('games', state.games);
      rerenderGames();
    }, error => this.showDataError('Games', error)));
    this.lazyDataStarters.set('fun', () => subscribeList('funPacks', packs => {
      this.liveLists.add('funPacks');
      state.funPacks = packs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      saveCachedList('funPacks', state.funPacks);
      rerenderFun();
    }, error => this.showDataError('Fun vault', error)));
    this.ensurePageData(state.activePage);
    if (state.currentUser?.role === 'me') {
      this.unsubs.push(
        subscribeWorkoutProgram(program => {
          state.workoutProgram = program;
          saveCachedValue('workoutProgram', program);
          rerenderTrain();
        }, error => this.showDataError('Train program', error)),
        subscribeWorkoutSessions(sessions => {
          state.workoutSessions = sessions;
          saveCachedValue('workoutSessions', sessions);
          rerenderTrain();
        }, error => this.showDataError('Train sessions', error))
      );
    }
  }

  private disposeDataSubscriptions(): void {
    while (this.unsubs.length) this.unsubs.pop()?.();
    this.lazyDataStarters.clear();
    this.liveLists.clear();
  }

  /** Start the photo-heavy listener for a tab the first time it is opened. */
  private ensurePageData(page: PageId): void {
    const start = this.lazyDataStarters.get(page);
    if (!start) return;
    this.lazyDataStarters.delete(page);
    this.unsubs.push(start());
  }

  /**
   * The local cache holds records with their photos stripped. Saving an
   * edit built from that copy would write the record back without its
   * photos, so edits wait until the live data has arrived.
   */
  private requireLiveList(path: DataPath): boolean {
    if (this.liveLists.has(path)) return true;
    this.toast.show('still loading, try again in a moment', 'err');
    return false;
  }

  private renderActiveDataPage(page: PageId): void {
    if (state.activePage === page) {
      if (page === 'atlas' && document.getElementById('entries-list')) {
        this.refreshEntriesList();
        return;
      }
      this.renderMainOnly();
      return;
    }
    if (state.activePage === 'home' && (page === 'finance' || page === 'atlas')) this.renderMainOnly();
  }

  private async paintHomeDesk(): Promise<void> {
    if (state.activePage !== 'home' || !state.currentUser) return;
    const { renderHomeDesk } = await import('./components/HomeDesk');
    if (state.activePage !== 'home') return;
    const node = document.querySelector<HTMLElement>('.desk-grid');
    if (!node) { this.renderMainOnly(); return; }
    morphHtml(node, renderHomeDesk({
      role: state.currentUser.role,
      display: state.currentUser.display || 'Mit',
      desk: state.homeDesk,
      editingCountdown: state.deskEditingCountdown,
      choosingMood: state.deskChoosingMood,
      today: localDateKey()
    }));
  }

  private hydrateCachedData(): void {
    state.entries = loadCachedList('entries').sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    state.txns = loadCachedList('txns').sort(compareTxnsByTradeDateDesc);
    state.tasks = loadCachedList('tasks');
    state.games = loadCachedList('games');
    state.qotdDays = loadCachedList('qotd').sort((a, b) => b.date.localeCompare(a.date));
    state.funPacks = loadCachedList('funPacks').sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    state.workoutProgram = loadCachedValue<Record<WorkoutDayType, WorkoutProgramDay> | null>('workoutProgram', null);
    state.workoutSessions = loadCachedValue<WorkoutSession[]>('workoutSessions', []);
    state.timezoneConfig = mergeTimezoneConfig(loadCachedValue<Partial<TimezoneConfig> | null>('timezoneConfig', DEFAULT_TIMEZONE_CONFIG));
    state.nextVisit = loadCachedValue<NextVisit | null>('nextVisit', null);
    state.trainSelectedDate = sessionKey();
    state.trainExpandedLogs = {};
    state.trainShowOverview = true;
  }

  private showDataError(area: string, error: Error): void {
    console.error(`${area} sync failed`, error);
    if (this.reportedDataErrors.has(area)) return;
    this.reportedDataErrors.add(area);
    const message = error.message?.includes('permission_denied')
      ? `${area} blocked by Firebase rules. Your saved data is still in Firebase; update Realtime Database rules.`
      : `${area} sync failed: ${error.message || 'check Firebase rules'}`;
    this.toast.show(message, 'err');
  }

  private handleDocumentFiles(files: FileList | null): void {
    const added = files ? Array.from(files) : [];
    state.docFiles = [...state.docFiles, ...added];
    state.docFileNames = [...state.docFileNames, ...added.map(file => file.name)];
    state.driveStatus = state.docFiles.length ? `${state.docFiles.length} file${state.docFiles.length === 1 ? '' : 's'} ready for ${driveOwnerLabel(state.driveOwner)}` : '';
    const input = document.getElementById('doc-files') as HTMLInputElement | null;
    if (input) input.value = '';
    this.renderMainOnly();
  }

  private removeDocumentFile(index: number): void {
    state.docFiles.splice(index, 1);
    state.docFileNames.splice(index, 1);
    state.driveStatus = state.docFiles.length ? `${state.docFiles.length} file${state.docFiles.length === 1 ? '' : 's'} ready for ${driveOwnerLabel(state.driveOwner)}` : '';
    this.renderMainOnly();
  }

  private clearDocumentFiles(): void {
    state.docFiles = [];
    state.docFileNames = [];
    state.driveStatus = '';
    this.renderMainOnly();
  }

  private selectFunOwner(owner: FunOwner): void {
    state.funOwner = owner;
    state.funStatus = owner === 'her' ? 'Shrushti fun selected' : 'Mit fun selected';
    this.renderMainOnly();
  }

  private handleFunFiles(files: FileList | null): void {
    if (!files) return;
    Array.from(files)
      .filter(file => file.type.startsWith('image/') || file.type.startsWith('video/'))
      .slice(0, 30 - state.funMediaPicks.length)
      .forEach(file => state.funMediaPicks.push(fileToPick(file)));
    state.funStatus = `${state.funMediaPicks.length} file${state.funMediaPicks.length === 1 ? '' : 's'} ready`;
    void this.paintFunPreviews();
    const input = document.querySelector<HTMLInputElement>('#fun-files');
    if (input) input.value = '';
    const save = document.querySelector<HTMLButtonElement>('.fun-save');
    if (save) {
      save.disabled = !state.funMediaPicks.length;
      save.textContent = `save ${state.funMediaPicks.length} to Firebase vault`;
    }
  }

  private removeFunMedia(index: number): void {
    URL.revokeObjectURL(state.funMediaPicks[index]?.prev);
    state.funMediaPicks.splice(index, 1);
    state.funStatus = state.funMediaPicks.length ? `${state.funMediaPicks.length} file${state.funMediaPicks.length === 1 ? '' : 's'} ready` : '';
    void this.paintFunPreviews();
    const save = document.querySelector<HTMLButtonElement>('.fun-save');
    if (save) {
      save.disabled = !state.funMediaPicks.length;
      save.textContent = state.funMediaPicks.length ? `save ${state.funMediaPicks.length} to Firebase vault` : 'save to Firebase vault';
    }
  }

  private async deleteFunPack(id: string): Promise<void> {
    const pack = state.funPacks.find(item => item.id === id);
    await Promise.all((pack?.files || []).map(async file => {
      if (file.storageKey) await deleteFunBlob(file.storageKey);
      if (file.storagePath) {
        try {
          await deleteStorageFile(file.storagePath);
        } catch (error) {
          console.warn('Could not delete Firebase Storage file', error);
        }
      }
    }));
    await deleteFunPackApi(id);
    state.funPacks = state.funPacks.filter(item => item.id !== id);
    saveCachedList('funPacks', state.funPacks);
    state.funStatus = 'saved pack deleted';
    this.renderMainOnly();
  }

  private async openFunPack(id: string): Promise<void> {
    const pack = state.funPacks.find(item => item.id === id);
    if (!pack) return;
    this.closeFunViewer();
    const mediaHtml: string[] = [];
    for (const file of pack.files) {
      let url = '';
      if (file.storagePath) {
        try {
          url = await getStorageFileUrl(file.storagePath);
        } catch (error) {
          console.warn('Could not create Firebase media URL', error);
        }
      } else if (file.data) {
        url = file.data;
      } else if (file.dataChunks?.length) {
        url = file.dataChunks.join('');
      } else if (file.url) {
        url = file.url;
      } else if (file.storageKey) {
        const blob = await getFunBlob(file.storageKey);
        if (blob) {
          url = URL.createObjectURL(blob);
          this.funViewerUrls.push(url);
        }
      }
      mediaHtml.push(`<div class="fun-viewer-item">
        <div class="fun-viewer-media">
          ${url
            ? file.type === 'video'
              ? `<video src="${url}" controls playsinline preload="metadata"></video>`
              : `<img src="${url}" alt="${escapeAttr(file.name)}" loading="lazy" decoding="async">`
            : file.preview
              ? `<img src="${file.preview}" alt="${escapeAttr(file.name)}" loading="lazy" decoding="async">`
              : `<div class="fun-viewer-missing">${file.type === 'video' ? '🎥' : '📸'}<span>media link unavailable</span></div>`}
        </div>
        <div class="fun-viewer-name">${escapeHtml(file.name)}</div>
        ${!url ? '<div class="fun-viewer-note">This older item has no Firebase video/photo link yet. Save it again to make it playable everywhere.</div>' : ''}
      </div>`);
    }
    const date = new Date(pack.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const viewer = document.createElement('div');
    viewer.id = 'fun-viewer';
    viewer.className = 'modal-backdrop open fun-viewer-backdrop';
    viewer.innerHTML = `<div class="modal-card fun-viewer-card">
      <button class="modal-x" data-action="close-fun-viewer">×</button>
      <div class="fun-viewer-head">
        <div>
          <h2>${escapeHtml(pack.title)}</h2>
          <p>${pack.owner === 'her' ? 'Shrushti fun' : 'Mit fun'} · ${date} · ${pack.files.length} file${pack.files.length === 1 ? '' : 's'}</p>
        </div>
      </div>
      <div class="fun-viewer-grid">${mediaHtml.join('')}</div>
    </div>`;
    document.body.appendChild(viewer);
  }

  private closeFunViewer(): void {
    document.getElementById('fun-viewer')?.remove();
    while (this.funViewerUrls.length) {
      URL.revokeObjectURL(this.funViewerUrls.pop() || '');
    }
  }

  private async saveFunToCloudFiles(): Promise<void> {
    if (!state.funMediaPicks.length) return this.toast.show('choose photos or videos first', 'err');
    const button = qs<HTMLButtonElement>('.fun-save');
    button.disabled = true;
    try {
      const title = optionalFormValue('#fun-title') || `${state.funOwner === 'her' ? 'shrushti' : 'mit'} fun`;
      const packId = `fun_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const files: File[] = [];
      for (let i = 0; i < state.funMediaPicks.length; i += 1) {
        const pick = state.funMediaPicks[i];
        button.textContent = pick.type === 'image' ? `compressing ${i + 1}/${state.funMediaPicks.length}...` : `preparing ${i + 1}/${state.funMediaPicks.length}...`;
        const safeBase = safeFileBase(`${title}-${i + 1}`);
        if (pick.type === 'image') {
          try {
            files.push(await compressImageFile(pick.file, `${safeBase}.jpg`));
          } catch {
            files.push(new File([pick.file], `${safeBase}-${pick.name}`, { type: pick.file.type, lastModified: Date.now() }));
          }
        } else {
          const ext = pick.name.includes('.') ? pick.name.split('.').pop() : 'mov';
          files.push(new File([pick.file], `${safeBase}.${ext}`, { type: pick.file.type || 'video/quicktime', lastModified: Date.now() }));
        }
      }

      const uploaded: Array<{ storagePath?: string; data?: string; dataChunks?: string[] }> = [];
      for (let i = 0; i < files.length; i += 1) {
        const mb = Math.round((files[i].size / 1024 / 1024) * 10) / 10;
        button.textContent = `uploading ${i + 1}/${files.length} · 0% of ${mb} MB`;
        try {
          uploaded.push(await uploadFunMedia(files[i], state.funOwner, packId, i, percent => {
            button.textContent = `uploading ${i + 1}/${files.length} · ${percent}% of ${mb} MB`;
          }));
        } catch (error) {
          console.warn('Firebase Storage upload failed; saving inline fallback', error);
          button.textContent = `saving ${i + 1}/${files.length} privately...`;
          uploaded.push(await fileToPrivateData(files[i]));
        }
      }

      button.textContent = 'saving pack...';
      const pack = await buildFunPack(packId, title, state.funOwner, state.funMediaPicks, files, uploaded, state.currentUser?.role);
      await saveFunPackApi(pack);
      state.funPacks = [pack, ...state.funPacks].slice(0, 80);
      saveCachedList('funPacks', state.funPacks);
      state.funStatus = 'saved to Firebase vault ✓';
      this.toast.show('saved to Firebase vault ✓', 'ok');
      releasePicks(state.funMediaPicks);
      state.funMediaPicks = [];
    } catch (error) {
      console.error('Firebase Fun vault save failed', error);
      state.funStatus = error instanceof Error ? error.message : 'Firebase save failed';
      this.toast.show(`could not save: ${state.funStatus}`, 'err');
    } finally {
      button.disabled = false;
      button.textContent = `save ${state.funMediaPicks.length || ''} to Firebase vault`;
      this.renderMainOnly();
    }
  }

  private async selectDocumentOwner(owner: DriveOwner): Promise<void> {
    state.driveOwner = owner;
    state.docFiles = [];
    state.docFileNames = [];
    state.driveDocs = loadCachedDriveDocs(owner);
    state.driveStatus = state.driveDocs.length
      ? `showing saved ${driveOwnerLabel(owner)} document list`
      : `${driveOwnerLabel(owner)} selected`;
    this.renderMainOnly();
    if (state.driveConnected || wasDriveConnected()) await this.maybeAutoLoadDriveDocs(true);
  }

  private async connectDriveAndLoad(): Promise<void> {
    state.driveBusy = true;
    state.driveStatus = 'connecting to Google Drive...';
    try {
      await connectDrive({ interactive: true });
      state.driveConnected = true;
      state.driveStatus = 'Google Drive connected';
      state.driveDocs = await listDriveDocs(state.driveOwner);
      this.toast.show('Drive connected ✓', 'ok');
    } catch (error) {
      console.error('Drive connect failed', error);
      state.driveStatus = error instanceof Error ? error.message : 'Drive connection failed';
      this.toast.show(`Drive failed: ${state.driveStatus}`, 'err');
    } finally {
      state.driveBusy = false;
      this.renderMainOnly();
    }
  }

  private async refreshDriveDocs(): Promise<void> {
    state.driveBusy = true;
    state.driveStatus = 'loading Drive documents...';
    this.renderMainOnly();
    try {
      state.driveDocs = await listDriveDocs(state.driveOwner);
      state.driveConnected = true;
      state.driveStatus = `loaded ${state.driveDocs.length} ${driveOwnerLabel(state.driveOwner)} document${state.driveDocs.length === 1 ? '' : 's'}`;
    } catch (error) {
      console.error('Drive refresh failed', error);
      state.driveStatus = error instanceof Error ? error.message : 'Drive refresh failed';
      this.toast.show(`Drive failed: ${state.driveStatus}`, 'err');
    } finally {
      state.driveBusy = false;
      this.renderMainOnly();
    }
  }

  private async autoLoadDriveDocs(): Promise<void> {
    if (!wasDriveConnected() && !isDriveConnected()) return;
    const showingSaved = state.driveDocs.length > 0;
    if (!showingSaved) {
      state.driveBusy = true;
      state.driveStatus = 'loading Drive documents...';
      this.renderMainOnly();
    }
    try {
      if (!isDriveConnected()) await connectDrive({ interactive: false });
      state.driveDocs = await listDriveDocs(state.driveOwner);
      state.driveConnected = true;
      state.driveStatus = `loaded ${state.driveDocs.length} ${driveOwnerLabel(state.driveOwner)} document${state.driveDocs.length === 1 ? '' : 's'}`;
    } catch (error) {
      console.warn('Silent Drive reconnect failed', error);
      state.driveConnected = false;
      state.driveStatus = state.driveDocs.length
        ? `showing saved list — tap connect Google Drive to refresh`
        : 'tap connect Google Drive to load documents';
    } finally {
      state.driveBusy = false;
      this.renderMainOnly();
    }
  }

  private async maybeAutoLoadDriveDocs(force = false): Promise<void> {
    const freshEnough = driveCacheAge(state.driveOwner) < 60_000;
    if (!force && state.driveDocs.length && freshEnough) {
      state.driveStatus = `showing saved ${driveOwnerLabel(state.driveOwner)} document list`;
      this.renderMainOnly();
      return;
    }
    const key = `${state.driveOwner}:${Math.floor(Date.now() / 60000)}`;
    if (!force && this.driveAutoLoadKey === key) return;
    this.driveAutoLoadKey = key;
    await this.autoLoadDriveDocs();
  }

  private async uploadDocuments(): Promise<void> {
    if (!state.docFiles.length) return this.toast.show('choose documents first', 'err');
    state.driveBusy = true;
    this.renderMainOnly();
    try {
      const total = state.docFiles.length;
      for (let i = 0; i < total; i += 1) {
        const uploadName = normalizedDocName(state.docFileNames[i], state.docFiles[i].name);
        state.driveStatus = `uploading ${i + 1}/${total} to ${driveOwnerLabel(state.driveOwner)}: ${uploadName}`;
        this.renderMainOnly();
        await uploadDriveDoc(state.docFiles[i], state.driveOwner, uploadName);
      }
      state.docFiles = [];
      state.docFileNames = [];
      state.driveDocs = await listDriveDocs(state.driveOwner);
      state.driveConnected = true;
      state.driveStatus = `uploaded to ${driveOwnerLabel(state.driveOwner)} Drive folder ✓`;
      this.toast.show('documents uploaded ✓', 'ok');
    } catch (error) {
      console.error('Drive upload failed', error);
      state.driveStatus = error instanceof Error ? error.message : 'Drive upload failed';
      this.toast.show(`upload failed: ${state.driveStatus}`, 'err');
    } finally {
      state.driveBusy = false;
      this.renderMainOnly();
    }
  }

  private async deleteDocument(id: string): Promise<void> {
    if (!id) return;
    state.driveBusy = true;
    state.driveStatus = 'deleting document...';
    this.renderMainOnly();
    try {
      await deleteDriveDoc(id);
      state.driveDocs = await listDriveDocs(state.driveOwner);
      state.driveStatus = 'document deleted ✓';
      this.toast.show('document deleted ✓', 'ok');
    } catch (error) {
      console.error('Drive delete failed', error);
      state.driveStatus = error instanceof Error ? error.message : 'Drive delete failed';
      this.toast.show(`delete failed: ${state.driveStatus}`, 'err');
    } finally {
      state.driveBusy = false;
      this.renderMainOnly();
    }
  }

  private async exportAtlasPdf(): Promise<void> {
    const { filteredEntries } = await import('./pages/AtlasPage');
    const entries = filteredEntries(state);
    if (!entries.length) {
      this.toast.show('no stories to export', 'err');
      return;
    }
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      this.toast.show('allow popups to create the PDF', 'err');
      return;
    }
    const title = state.atlasSection === 'protected' ? 'Our relation with protection' : 'Our stories';
    const stories = entries.map(entry => {
      const media = (entry.media || []).map(item => {
        if (item.type === 'image') return `<img src="${escapeAttr(mediaSrc(item))}" alt="${escapeHtml(item.name || 'photo')}">`;
        return `<p class="video-note">Video attached: ${escapeHtml(item.name || 'video')}</p>`;
      }).join('');
      const tags = [entry.mood, ...(entry.tags || [])]
        .filter(Boolean)
        .map(tag => `<span>${escapeHtml(tag || '')}</span>`)
        .join('');
      return `<article class="story-block">
        <div class="meta">${entry.who === 'me' ? 'Mit' : 'Shrushti'} · ${formatPdfDate(entry.date)}</div>
        <h2>${escapeHtml(entry.title)}</h2>
        <div class="story">${escapeHtml(entry.body)}</div>
        ${entry.thought ? `<div class="thought">"${escapeHtml(entry.thought)}"</div>` : ''}
        ${media ? `<div class="media">${media}</div>` : ''}
        ${tags ? `<div class="tags">${tags}</div>` : ''}
      </article>`;
    }).join('');
    printWindow.document.write(`<!doctype html>
      <html><head><meta charset="utf-8"><title>${escapeHtml(title)} PDF</title>
      <style>
        body{font-family:Georgia,serif;color:#1f2937;margin:0;padding:36px;line-height:1.7}
        .cover{border-bottom:2px solid #e5e7eb;margin-bottom:28px;padding-bottom:18px}
        .cover h1{font-family:Arial,sans-serif;font-size:34px;line-height:1.1;margin:0 0 8px;color:#111827}
        .cover p{font:14px Arial,sans-serif;color:#6b7280;margin:0}
        .story-block{break-inside:avoid;margin:0 0 36px;padding-bottom:24px;border-bottom:1px solid #e5e7eb}
        .meta{font:12px Arial,sans-serif;color:#6b7280;text-transform:uppercase;letter-spacing:.08em;margin-bottom:18px}
        h2{font-family:Arial,sans-serif;font-size:28px;line-height:1.15;margin:0 0 18px;color:#111827}
        .story{white-space:pre-wrap;font-size:16px}
        .thought{margin:24px 0;padding:14px 18px;border-left:4px solid #7c5cff;background:#f5f3ff;font-style:italic}
        .tags{display:flex;gap:8px;flex-wrap:wrap;margin-top:22px}
        .tags span{font:12px Arial,sans-serif;background:#eef2ff;border:1px solid #c7d2fe;border-radius:999px;padding:4px 10px}
        .media{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:22px 0}
        .media img{width:100%;max-height:420px;object-fit:contain;border:1px solid #e5e7eb;border-radius:10px}
        .video-note{font:13px Arial,sans-serif;color:#6b7280;border:1px dashed #cbd5e1;border-radius:10px;padding:12px}
        @media print{body{padding:22mm}.media img{break-inside:avoid}}
      </style></head>
      <body>
        <section class="cover"><h1>${escapeHtml(title)}</h1><p>${entries.length} stories · exported ${formatPdfDate(new Date().toISOString())}</p></section>
        ${stories}
        <script>window.onload=()=>setTimeout(()=>window.print(),250);</script>
      </body></html>`);
    printWindow.document.close();
  }

  private beginOptionEdit(id: string): void {
    const txn = state.txns.find(item => item.id === id);
    if (!txn || financeKindOf(txn) !== 'option') return;
    state.editingTxnId = id;
    state.optionDraft = draftFromOption(txn);
    this.renderMainOnly();
  }

  private syncOptionDraft(): void {
    if (!state.optionDraft) return;
    const tradeDate = document.querySelector<HTMLInputElement>('#edit-tdate');
    const symbol = document.querySelector<HTMLInputElement>('#edit-tsymbol');
    const optionType = document.querySelector<HTMLSelectElement>('#edit-toption');
    const amount = document.querySelector<HTMLInputElement>('#edit-tamt');
    const note = document.querySelector<HTMLInputElement>('#edit-tnote');
    const pending = document.querySelector<HTMLInputElement>('#edit-tpending');
    if (!tradeDate || !symbol || !optionType || !amount || !note || !pending) return;
    state.optionDraft = {
      tradeDate: tradeDate.value,
      symbol: symbol.value,
      optionType: optionType.value === 'put' ? 'put' : 'covered_call',
      amount: amount.value,
      note: note.value,
      pending: pending.checked
    };
  }

  private async saveOptionTxn(): Promise<void> {
    if (!state.currentUser) return;
    const parsed = readOptionDraft({
      tradeDate: optionalFormValue('#m-tdate'),
      pickedDate: optionalFormValue('#m-tdate-pick'),
      symbol: optionalFormValue('#m-tsymbol'),
      optionType: optionalFormValue('#m-toption'),
      amount: optionalFormValue('#m-tamt'),
      note: optionalFormValue('#m-tnote'),
      pending: document.querySelector<HTMLInputElement>('#m-tpending')?.checked ?? false
    });
    if ('error' in parsed) return this.toast.show(parsed.error, 'err');
    const button = document.querySelector<HTMLButtonElement>('#m-tsave');
    if (button) {
      button.disabled = true;
      button.textContent = 'saving...';
    }
    try {
      const transaction: Transaction = {
        id: `t_${Date.now()}`,
        type: 'in',
        kind: 'option',
        name: optionEntryName(parsed.symbol, parsed.optionType),
        amount: parsed.amount,
        note: parsed.note,
        symbol: parsed.symbol,
        optionType: parsed.optionType,
        tradeDate: parsed.tradeDate,
        date: new Date().toISOString(),
        by: state.currentUser.role
      };
      if (parsed.pending) transaction.pending = true;
      await saveTransaction(transaction);
      closeModal('modal-txn');
      this.toast.show('saved ✓', 'ok');
    } catch (error) {
      console.error('finance save failed', error);
      this.toast.show(`finance did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'save';
      }
    }
  }

  private async saveOptionEdit(): Promise<void> {
    const existing = state.txns.find(txn => txn.id === state.editingTxnId);
    if (!existing || !state.currentUser) return this.toast.show('options entry not found', 'err');
    const parsed = readOptionDraft({
      tradeDate: optionalFormValue('#edit-tdate'),
      pickedDate: optionalFormValue('#edit-tdate-pick'),
      symbol: optionalFormValue('#edit-tsymbol'),
      optionType: optionalFormValue('#edit-toption'),
      amount: optionalFormValue('#edit-tamt'),
      note: optionalFormValue('#edit-tnote'),
      pending: document.querySelector<HTMLInputElement>('#edit-tpending')?.checked ?? false
    });
    if ('error' in parsed) return this.toast.show(parsed.error, 'err');
    const button = document.querySelector<HTMLButtonElement>('[data-action="save-txn-edit"]');
    if (button) {
      button.disabled = true;
      button.textContent = 'saving...';
    }
    try {
      const transaction: Transaction = {
        ...existing,
        type: 'in',
        kind: 'option',
        name: optionEntryName(parsed.symbol, parsed.optionType),
        symbol: parsed.symbol,
        optionType: parsed.optionType,
        amount: parsed.amount,
        note: parsed.note,
        tradeDate: parsed.tradeDate,
        date: existing.date,
        by: existing.by
      };
      if (parsed.pending) transaction.pending = true;
      else delete transaction.pending;
      await saveTransaction(transaction);
      state.editingTxnId = null;
      state.optionDraft = null;
      this.toast.show('updated ✓', 'ok');
      this.renderMainOnly();
    } catch (error) {
      console.error('finance update failed', error);
      this.toast.show(`finance did not update: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
      if (button) {
        button.disabled = false;
        button.textContent = 'save';
      }
    }
  }

  private previewOptionCsv(): void {
    const live = document.querySelector<HTMLTextAreaElement>('#option-csv-text');
    if (live) state.optionImportText = live.value;
    state.optionImportOpen = true;
    state.optionImportPreview = parseOptionCsv(state.optionImportText);
    this.renderMainOnly();
  }

  private async loadOptionCsvFile(files: FileList | null): Promise<void> {
    const input = document.getElementById('option-csv-file');
    const file = files?.[0];
    if (input instanceof HTMLInputElement) input.value = '';
    if (!file) return;
    try {
      state.optionImportOpen = true;
      state.optionImportText = await file.text();
      state.optionImportPreview = parseOptionCsv(state.optionImportText);
      this.renderMainOnly();
    } catch (error) {
      console.error('options csv read failed', error);
      this.toast.show('could not read that csv', 'err');
    }
  }

  private async saveOptionCsv(): Promise<void> {
    if (!state.currentUser) return;
    const live = document.querySelector<HTMLTextAreaElement>('#option-csv-text');
    if (live && live.value !== state.optionImportText) {
      state.optionImportText = live.value;
      state.optionImportPreview = null;
    }
    const preview = state.optionImportPreview;
    if (!preview || preview.errors.length || !preview.rows.length) {
      this.toast.show('preview a valid csv before saving', 'err');
      this.renderMainOnly();
      return;
    }
    const button = document.querySelector<HTMLButtonElement>('#option-csv-save');
    if (button) {
      button.disabled = true;
      button.textContent = 'saving...';
    }
    try {
      const transactions = optionTransactionsFromCsv(preview.rows, state.currentUser.role);
      await saveTransactions(transactions);
      state.optionImportText = '';
      state.optionImportPreview = null;
      this.renderMainOnly();
      this.toast.show(`saved ${transactions.length} options ✓`, 'ok');
    } catch (error) {
      console.error('options csv save failed', error);
      this.toast.show(`options did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
      if (button) {
        button.disabled = false;
        button.textContent = `save ${preview.rows.length} rows`;
      }
    }
  }

  private async deleteTxn(id: string): Promise<void> {
    if (!id) return;
    const txn = state.txns.find(item => item.id === id);
    const option = txn ? financeKindOf(txn) === 'option' : false;
    if (!confirm(option ? 'Delete this options entry?' : 'delete this transaction?')) return;
    if (state.editingTxnId === id) {
      state.editingTxnId = null;
      state.optionDraft = null;
    }
    try {
      await deleteTransaction(id);
    } catch (error) {
      console.error('finance delete failed', error);
      this.toast.show(`finance did not delete: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private async saveTxn(): Promise<void> {
    if (state.txnKind === 'option') {
      await this.saveOptionTxn();
      return;
    }
    const amount = parseMoney(formValue(document, '#m-tamt'));
    if (!amount || amount <= 0) return this.toast.show('add an amount', 'err');
    const kind = state.txnKind;
    const symbol = optionalFormValue('#m-tsymbol').toUpperCase();
    const store = optionalFormValue('#m-tstore') as Transaction['store'];
    const optionType = optionalFormValue('#m-toption') as Transaction['optionType'];
    const fallbackName = kind === 'subway_cash'
      ? `${storeLabel(store)} cash collection`
      : kind === 'subway_expense'
        ? `${storeLabel(store)} expense`
        : 'Spending';
    const name = optionalFormValue('#m-tname') || fallbackName;
    const button = document.querySelector<HTMLButtonElement>('#m-tsave');
    if (button) {
      button.disabled = true;
      button.textContent = 'saving...';
    }
    try {
      const transaction: Transaction = {
        id: `t_${Date.now()}`,
        type: this.txnTypeForKind(kind),
        kind,
        name,
        amount,
        cat: optionalFormValue('#m-tcat'),
        note: optionalFormValue('#m-tnote'),
        date: new Date().toISOString(),
        by: state.currentUser!.role
      };
      if (symbol) transaction.symbol = symbol;
      if (optionType) transaction.optionType = optionType;
      if (store) transaction.store = store;
      await saveTransaction(transaction);
      closeModal('modal-txn');
      this.toast.show('saved ✓', 'ok');
    } catch (error) {
      console.error('finance save failed', error);
      this.toast.show(`finance did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'save';
      }
    }
  }

  private async saveWorkTask(): Promise<void> {
    const title = formValue(document, '#m-ktitle');
    if (!title) return this.toast.show('add a title', 'err');
    const button = qs<HTMLButtonElement>('#m-ksave');
    button.disabled = true;
    try {
      const taskId = `k_${Date.now()}`;
      const media = await serializeMedia(state.workMediaPicks, label => { button.textContent = label; }, { folder: 'tasks', recordId: taskId });
      await saveTask({
        id: taskId,
        title,
        note: formValue(document, '#m-knote'),
        media,
        col: qs<HTMLSelectElement>('#m-kcol').value as WorkColumn,
        date: new Date().toISOString(),
        by: state.currentUser!.display
      });
      releasePicks(state.workMediaPicks);
      state.workMediaPicks = [];
      closeModal('modal-task');
      this.toast.show('added', 'ok');
    } catch (error) {
      console.error('work save failed', error);
      this.toast.show(`work did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    } finally {
      button.disabled = false;
      button.textContent = 'add work';
    }
  }

  private async saveWorkTaskDetail(): Promise<void> {
    if (!this.requireLiveList('tasks')) return;
    const task = state.tasks.find(item => item.id === state.selectedTaskId);
    if (!task) return this.toast.show('work not found', 'err');
    const title = formValue(document, '#m-kd-title');
    if (!title) return this.toast.show('add a title', 'err');
    const button = qs<HTMLButtonElement>('#m-kd-save');
    button.disabled = true;
    try {
      const addedMedia = await serializeMedia(state.workMediaPicks, label => { button.textContent = label; }, { folder: 'tasks', recordId: task.id });
      await saveTask({
        ...task,
        title,
        col: qs<HTMLSelectElement>('#m-kd-col').value as WorkColumn,
        note: formValue(document, '#m-kd-note'),
        media: [...(task.media || []), ...addedMedia]
      });
      releasePicks(state.workMediaPicks);
      state.workMediaPicks = [];
      closeModal('modal-task-detail');
      this.renderMainOnly();
      this.toast.show('work updated ✓', 'ok');
    } catch (error) {
      console.error('work update failed', error);
      this.toast.show(`work did not update: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    } finally {
      button.disabled = false;
      button.textContent = 'save work changes';
    }
  }

  private async moveTask(id: string, dir: number): Promise<void> {
    const task = state.tasks.find(item => item.id === id);
    if (!task) return;
    const order: WorkColumn[] = ['todo', 'doing', 'done'];
    const index = order.indexOf(task.col);
    const nextIndex = Math.max(0, Math.min(order.length - 1, index + dir));
    await updateTaskColumn(id, order[nextIndex]);
  }

  private trainDateKey(): string {
    return state.trainSelectedDate || sessionKey();
  }

  private trainExerciseKey(exerciseId: string): string {
    return `${this.trainDateKey()}:${exerciseId}`;
  }

  private getWorkoutSession(dateKey = this.trainDateKey()): WorkoutSession {
    const existing = state.workoutSessions.find(item => item.date === dateKey);
    if (existing) {
      return {
        ...existing,
        completed: { ...(existing.completed || {}) },
        logs: Object.fromEntries(
          Object.entries(existing.logs || {}).map(([key, value]) => [key, (value || []).map(row => ({ ...row }))])
        )
      };
    }
    return {
      date: dateKey,
      dayType: dayTypeFor(dateFromSessionKey(dateKey)),
      startedAt: new Date().toISOString(),
      completed: {},
      logs: {}
    };
  }

  private async upsertWorkoutSession(session: WorkoutSession): Promise<void> {
    await saveWorkoutSession(session);
    state.workoutSessions = [
      session,
      ...state.workoutSessions.filter(item => item.date !== session.date)
    ].sort((a, b) => b.date.localeCompare(a.date));
    saveCachedValue('workoutSessions', state.workoutSessions);
  }

  private async toggleTrainComplete(exerciseId: string): Promise<void> {
    if (state.currentUser?.role !== 'me') {
      this.toast.show('owner only', 'err');
      return;
    }
    if (!exerciseId) return;
    const session = this.getWorkoutSession();
    session.completed[exerciseId] = !session.completed[exerciseId];
    try {
      await this.upsertWorkoutSession(session);
      this.renderMainOnly();
    } catch (error) {
      console.error('train complete failed', error);
      this.toast.show(`train did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private async saveTrainLogInput(input: HTMLInputElement): Promise<void> {
    if (state.currentUser?.role !== 'me') return;
    const exerciseId = input.dataset.id || '';
    const field = input.dataset.field;
    const set = Number(input.dataset.set || 0);
    if (!exerciseId || (field !== 'weight' && field !== 'reps') || !set) return;
    const session = this.getWorkoutSession();
    const rows = [...(session.logs[exerciseId] || [])];
    let row = rows.find(item => item.set === set);
    if (!row) {
      row = { set };
      rows.push(row);
    }
    const raw = input.value.trim();
    if (raw) {
      const value = Number(raw);
      if (Number.isFinite(value)) row[field] = value;
    } else {
      delete row[field];
    }
    session.logs[exerciseId] = rows
      .filter(item => item.weight !== undefined || item.reps !== undefined)
      .sort((a, b) => a.set - b.set);
    try {
      await this.upsertWorkoutSession(session);
    } catch (error) {
      console.error('train log save failed', error);
      this.toast.show(`set log did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private async finishTrainSession(): Promise<void> {
    if (state.currentUser?.role !== 'me') {
      this.toast.show('owner only', 'err');
      return;
    }
    const session = this.getWorkoutSession();
    session.finishedAt = new Date().toISOString();
    try {
      await this.upsertWorkoutSession(session);
      this.renderMainOnly();
      this.toast.show('great job', 'ok');
    } catch (error) {
      console.error('train finish failed', error);
      this.toast.show(`session did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private resetEntryModal(): Promise<void> {
    releasePicks(state.mediaPicks);
    state.mediaPicks = [];
    state.selectedMood = '';
    return this.renderModalsOnly();
  }

  private handleMediaFiles(files: FileList | null): void {
    if (!files) return;
    Array.from(files).slice(0, 15 - state.mediaPicks.length).forEach(file => state.mediaPicks.push(fileToPick(file)));
    void this.paintMediaPreviews();
    qs<HTMLInputElement>('#m-efiles').value = '';
  }

  private removeMedia(index: number): void {
    URL.revokeObjectURL(state.mediaPicks[index]?.prev);
    state.mediaPicks.splice(index, 1);
    void this.paintMediaPreviews();
  }

  private resetWorkModal(): Promise<void> {
    releasePicks(state.workMediaPicks);
    state.workMediaPicks = [];
    return this.renderModalsOnly();
  }

  private handleWorkMediaFiles(files: FileList | null, previewId = 'm-kprev', inputId = 'm-kfiles'): void {
    if (!files) return;
    Array.from(files)
      .filter(file => file.type.startsWith('image/'))
      .slice(0, 8 - state.workMediaPicks.length)
      .forEach(file => state.workMediaPicks.push(fileToPick(file)));
    void this.paintWorkPreviews(previewId);
    qs<HTMLInputElement>(`#${inputId}`).value = '';
  }

  private removeWorkMedia(index: number): void {
    URL.revokeObjectURL(state.workMediaPicks[index]?.prev);
    state.workMediaPicks.splice(index, 1);
    void this.paintWorkPreviews('m-kprev', 'm-kd-prev');
  }

  private resetGameModal(): Promise<void> {
    releasePicks(state.gameMediaPicks);
    releasePicks(state.gameCoverPicks);
    state.gameMediaPicks = [];
    state.gameCoverPicks = [];
    return this.renderModalsOnly();
  }

  private handleGameCoverFiles(files: FileList | null, previewId = 'm-gcover-prev', inputId = 'm-gcover-file'): void {
    if (!files?.[0]) return;
    releasePicks(state.gameCoverPicks);
    state.gameCoverPicks = [fileToPick(files[0])];
    void this.paintGameCover(previewId);
    qs<HTMLInputElement>(`#${inputId}`).value = '';
  }

  private removeGameCover(index: number): void {
    URL.revokeObjectURL(state.gameCoverPicks[index]?.prev);
    state.gameCoverPicks.splice(index, 1);
    void this.paintGameCover('m-gcover-prev', 'm-gd-cover-prev');
  }

  private handleGameMediaFiles(files: FileList | null, previewId = 'm-gprev', inputId = 'm-gfiles'): void {
    if (!files) return;
    Array.from(files).slice(0, 12 - state.gameMediaPicks.length).forEach(file => state.gameMediaPicks.push(fileToPick(file)));
    void this.paintGameMedia(previewId);
    qs<HTMLInputElement>(`#${inputId}`).value = '';
  }

  private removeGameMedia(index: number): void {
    URL.revokeObjectURL(state.gameMediaPicks[index]?.prev);
    state.gameMediaPicks.splice(index, 1);
    void this.paintGameMedia('m-gprev', 'm-gd-prev');
  }

  private async saveAtlasEntry(): Promise<void> {
    const title = formValue(document, '#m-et');
    const body = formValue(document, '#m-eb');
    if (!title) return this.toast.show('add a title', 'err');
    if (!body) return this.toast.show('write something', 'err');
    const button = qs<HTMLButtonElement>('#m-save');
    button.disabled = true;
    try {
      const entryId = Date.now();
      const media = await serializeMedia(state.mediaPicks, label => { button.textContent = label; }, { folder: 'entries', recordId: String(entryId) });
      button.textContent = 'saving...';
      const entry: AtlasEntry = {
        id: entryId,
        who: state.currentUser!.role,
        section: qs<HTMLSelectElement>('#m-esection').value as AtlasSection,
        title,
        body,
        thought: formValue(document, '#m-eth'),
        media,
        mood: state.selectedMood,
        tags: formValue(document, '#m-etg').split(',').map(tag => tag.trim()).filter(Boolean),
        date: new Date().toISOString()
      };
      await saveEntryApi(entry);
      const existing = state.entries.findIndex(item => String(item.id) === String(entry.id));
      if (existing >= 0) state.entries.splice(existing, 1, entry);
      else state.entries.unshift(entry);
      releasePicks(state.mediaPicks);
      state.mediaPicks = [];
      closeModal('modal-entry');
      state.activePage = 'atlas';
      this.renderMainOnly();
      this.toast.show('saved ✓', 'ok');
    } catch (error) {
      console.error('entry save failed', error);
      this.toast.show(`entry did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    } finally {
      button.disabled = false;
      button.textContent = 'save entry ✦';
    }
  }

  private refreshEntriesList(): void {
    void import('./pages/AtlasPage').then(({ filteredEntries, renderEntriesList }) => {
      morphNode('#entries-list', renderEntriesList(state, filteredEntries(state)));
    });
  }

  private async paintSlot(ids: string[], html: string): Promise<void> {
    for (const id of ids) {
      const node = document.getElementById(id);
      if (node) morphHtml(node, html);
    }
  }

  private async paintFunPreviews(): Promise<void> {
    const { renderFunPreviews } = await import('./pages/FunPage');
    await this.paintSlot(['fun-previews'], renderFunPreviews(state));
  }

  private async paintMediaPreviews(): Promise<void> {
    const { renderMediaPreviews } = await import('./pages/AtlasPage');
    await this.paintSlot(['m-eprev'], renderMediaPreviews(state));
  }

  private async paintWorkPreviews(...ids: string[]): Promise<void> {
    const { renderWorkMediaPreviews } = await import('./pages/WorkPage');
    await this.paintSlot(ids, renderWorkMediaPreviews(state));
  }

  private async paintGameCover(...ids: string[]): Promise<void> {
    const { renderGameCoverPreview } = await import('./pages/GamesPage');
    await this.paintSlot(ids, renderGameCoverPreview(state));
  }

  private async paintGameMedia(...ids: string[]): Promise<void> {
    const { renderGameMediaPreviews } = await import('./pages/GamesPage');
    await this.paintSlot(ids, renderGameMediaPreviews(state));
  }

  private async saveGame(): Promise<void> {
    if (!this.requireLiveList('games')) return;
    const name = formValue(document, '#m-gname');
    if (!name) return this.toast.show('add a name', 'err');
    const button = qs<HTMLButtonElement>('#m-gsave');
    button.disabled = true;
    const palette = [['#7c3aed', '#22d3ee'], ['#f472b6', '#7c3aed'], ['#22c55e', '#0ea5e9'], ['#f59e0b', '#ef4444'], ['#06b6d4', '#3b82f6']];
    const colors = palette[Math.floor(Math.random() * palette.length)];
    try {
      const gameId = `g_${Date.now()}`;
      const media = await serializeMedia(state.gameMediaPicks, label => { button.textContent = label; }, { folder: 'games', recordId: gameId });
      const coverPick = state.gameCoverPicks[0];
      const uploadedCover = coverPick ? await uploadGameCover(coverPick, gameId, label => { button.textContent = label; }) : '';
      const coverThumb = coverPick ? await compressImage(coverPick.file, 480, 0.72) : '';
      button.textContent = 'saving...';
      const game: Game = {
        id: gameId,
        name,
        platform: qs<HTMLSelectElement>('#m-gplat').value,
        status: qs<HTMLSelectElement>('#m-gstatus').value as GameStatus,
        cover: uploadedCover || formValue(document, '#m-gcover'),
        ...(coverThumb ? { coverThumb } : {}),
        url: formValue(document, '#m-gurl'),
        clips: this.parseLines(formValue(document, '#m-gclips')),
        story: formValue(document, '#m-gstory'),
        media,
        now: checked(document, '#m-gnow'),
        c1: colors[0],
        c2: colors[1],
        date: new Date().toISOString(),
        by: state.currentUser!.role
      };
      await saveGameApi(game, state.games);
      releasePicks(state.gameMediaPicks);
      releasePicks(state.gameCoverPicks);
      state.gameMediaPicks = [];
      state.gameCoverPicks = [];
      closeModal('modal-game');
      this.toast.show('game added ✓', 'ok');
    } catch (error) {
      console.error('game save failed', error);
      this.toast.show(`game did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    } finally {
      button.disabled = false;
      button.textContent = 'add game';
    }
  }

  private async saveGameDetail(): Promise<void> {
    if (!this.requireLiveList('games')) return;
    const game = state.games.find(item => item.id === state.selectedGameId);
    if (!game) return this.toast.show('game not found', 'err');
    const button = qs<HTMLButtonElement>('#m-gd-save');
    button.disabled = true;
    try {
      const addedMedia = await serializeMedia(state.gameMediaPicks, label => { button.textContent = label; }, { folder: 'games', recordId: game.id });
      const coverPick = state.gameCoverPicks[0];
      const uploadedCover = coverPick ? await uploadGameCover(coverPick, game.id, label => { button.textContent = label; }) : '';
      const coverThumb = coverPick ? await compressImage(coverPick.file, 480, 0.72) : '';
      button.textContent = 'saving...';
      const updated: Game = {
        ...game,
        platform: qs<HTMLSelectElement>('#m-gd-plat').value,
        status: qs<HTMLSelectElement>('#m-gd-status').value as GameStatus,
        now: checked(document, '#m-gd-now'),
        url: formValue(document, '#m-gd-url'),
        cover: uploadedCover || formValue(document, '#m-gd-cover'),
        ...(coverThumb ? { coverThumb } : {}),
        clips: this.parseLines(formValue(document, '#m-gd-clips')),
        story: formValue(document, '#m-gd-story'),
        media: [...(game.media || []), ...addedMedia]
      };
      await saveGameApi(updated, state.games);
      releasePicks(state.gameMediaPicks);
      releasePicks(state.gameCoverPicks);
      state.gameMediaPicks = [];
      state.gameCoverPicks = [];
      state.selectedGameId = updated.id;
      state.gameDetailEditing = false;
      closeModal('modal-game-detail');
      this.renderMainOnly();
      this.toast.show('game updated ✓', 'ok');
    } catch (error) {
      console.error('game update failed', error);
      this.toast.show(`game did not update: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    } finally {
      button.disabled = false;
      button.textContent = 'save game changes';
    }
  }

  private async saveQotd(): Promise<void> {
    const role = state.currentUser?.role;
    if (!role) return this.toast.show('sign in first', 'err');
    const text = state.qotdDraft.trim();
    if (!text) return this.toast.show('write your answer first', 'err');
    const dateKey = localDateKey();
    const existing = state.qotdDays.find(day => day.date === dateKey);
    if (hasQotdAnswer(existing?.[role])) return this.toast.show('your answer is already locked for today', 'err');
    const picked = questionForDate(dateKey);
    const question = existing?.q || picked.q;
    const category = existing?.category || picked.category;
    try {
      await saveQotdAnswer(dateKey, role, text, question, category);
      state.qotdDraft = '';
      this.toast.show('answer locked ✓', 'ok');
    } catch (error) {
      console.error('daily question save failed', error);
      this.toast.show(`answer did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private async voteQotd(dateKey: string, next: boolean): Promise<void> {
    const role = state.currentUser?.role;
    if (!role) return this.toast.show('sign in first', 'err');
    const day = state.qotdDays.find(item => item.date === dateKey);
    if (!day || !hasQotdAnswer(day.me) || !hasQotdAnswer(day.her)) return this.toast.show('both answers need to be saved first', 'err');
    try {
      await voteQotd(dateKey, role, next);
      this.toast.show(next ? '+2 vote saved' : 'vote removed', 'ok');
    } catch (error) {
      console.error('daily question vote failed', error);
      this.toast.show(`vote did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private async saveHer(): Promise<void> {
    if (state.currentUser?.role !== 'me') return this.toast.show('owner only', 'err');
    const email = formValue(document, '#her-email').toLowerCase();
    const display = formValue(document, '#her-name') || 'Her';
    if (!email || !email.includes('@')) return this.toast.show('enter a valid email', 'err');
    if (email === state.currentUser.email) return this.toast.show("that's your own email", 'err');
    await saveHerConfig({ email, display, addedBy: state.currentUser.email, addedAt: new Date().toISOString() });
    this.toast.show('saved — she can sign in now', 'ok');
  }

  private async saveTimezones(): Promise<void> {
    if (state.currentUser?.role !== 'me') return this.toast.show('owner only', 'err');
    const config: TimezoneConfig = {
      meCity: optionalFormValue('#tz-me-city') || DEFAULT_TIMEZONE_CONFIG.meCity,
      meTz: optionalFormValue('#tz-me-tz') || DEFAULT_TIMEZONE_CONFIG.meTz,
      herCity: optionalFormValue('#tz-her-city') || DEFAULT_TIMEZONE_CONFIG.herCity,
      herTz: optionalFormValue('#tz-her-tz') || DEFAULT_TIMEZONE_CONFIG.herTz
    };
    if (!isValidTimezone(config.meTz)) return this.toast.show(`invalid timezone: ${config.meTz}`, 'err');
    if (!isValidTimezone(config.herTz)) return this.toast.show(`invalid timezone: ${config.herTz}`, 'err');
    try {
      await saveTimezoneConfigApi(config);
      state.timezoneConfig = mergeTimezoneConfig(config);
      saveCachedValue('timezoneConfig', state.timezoneConfig);
      this.renderMainOnly();
      this.toast.show('long-distance clocks saved', 'ok');
    } catch (error) {
      console.error('timezone save failed', error);
      this.toast.show(`clocks did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private async saveNextVisit(): Promise<void> {
    const role = state.currentUser?.role;
    if (!role) return this.toast.show('sign in first', 'err');
    const date = optionalFormValue('#next-visit-date');
    if (!date) return this.toast.show('pick a visit date', 'err');
    const note = optionalFormValue('#next-visit-note');
    const visit: NextVisit = {
      date,
      setBy: role,
      setAt: new Date().toISOString()
    };
    if (note) visit.note = note;
    try {
      await saveNextVisitApi(visit);
      state.nextVisit = visit;
      saveCachedValue('nextVisit', state.nextVisit);
      this.renderMainOnly();
      this.toast.show('next visit saved', 'ok');
    } catch (error) {
      console.error('next visit save failed', error);
      this.toast.show(`visit did not save: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private async clearNextVisit(): Promise<void> {
    try {
      await clearNextVisitApi();
      state.nextVisit = null;
      saveCachedValue('nextVisit', state.nextVisit);
      this.renderMainOnly();
      this.toast.show('next visit cleared', 'ok');
    } catch (error) {
      console.error('next visit clear failed', error);
      this.toast.show(`visit did not clear: ${error instanceof Error ? error.message : 'check Firebase rules'}`, 'err');
    }
  }

  private parseLines(value: string): string[] {
    return value.split(/\n|,/).map(line => line.trim()).filter(Boolean);
  }

  private txnTypeForKind(kind: FinanceKind): Transaction['type'] {
    return kind === 'spending' || kind === 'subway_expense' ? 'out' : 'in';
  }

  private async loadRoseGreeting(): Promise<void> {
    const user = state.currentUser;
    if (!user) return;
    const now = new Date();
    let text: string;
    try { text = await roseGreeting(user.display, now.getHours(), now.toLocaleDateString('en-US', { weekday: 'long' })); }
    catch { text = `hi ${user.display.toLowerCase()}. good to see you.`; }
    if (state.currentUser !== user || state.roseGreeting === text) return;
    state.roseGreeting = text;
    if (state.activePage === 'home') this.renderMainOnly();
  }

  private async ensureRoseWeekly(): Promise<void> {
    const now = new Date();
    const user = state.currentUser;
    if (now.getDay() !== 0 || !user) return;
    const weekKey = isoWeekKey(now);
    try {
      const existing = await getWeekly(weekKey);
      if (!existing && state.currentUser === user) {
        const text = await roseWeekly();
        if (state.currentUser === user) await saveWeekly(weekKey, text);
      }
    } catch (error) { console.warn('rose weekly failed', error); }
  }

  private async markTodayQotdSeen(): Promise<void> {
    const role = state.currentUser?.role;
    if (!role) return;
    const dateKey = localDateKey();
    const existing = state.qotdDays.find(day => day.date === dateKey);
    if (existing?.[role]?.seenAt) return;
    const picked = questionForDate(dateKey);
    try {
      await markQotdSeen(dateKey, role, existing?.q || picked.q, existing?.category || picked.category);
    } catch (error) {
      console.warn('Could not mark Us question as seen', error);
    }
  }

}

function storeLabel(store?: Transaction['store']): string {
  if (store === 'walmart') return 'Walmart';
  if (store === 'maple_grove') return 'Maple Grove';
  if (store === 'brooklyn_park') return 'Brooklyn Park';
  return 'Subway';
}

function driveOwnerLabel(owner: DriveOwner): string {
  if (owner === 'me_work') return 'Mit work';
  if (owner === 'parents') return 'Parents';
  if (owner === 'her') return 'Shrushti';
  return 'Mit personal';
}

const FUN_DB_NAME = 'mitpatel_fun_vault';
const FUN_DB_STORE = 'media';
const INLINE_FUN_FALLBACK_LIMIT = 18 * 1024 * 1024;
const PRIVATE_DATA_CHUNK_SIZE = 900 * 1024;

async function buildFunPack(
  id: string,
  title: string,
  owner: FunOwner,
  picks: MediaPick[],
  savedFiles: File[],
  uploaded: Array<{ storagePath?: string; data?: string; dataChunks?: string[] }>,
  by?: FunPack['by']
): Promise<FunPack> {
  const files: FunSavedMedia[] = [];
  for (let i = 0; i < picks.length; i += 1) {
    files.push(await mediaPickToSavedMedia(picks[i], savedFiles[i], uploaded[i]));
  }
  return {
    id,
    owner,
    title,
    date: new Date().toISOString(),
    by,
    files
  };
}

async function mediaPickToSavedMedia(
  pick: MediaPick,
  savedFile?: File,
  uploaded?: { storagePath?: string; data?: string; dataChunks?: string[] }
): Promise<FunSavedMedia> {
  const mediaFile = savedFile || pick.file;
  const storageKey = `fun_media_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const base: FunSavedMedia = {
    type: pick.type,
    name: mediaFile.name || pick.name,
    size: mediaFile.size
  };
  if (uploaded?.data) base.data = uploaded.data;
  if (uploaded?.dataChunks?.length) base.dataChunks = uploaded.dataChunks;
  if (uploaded?.storagePath) base.storagePath = uploaded.storagePath;
  try {
    await putFunBlob(storageKey, mediaFile);
    base.storageKey = storageKey;
  } catch {
    // If browser storage refuses the file, still keep the visible history card.
  }
  try {
    const preview = pick.type === 'image'
      ? await imageFileToThumb(mediaFile)
      : await videoFileToThumb(mediaFile);
    return preview ? { ...base, preview } : base;
  } catch {
    return base;
  }
}

async function fileToPrivateData(file: File): Promise<{ data?: string; dataChunks?: string[] }> {
  const dataUrl = await fileToDataUrl(file);
  if (dataUrl.length <= PRIVATE_DATA_CHUNK_SIZE) return { data: dataUrl };
  return { dataChunks: chunkString(dataUrl, PRIVATE_DATA_CHUNK_SIZE) };
}

function fileToDataUrl(file: File): Promise<string> {
  if (file.size > INLINE_FUN_FALLBACK_LIMIT) {
    const mb = Math.round((file.size / 1024 / 1024) * 10) / 10;
    throw new Error(`Firebase Storage did not start and "${file.name}" is ${mb} MB. Try a smaller video or update Firebase Storage rules.`);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = event => resolve(String(event.target?.result || ''));
    reader.onerror = () => reject(reader.error || new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function chunkString(value: string, size: number): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += size) {
    chunks.push(value.slice(i, i + size));
  }
  return chunks;
}

function openFunDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(FUN_DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(FUN_DB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open Fun vault storage'));
  });
}

async function putFunBlob(key: string, blob: Blob): Promise<void> {
  const db = await openFunDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FUN_DB_STORE, 'readwrite');
    tx.objectStore(FUN_DB_STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not save Fun vault media'));
  });
  db.close();
}

async function getFunBlob(key: string): Promise<Blob | null> {
  const db = await openFunDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(FUN_DB_STORE, 'readonly');
    const request = tx.objectStore(FUN_DB_STORE).get(key);
    request.onsuccess = () => resolve((request.result as Blob | undefined) || null);
    request.onerror = () => reject(request.error || new Error('Could not open Fun vault media'));
  });
  db.close();
  return blob;
}

async function deleteFunBlob(key: string): Promise<void> {
  const db = await openFunDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FUN_DB_STORE, 'readwrite');
    tx.objectStore(FUN_DB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not delete Fun vault media'));
  });
  db.close();
}

function imageFileToThumb(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const max = 420;
      let { width, height } = img;
      if (width > max || height > max) {
        if (width > height) {
          height = Math.round((height * max) / width);
          width = max;
        } else {
          width = Math.round((width * max) / height);
          height = max;
        }
      }
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.58));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read ${file.name}`));
    };
    img.src = url;
  });
}

function videoFileToThumb(file: File): Promise<string> {
  return new Promise(resolve => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    let settled = false;
    const finish = (preview = '') => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(preview);
    };
    const draw = () => {
      try {
        const canvas = document.createElement('canvas');
        const width = video.videoWidth || 420;
        const height = video.videoHeight || 260;
        const max = 420;
        const scale = Math.min(1, max / Math.max(width, height));
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/jpeg', 0.58));
      } catch {
        finish();
      }
    };
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.addEventListener('loadeddata', draw, { once: true });
    video.addEventListener('error', () => finish(), { once: true });
    window.setTimeout(() => finish(), 1800);
    video.src = url;
    video.load();
  });
}

function isEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizedDocName(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed || fallback;
}

function formatPdfDate(date: string): string {
  return new Date(date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/`/g, '&#096;');
}

/**
 * Full-size game cover: saved to Firebase Storage like other media, so the
 * games list no longer carries a 900px base64 image per game. Falls back to
 * the old inline cover if Storage refuses.
 */
async function uploadGameCover(pick: MediaPick, gameId: string, onProgress: (label: string) => void): Promise<string> {
  const [cover] = await serializeMedia([pick], onProgress, { folder: 'games', recordId: `${gameId}-cover` });
  return cover ? mediaSrc(cover) : '';
}

/**
 * Entries/tasks/games can carry embedded base64 photos and clips (and
 * funPacks carry base64 file data), sometimes several MB per record. This
 * cache exists only so the UI has something to paint before the live
 * Firebase listener delivers its first snapshot — it doesn't need the
 * media itself, and JSON.stringify-ing + writing that much data into
 * localStorage on every single snapshot (for every page, all the time)
 * was a steady source of jank. Strip the heavy fields before caching;
 * the live, in-memory state (and Firebase) still carries the real data.
 */
function stripHeavyCacheFields(item: Record<string, unknown>): Record<string, unknown> {
  const light: Record<string, unknown> = { ...item };
  delete light.media;
  delete light.coverThumb;
  if (Array.isArray(light.files)) {
    light.files = (light.files as Array<Record<string, unknown>>).map(file => {
      const lightFile = { ...file };
      delete lightFile.data;
      delete lightFile.dataChunks;
      return lightFile;
    });
  }
  return light;
}

function saveCachedList<TPath extends DataPath>(path: TPath, items: DataMap[TPath][]): void {
  try {
    const light = items.map(item => stripHeavyCacheFields(item as unknown as Record<string, unknown>));
    localStorage.setItem(`mitpatel_cache_${path}_v1`, JSON.stringify(light));
  } catch {
    // Cache is only a display fallback; Firebase remains the source of truth.
  }
}

function loadCachedList<TPath extends DataPath>(path: TPath): DataMap[TPath][] {
  try {
    return JSON.parse(localStorage.getItem(`mitpatel_cache_${path}_v1`) || '[]') as DataMap[TPath][];
  } catch {
    return [];
  }
}

function saveCachedValue<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`mitpatel_cache_${key}_v1`, JSON.stringify(value));
  } catch {
    // Cache is only a display fallback; Firebase remains the source of truth.
  }
}

function loadCachedValue<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`mitpatel_cache_${key}_v1`);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}

function optionalFormValue(selector: string): string {
  return (document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selector)?.value || '').trim();
}

function parseMoney(value: string): number {
  return Number.parseFloat(value.replace(/[$,\s]/g, ''));
}

function safeFileBase(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'fun-memory';
}

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function downloadFiles(files: File[]): void {
  files.forEach((file, index) => {
    window.setTimeout(() => downloadFile(file), index * 250);
  });
}
