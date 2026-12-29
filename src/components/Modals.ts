import type { AppState } from '../state/appState';

export function renderModalShell(): string {
  return `<div class="lb" id="lb" data-action="close-lightbox"><button class="lb-x" data-action="close-lightbox">×</button><button class="lb-nav lb-p" data-action="lightbox-nav" data-dir="-1">‹</button><img class="lb-img" id="lb-img"><button class="lb-nav lb-n" data-action="lightbox-nav" data-dir="1">›</button></div>
    <div class="toast" id="toast"></div>`;
}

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
