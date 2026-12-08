import type { AppState } from '../state/appState';
import type { PageId } from '../types/models';

type RouteRenderer = (state: AppState) => string;

export const ROUTES: PageId[] = ['home', 'finance', 'work', 'atlas', 'games', 'us', 'train', 'whoop', 'documents', 'fun', 'settings'];

const ready = new Map<PageId, RouteRenderer>();
const pending = new Map<PageId, Promise<void>>();

function load(page: PageId): Promise<RouteRenderer> {
  switch (page) {
    case 'finance': return import('./FinancePage').then(mod => mod.renderFinancePage);
    case 'work': return import('./WorkPage').then(mod => mod.renderWorkPage);
    case 'atlas': return import('./AtlasPage').then(mod => mod.renderAtlasPage);
    case 'games': return import('./GamesPage').then(mod => mod.renderGamesPage);
    case 'us': return import('./UsPage').then(mod => mod.renderUsPage);
    case 'train': return import('./TrainPage').then(mod => mod.renderTrainPage);
    case 'whoop': return import('./WhoopPage').then(mod => state => mod.renderWhoopPage({
      role: state.currentUser?.role,
      status: state.whoopStatus,
      summary: state.whoop,
      notice: state.whoopNotice,
      reason: state.whoopReason
    }, state.whoopTab));
    case 'documents': return import('./DocumentsPage').then(mod => mod.renderDocumentsPage);
    case 'fun': return import('./FunPage').then(mod => mod.renderFunPage);
    case 'settings': return import('./SettingsPage').then(mod => mod.renderSettingsPage);
    case 'home':
    default: return import('./HomePage').then(mod => mod.renderHomePage);
  }
}

/** Start the route chunk download. Repeated calls share one in-flight import. */
export function prefetchRoute(page: PageId): void {
  void ensureRoute(page);
}

export function ensureRoute(page: PageId): Promise<void> {
  if (ready.has(page)) return Promise.resolve();
  const existing = pending.get(page);
  if (existing) return existing;
  const job = load(page).then(render => {
    ready.set(page, render);
    pending.delete(page);
  }).catch(error => {
    pending.delete(page);
    throw error;
  });
  pending.set(page, job);
  return job;
}

/** Render a route that has already been loaded. Null means the chunk is still on the way. */
export function renderRoute(state: AppState): string | null {
  const render = ready.get(state.activePage);
  return render ? render(state) : null;
}
