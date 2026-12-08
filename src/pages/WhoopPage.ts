import type { WhoopDay, WhoopSummary } from '../api/whoop';
import { whoopReasonCode, type WhoopView } from '../components/WhoopSummary';
import { esc } from '../utils/sanitize';
import { formatDuration, hasWhoopReadings } from '../utils/whoopBands';

export type WhoopTab = 'sleep' | 'recovery' | 'strain' | 'workouts' | 'cycles' | 'profile';

type ChartKey = 'sleep' | 'recovery' | 'strain' | 'hrv' | 'rhr';

const TABS: Array<{ id: WhoopTab; label: string }> = [
  { id: 'sleep', label: 'Sleep' },
  { id: 'recovery', label: 'Recovery' },
  { id: 'strain', label: 'Strain' },
  { id: 'workouts', label: 'Workouts' },
  { id: 'cycles', label: 'Cycles' },
  { id: 'profile', label: 'Profile' }
];

export function renderWhoopPage(view: WhoopView, tab: WhoopTab): string {
  if (view.role !== 'me') {
    return `<section class="page active"><div class="empty-state">WHOOP is owner-only.</div></section>`;
  }
  return `<section class="page active whoop-page" id="page-whoop">
    <div class="page-header whoop-page__head">
      <div>
        <div class="page-title">WHOOP</div>
        <div class="page-sub">the last 7 days, kept on the server</div>
      </div>
      <button type="button" class="btn-ghost" data-action="nav" data-page="train" aria-label="Close">Close</button>
    </div>
    ${body(view, tab)}
  </section>`;
}

function body(view: WhoopView, tab: WhoopTab): string {
  if (view.status === 'loading' || view.status === 'idle') return `<p class="whoop-quiet">Checking WHOOP…</p>`;
  if (view.status === 'error') return `<p class="whoop-quiet">WHOOP is quiet right now. You can come back in a little while.</p>`;
  if (!view.summary?.connected) {
    return `<div class="whoop-page__connect">
      <p>${view.summary?.reason === 'revoked' ? 'WHOOP access was turned off.' : 'Connect WHOOP to open this page.'}${reasonNote(view)}</p>
      <button type="button" class="btn-ghost" data-action="whoop-connect">Connect WHOOP</button>
    </div>`;
  }
  const summary = view.summary;
  return `${tabs(tab)}<div class="whoop-panel">${panel(summary, tab)}</div>`;
}

function reasonNote(view: WhoopView): string {
  const code = whoopReasonCode(view);
  return code ? ` <span class="whoop-reason">(${esc(code)})</span>` : '';
}

function tabs(active: WhoopTab): string {
  return `<div class="whoop-tabs" role="tablist">${TABS.map(tab =>
    `<button type="button" role="tab" class="whoop-tab ${tab.id === active ? 'active' : ''}" data-action="whoop-tab" data-tab="${tab.id}" aria-selected="${tab.id === active}">${tab.label}</button>`
  ).join('')}</div>`;
}

function panel(summary: WhoopSummary, tab: WhoopTab): string {
  const days = [...(summary.days || [])].reverse();
  if (tab === 'workouts') return workouts(summary);
  if (tab === 'cycles') return cycles(summary);
  if (tab === 'profile') return profile(summary);
  if (tab === 'recovery') return chartGrid(days, [
    ['recovery', 'Recovery'],
    ['hrv', 'Heart rate variability'],
    ['rhr', 'Resting HR']
  ]);
  if (tab === 'strain') return chartGrid(days, [['strain', 'Strain']]);
  return `${chartGrid(days, [
    ['sleep', 'Sleep'],
    ['recovery', 'Recovery'],
    ['strain', 'Strain'],
    ['hrv', 'Heart rate variability'],
    ['rhr', 'Resting HR'],
    ['sleep', 'Sleep performance']
  ])}
    ${latestSleep(summary)}`;
}

function chartGrid(days: WhoopDay[], items: Array<[ChartKey, string]>): string {
  if (!hasWhoopReadings(days)) return `<p class="whoop-quiet">No scored days in the last week yet.</p>`;
  return `<div class="whoop-charts">${items.map(([key, title]) => chartCard(days, key, title)).join('')}</div>`;
}

function chartCard(days: WhoopDay[], key: ChartKey, title: string): string {
  const series = days.map(day => point(day, key));
  const unit = { sleep: '%', recovery: '%', strain: '', hrv: 'ms', rhr: 'bpm' }[key];
  return `<article class="whoop-chart">
    <header><span>${title}</span><small>Last 7 days</small></header>
    ${sparkline(series, unit)}
    <div class="whoop-chart__axis">${series.map(item => `<span>${esc(item.label)}</span>`).join('')}</div>
  </article>`;
}

function point(day: WhoopDay, key: ChartKey): { label: string; value: number | null } {
  const label = day.date.slice(8);
  if (key === 'sleep') return { label, value: day.sleep?.performance ?? null };
  if (key === 'recovery') return { label, value: day.recovery?.score ?? null };
  if (key === 'strain') return { label, value: day.strain };
  if (key === 'hrv') return { label, value: day.recovery?.hrvRmssdMilli ?? null };
  return { label, value: day.recovery?.restingHr ?? null };
}

function sparkline(series: Array<{ value: number | null }>, unit: string): string {
  const values = series.map(item => item.value).filter((value): value is number => value != null);
  if (values.length < 2) return `<p class="whoop-quiet">Not enough points for a line yet.</p>`;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = series.map((item, index) => {
    if (item.value == null) return null;
    const x = series.length === 1 ? 8 : 4 + (index / (series.length - 1)) * 92;
    const y = 28 - ((item.value - min) / span) * 22;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).filter((item): item is string => Boolean(item));
  const latest = values[values.length - 1];
  const shown = unit === '%' || unit === '' ? trimNumber(latest) : Math.round(latest);
  return `<div class="whoop-chart__plot">
    <strong>${esc(String(shown))}${esc(unit)}</strong>
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label="Trend ending at ${shown}${unit}">
      <polyline points="${coords.join(' ')}" />
    </svg>
  </div>`;
}

function latestSleep(summary: WhoopSummary): string {
  const day = summary.days?.find(item => item.sleep);
  if (!day?.sleep) return '';
  const stages = day.sleep.stages;
  const duration = formatDuration(day.sleep.durationMilli);
  return `<article class="whoop-detail">
    <h3>Latest sleep${duration ? ` · ${esc(duration)}` : ''}</h3>
    ${stages ? `<ul>
      <li>Awake ${esc(formatDuration(stages.awakeMilli) || '0m')}</li>
      <li>Light ${esc(formatDuration(stages.lightMilli) || '0m')}</li>
      <li>Deep ${esc(formatDuration(stages.slowWaveMilli) || '0m')}</li>
      <li>REM ${esc(formatDuration(stages.remMilli) || '0m')}</li>
    </ul>` : '<p>Stages are not in yet.</p>'}
  </article>`;
}

function workouts(summary: WhoopSummary): string {
  const rows = summary.workouts || [];
  if (!rows.length) return `<p class="whoop-quiet">No workouts in the last 7 days.</p>`;
  return `<ul class="whoop-list">${rows.map(row => `<li>
    <strong>${esc(row.sport)}</strong>
    <span>${esc(row.date)}</span>
    <em>${row.strain == null ? 'strain pending' : `${trimNumber(row.strain)} strain`}${row.averageHr == null ? '' : ` · ${Math.round(row.averageHr)} bpm`}</em>
  </li>`).join('')}</ul>`;
}

function cycles(summary: WhoopSummary): string {
  const rows = summary.days || [];
  if (!rows.length) return `<p class="whoop-quiet">No cycles in the last 7 days.</p>`;
  return `<ul class="whoop-list">${rows.map(row => `<li>
    <strong>${esc(row.date)}</strong>
    <span>${row.strain == null ? 'strain pending' : `${trimNumber(row.strain)} strain`}</span>
    <em>${row.recovery?.score == null ? '' : `recovery ${Math.round(row.recovery.score)}`}</em>
  </li>`).join('')}</ul>`;
}

function profile(summary: WhoopSummary): string {
  const person = summary.profile;
  const body = summary.body;
  const name = [person?.firstName, person?.lastName].filter(Boolean).join(' ');
  return `<article class="whoop-detail">
    <h3>${esc(name || 'WHOOP profile')}</h3>
    <p>${person?.email ? esc(person.email) : 'Profile will show after the next sync.'}</p>
    ${body ? `<ul>
      ${body.heightMeter == null ? '' : `<li>Height ${esc(trimNumber(body.heightMeter))} m</li>`}
      ${body.weightKilogram == null ? '' : `<li>Weight ${esc(trimNumber(body.weightKilogram))} kg</li>`}
      ${body.maxHeartRate == null ? '' : `<li>Max heart rate ${Math.round(body.maxHeartRate)} bpm</li>`}
    </ul>` : '<p>Body measurements stay hidden until the WHOOP app grants that scope.</p>'}
  </article>`;
}

function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
