import type { WhoopSummary, WhoopWorkout } from '../api/whoop';
import { localDateKey } from '../data/qotdQuestions';
import { esc } from '../utils/sanitize';
import {
  formatDuration,
  formatHrvDelta,
  formatWhoopDate,
  greenRecoveryStreak,
  hasWhoopReadings,
  homeWhoopCopy,
  hrvVersusAverage,
  quoteForDate,
  recoveryShort,
  sleepShort,
  weekStrain
} from '../utils/whoopBands';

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
  // "not_linked" is the normal, expected state before WHOOP is ever connected —
  // the surrounding copy already says "Connect WHOOP", so showing the raw
  // code alongside it just reads like a leaked debug value. Only surface a
  // code for genuinely unexpected reasons.
  if (code === 'not_linked') return null;
  return code && /^[a-z0-9_]{1,40}$/.test(code) ? code : null;
}

export function renderHomeWhoop(view: WhoopView, options?: { today?: string; visitDate?: string | null }): string {
  if (view.role !== 'me') return '';
  const today = options?.today || localDateKey();
  return `<section class="home-bento" aria-label="Today">${homeGrid(view, today, options?.visitDate || null)}</section>`;
}

export function renderTrainWhoop(view: WhoopView): string {
  if (view.role !== 'me') return '';
  return `<section class="whoop-today" aria-label="WHOOP today">${trainBody(view)}</section>`;
}

function homeGrid(view: WhoopView, today: string, visitDate: string | null): string {
  return `${whoopTile(view)}
    ${calendarTile(today, visitDate)}
    ${streakTile(view, today)}
    ${quoteTile(today)}
    ${heartSparkTile(view)}
    ${motivationTile(view)}`;
}

function whoopTile(view: WhoopView): string {
  if (view.status === 'loading' || view.status === 'idle') {
    return `<article class="glass bento-tile bento-whoop"><p class="bento-kicker">WHOOP · TODAY</p><p class="bento-empty">Checking WHOOP…</p></article>`;
  }
  if (view.status === 'error') {
    return `<article class="glass bento-tile bento-whoop"><p class="bento-kicker">WHOOP · TODAY</p><p class="bento-empty">WHOOP is quiet right now.${reasonNote(view)}</p></article>`;
  }
  if (!view.summary?.connected) {
    const retry = view.notice === 'error' || view.summary?.reason === 'revoked';
    return `<article class="glass bento-tile bento-whoop">
      <p class="bento-kicker">WHOOP · TODAY</p>
      <p class="bento-empty">${retry ? `That connection did not finish.${reasonNote(view)}` : 'Connect WHOOP to fill today’s numbers.'}</p>
      <button type="button" class="bento-open" data-action="whoop-connect">${retry ? 'Try again' : 'Connect WHOOP'}</button>
    </article>`;
  }
  const days = view.summary.days || [];
  if (!hasWhoopReadings(days)) {
    return `<article class="glass bento-tile bento-whoop"><p class="bento-kicker">WHOOP · TODAY</p><p class="bento-empty">WHOOP is connected. The next night will show up here.</p><a class="bento-open" href="#whoop" data-action="nav" data-page="whoop">Open full WHOOP page &gt;</a></article>`;
  }
  const latest = days[0];
  const copy = homeWhoopCopy(days);
  const workout = latestWorkout(view.summary.workouts || []);
  return `<article class="glass bento-tile bento-whoop">
    <p class="bento-kicker">WHOOP · TODAY</p>
    <div class="bento-stats">
      ${statTile('Recovery', percent(latest.recovery?.score), copy.recovery)}
      ${statTile('Sleep', formatDuration(latest.sleep?.durationMilli) || '—', latest.sleep?.performance == null ? 'Performance waiting' : `${Math.round(latest.sleep.performance)}% performance`)}
      ${statTile('Resting HR', latest.recovery?.restingHr == null ? '—' : String(Math.round(latest.recovery.restingHr)), latest.recovery?.hrvRmssdMilli == null ? 'HRV waiting' : `HRV ${Math.round(latest.recovery.hrvRmssdMilli)} ms`)}
    </div>
    ${workout ? `<p class="bento-last">Last workout: ${esc(workout)}</p>` : '<p class="bento-last">No workout in the last week.</p>'}
    <a class="bento-open" href="#whoop" data-action="nav" data-page="whoop">Open full WHOOP page &gt;</a>
  </article>`;
}

function statTile(caption: string, value: string, note: string): string {
  return `<div class="bento-stat"><strong>${value}</strong><span>${esc(caption)}</span><small>${esc(note)}</small></div>`;
}

function calendarTile(today: string, visitDate: string | null): string {
  const [year, month] = today.split('-').map(Number);
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: string[] = [];
  for (let i = 0; i < first; i += 1) cells.push('<span></span>');
  for (let day = 1; day <= days; day += 1) {
    const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const classes = ['bento-day'];
    if (key === today) classes.push('is-today');
    if (visitDate === key) classes.push('has-event');
    cells.push(`<span class="${classes.join(' ')}">${day}${visitDate === key ? '<i></i>' : ''}</span>`);
  }
  return `<article class="glass bento-tile bento-cal"><p class="bento-kicker bento-kicker--violet">${esc(label)}</p><div class="bento-cal__week"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div><div class="bento-cal__grid">${cells.join('')}</div></article>`;
}

function streakTile(view: WhoopView, today: string): string {
  const days = view.summary?.connected ? (view.summary.days || []) : [];
  const streak = greenRecoveryStreak(days.map(day => ({ date: day.date, score: day.recovery?.score ?? null })), today);
  return `<article class="glass bento-tile bento-streak"><p class="bento-kicker bento-kicker--mint">Streak</p><strong>${streak}</strong><span>Green-recovery streak</span></article>`;
}

function quoteTile(today: string): string {
  return `<article class="glass bento-tile bento-quote"><p class="bento-kicker bento-kicker--amber">Today</p><p>${esc(quoteForDate(today))}</p></article>`;
}

function heartSparkTile(view: WhoopView): string {
  const days = [...(view.summary?.connected ? view.summary.days || [] : [])].reverse();
  const values = days.map(day => day.recovery?.restingHr ?? null);
  return `<article class="glass bento-tile bento-hr"><p class="bento-kicker bento-kicker--mint">Resting HR</p>${miniSpark(values, 'Resting heart rate, 7 days')}</article>`;
}

function motivationTile(view: WhoopView): string {
  const days = view.summary?.connected ? (view.summary.days || []) : [];
  const latest = days[0]?.recovery?.hrvRmssdMilli ?? null;
  const earlier = days.slice(1).map(day => day.recovery?.hrvRmssdMilli ?? null);
  const delta = hrvVersusAverage(latest, earlier);
  const strain = weekStrain(days.map(day => day.strain));
  const text = delta != null ? formatHrvDelta(delta) : strain != null ? `Strain this week: ${strain}` : 'Averages land after a few days.';
  return `<article class="glass bento-tile bento-chip"><p class="bento-kicker bento-kicker--violet">This week</p><strong>${esc(text)}</strong></article>`;
}

function latestWorkout(workouts: WhoopWorkout[]): string {
  const workout = workouts.find(item => item.sport);
  if (!workout) return '';
  const strain = typeof workout.strain === 'number' ? `strain ${trim(workout.strain)}` : 'strain pending';
  return `${sportLabel(workout.sport)}, ${formatWhoopDate(workout.date)}, ${strain}`;
}

function sportLabel(sport: string): string {
  const trimmed = sport.trim();
  if (!trimmed) return 'Workout';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function percent(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value)}%` : '—';
}

function trim(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function miniSpark(values: Array<number | null>, label: string): string {
  const numbers = values.filter((value): value is number => typeof value === 'number');
  if (numbers.length < 2) return '<p class="bento-empty">Need another day.</p>';
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  const span = max - min || 1;
  const points = values.map((value, index) => {
    if (value == null) return null;
    const x = values.length === 1 ? 8 : 4 + (index / (values.length - 1)) * 92;
    const y = 28 - ((value - min) / span) * 22;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).filter((point): point is string => Boolean(point));
  return `<svg class="bento-spark" viewBox="0 0 100 32" role="img" aria-label="${esc(label)}"><polyline points="${points.join(' ')}" /></svg>`;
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

function reasonNote(view: WhoopView): string {
  const code = whoopReasonCode(view);
  return code ? ` <span class="whoop-reason">(${esc(code)})</span>` : '';
}
