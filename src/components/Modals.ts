import type { AppState } from '../state/appState';
import { renderModalShell } from './ModalShell';

export async function renderModals(state: AppState): Promise<string> {
  const [atlas, finance, work, games] = await Promise.all([
    import('../pages/AtlasPage'),
    import('../pages/FinancePage'),
    import('../pages/WorkPage'),
    import('../pages/GamesPage')
  ]);
  return `${atlas.renderEntryModal(state)}${finance.renderTxnModal(state.txnKind)}${work.renderTaskModal(state)}${work.renderTaskDetailModal(state)}${games.renderGameModal(state)}${games.renderGameDetailModal(state)}
    ${renderModalShell()}`;
}
