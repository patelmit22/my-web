import type { WhoopSummary } from '../api/whoop';
import { esc } from '../utils/sanitize';
import { hasWhoopReadings, homeWhoopCopy, recoveryShort, sleepShort } from '../utils/whoopBands';

export interface WhoopView {
  role: string | undefined;
  status: 'idle' | 'loading' | 'ready' | 'error';
  summary: WhoopSummary | null;
  notice: 'connected' | 'error' | null;
  reason: string | null;
}

export function whoopReasonCode(view: WhoopView): string | null {
  const detail = view.summary && !view.summary.connected ? view.summary.detail : null;
  const fallback = view.summary && !view.summary.connected ? view.summary.reason : null;
  const code = detail || (view.notice === 'error' ? view.reason : null) || fallback;
  return code && /^[a-z0-9_]{1,40}$/.test(code) ? code : null;
}

export function renderHomeWhoop(view: WhoopView): string {
  if (view.role !== 'me') return '';
  return `<section class="whoop-row" aria-label="WHOOP">${homeBody(view)}</section>`;
}

export function renderTrainWhoop(view: WhoopView): string {
  if (view.role !== 'me') return '';
  return `<section class="whoop-today" aria-label="WHOOP today">${trainBody(view)}</section>`;
}

function homeBody(view: WhoopView): string {
  if (view.status === 'loading' || view.status === 'idle') {
    return quiet('Checking WHOOP…');
  }
  if (view.status === 'error') {
    return quiet('WHOOP is quiet right now. The rest of home is right here.');
  }
  if (!view.summary?.connected) {
    const retry = view.notice === 'error' || view.summary?.reason === 'revoked';
    return `<article class="glass whoop-connect">
      <div>
        <span>WHOOP</span>
        <strong>${retry ? 'Reconnect WHOOP' : 'Connect WHOOP'}</strong>
        <p>${retry ? `That connection did not finish. You can try again.${reasonNote(view)}` : 'A quiet read of sleep, recovery, and heart.'}</p>
      </div>
      <button type="button" class="btn-ghost" data-action="whoop-connect">${retry ? 'Try again' : 'Connect WHOOP'}</button>
    </article>`;
  }
  const days = view.summary.days || [];
  if (!hasWhoopReadings(days)) {
    return quietLink('WHOOP is connected. The next night will show up here.');
  }
  const copy = homeWhoopCopy(days);
  return `<div class="whoop-cards">
    ${card('sleep', 'Sleep', copy.sleepBand, copy.sleep, moon())}
    ${card('recovery', 'Recovery', copy.recoveryBand, copy.recovery, leaf())}
    ${card('heart', 'Heart', copy.heartBand, copy.heart, heart())}
  </div>`;
}

function trainBody(view: WhoopView): string {
  if (view.status === 'loading' || view.status === 'idle') {
    return `<p>Checking WHOOP…</p>`;
  }
  if (view.status === 'error') {
    return `<p>WHOOP is quiet right now. Today's training is still here.</p>`;
  }
  if (!view.summary?.connected) {
    const retry = view.notice === 'error' || view.summary?.reason === 'revoked';
    return `<p>${retry ? `WHOOP did not connect.${reasonNote(view)}` : 'Connect WHOOP to see today\'s recovery and sleep.'}</p>
      <button type="button" class="btn-ghost" data-action="whoop-connect">${retry ? 'Try again' : 'Connect WHOOP'}</button>`;
  }
  const days = view.summary.days || [];
  if (!hasWhoopReadings(days)) {
    return `<p>WHOOP is connected. Today's scores will land after the next night.</p>
      <button type="button" class="btn-ghost" data-action="nav" data-page="whoop">Open full WHOOP page</button>`;
  }
  const copy = homeWhoopCopy(days);
  return `<div class="whoop-today__facts">
      <span><i aria-hidden="true"></i>Recovery <strong class="is-${copy.recoveryBand}">${esc(recoveryShort(copy.recoveryBand))}</strong></span>
      <span><i aria-hidden="true"></i>Sleep <strong class="is-${copy.sleepBand}">${esc(sleepShort(copy.sleepBand))}</strong></span>
    </div>
    <button type="button" class="btn-ghost" data-action="nav" data-page="whoop">Open full WHOOP page</button>`;
}

function card(kind: string, label: string, band: string, words: string, icon: string): string {
  return `<a class="glass whoop-card whoop-card--${kind} is-${band}" href="#whoop" data-action="nav" data-page="whoop">
    <span class="whoop-card__icon" aria-hidden="true">${icon}</span>
    <span class="whoop-card__label">${label}</span>
    <span class="whoop-card__words">${esc(words)}</span>
    <span class="whoop-card__more">View WHOOP →</span>
  </a>`;
}

function reasonNote(view: WhoopView): string {
  const code = whoopReasonCode(view);
  return code ? ` <span class="whoop-reason">(${esc(code)})</span>` : '';
}

function quiet(text: string): string {
  return `<p class="whoop-quiet">${esc(text)}</p>`;
}

function quietLink(text: string): string {
  return `<a class="glass whoop-quiet-link" href="#whoop" data-action="nav" data-page="whoop">${esc(text)} <span>View WHOOP →</span></a>`;
}

function moon(): string {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5z"/></svg>';
}

function leaf(): string {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 19c8 0 14-6 14-14-8 0-14 6-14 14z"/><path d="M8 16c2-3 5-6 9-8"/></svg>';
}

function heart(): string {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z"/></svg>';
}
