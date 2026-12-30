import type { HomeDeskData } from '../utils/homeDesk';
import {
  affirmationForDate,
  countdownFill,
  daysUntilChicagoDate,
  factForDate,
  goalForDate,
  GRATITUDE_PLACEHOLDER,
  HABIT_DOTS,
  LISTENING_PLACEHOLDER,
  MOODS,
  READING_PLACEHOLDER,
  recipeForDate
} from '../utils/homeDesk';
import { esc } from '../utils/sanitize';

export interface HomeDeskView {
  role: string | undefined;
  display: string;
  desk: HomeDeskData | null;
  editingCountdown: boolean;
  choosingMood?: boolean;
  today: string;
  now?: Date;
}

const LINKS = [
  { label: 'Gmail', href: 'https://mail.google.com', icon: '✉' },
  { label: 'Drive', href: 'https://drive.google.com', icon: '▦' },
  { label: 'Fidelity', href: 'https://digital.fidelity.com', icon: '◈' },
  { label: 'YouTube', href: 'https://www.youtube.com', icon: '▶' },
  { label: 'Calendar', href: 'https://calendar.google.com', icon: '▦' },
  { label: 'Cricket', href: 'https://www.espncricinfo.com', icon: '🏏' }
];

export function renderQuickLinks(role: string | undefined): string {
  if (role !== 'me') return '';
  return `<section class="glass quick-links" aria-label="Quick links">
    <p class="desk-kicker">Quick links</p>
    <div class="quick-links__dock">
      ${LINKS.map(link => `<a class="quick-link" href="${link.href}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">${link.icon}</span>${link.label}</a>`).join('')}
    </div>
  </section>`;
}

export function renderHomeDesk(view: HomeDeskView): string {
  if (view.role !== 'me') return '';
  const desk = view.desk;
  const now = view.now || new Date();
  return `<div class="desk-grid" aria-label="Owner desk">
    ${banner('Affirmation', affirmationForDate(view.today))}
    ${habits(desk, view.today)}
    ${mood(desk, view.today, view.display || 'Mit', Boolean(view.choosingMood))}
    ${countdown(desk, now, view.editingCountdown)}
    ${goal(desk, view.today)}
    ${gratitude(desk, view.today)}
    ${shelf(desk)}
    ${banner('Fun fact', factForDate(view.today), 'mint')}
    ${recipe(now)}
  </div>`;
}

function habits(desk: HomeDeskData | null, today: string): string {
  const list = desk?.habits || [];
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker">Habit tracker</p>
    ${list.map(habit => {
      const level = desk?.checks[today]?.[habit.id] || 0;
      return `<div class="desk-habit">
      <input class="desk-rename" data-desk="habit-name" data-id="${esc(habit.id)}" value="${esc(habit.name)}" maxlength="24" aria-label="Rename ${esc(habit.name)}">
      <div class="desk-dots" role="group" aria-label="${esc(habit.name)} today">${Array.from({ length: HABIT_DOTS }, (_, index) => {
        const dot = index + 1;
        const on = dot <= level;
        return `<button type="button" class="desk-dot ${on ? 'is-on' : ''}" data-action="desk-habit" data-id="${esc(habit.id)}" data-level="${dot}" aria-pressed="${on}" aria-label="${esc(habit.name)}, ${dot} of ${HABIT_DOTS}"><span></span></button>`;
      }).join('')}</div>
    </div>`;
    }).join('')}
  </article>`;
}

function banner(label: string, text: string, tone = 'amber'): string {
  const width = label === 'Fun fact' ? 'desk-half' : 'desk-wide';
  return `<article class="glass desk-tile ${width} desk-banner desk-banner--${tone}"><p class="desk-kicker">${esc(label)}</p><p>${esc(text)}</p></article>`;
}

function mood(desk: HomeDeskData | null, today: string, display: string, choosing: boolean): string {
  const current = desk?.moods[today];
  const picked = current ? MOODS.find(item => item.id === current) : undefined;
  const showChoices = !picked || choosing;
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker desk-kicker--violet">Mood</p>
    ${showChoices
      ? `<p class="desk-ask">How are you feeling, ${esc(display)}?</p>
        <div class="desk-moods">${MOODS.map(item => `<button type="button" class="desk-mood ${current === item.id ? 'is-on' : ''}" data-action="desk-mood" data-mood="${item.id}" aria-pressed="${current === item.id}" aria-label="${item.label}">${item.emoji}</button>`).join('')}</div>`
      : `<div class="desk-mood-picked">
          <span class="desk-mood-picked__emoji" aria-hidden="true">${picked?.emoji || ''}</span>
          <p class="desk-mood-picked__label">${esc(picked?.label || '')}</p>
        </div>
        <button type="button" class="desk-edit-btn desk-mood-change" data-action="desk-mood-change">Change</button>`}
  </article>`;
}

function countdown(desk: HomeDeskData | null, now: Date, editing: boolean): string {
  const saved = desk?.countdown;
  const label = saved?.label || 'New Year 2027';
  const date = saved?.date || '2027-01-01';
  const days = daysUntilChicagoDate(date, now);
  const left = days == null ? 0 : Math.max(0, days);
  const fill = countdownFill(days ?? 0);
  const ring = `${(fill * 94.2).toFixed(1)} 94.2`;
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker desk-kicker--amber">Countdown</p>
    <div class="desk-count">
      <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" class="desk-ring-bg"/><circle cx="18" cy="18" r="15" class="desk-ring" stroke-dasharray="${ring}"/></svg>
      <strong>${left}</strong>
    </div>
    ${editing
      ? `<form class="desk-edit" data-action="desk-countdown-save">
          <input data-desk-label value="${esc(label)}" maxlength="40" aria-label="Countdown label">
          <input data-desk-date type="date" value="${esc(date)}" aria-label="Countdown date">
          <button type="button" data-action="desk-countdown-save">Save</button>
        </form>`
      : `<p class="desk-count__label">${esc(label)}</p><button type="button" class="desk-edit-btn" data-action="desk-countdown-edit">Edit</button>`}
  </article>`;
}

function goal(desk: HomeDeskData | null, today: string): string {
  const saved = desk?.goals[today];
  const text = saved?.text || '';
  const done = Boolean(saved?.done);
  const progress = done ? 100 : Math.max(0, Math.min(100, saved?.progress ?? 0));
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker desk-kicker--mint">Daily goal</p>
    <input class="desk-reminder" data-desk="goal" value="${esc(text)}" maxlength="80" placeholder="${esc(goalForDate(today))}" aria-label="Today's goal">
    <div class="desk-bar"><span style="width:${progress}%"></span></div>
    <input type="range" class="desk-goal-range" data-desk="goal-progress" min="0" max="100" value="${progress}" ${done ? 'disabled' : ''} aria-label="Goal progress">
    <label class="desk-done"><input type="checkbox" data-desk="goal-done" ${done ? 'checked' : ''}> done today</label>
  </article>`;
}

function gratitude(desk: HomeDeskData | null, today: string): string {
  const value = desk?.gratitude[today] || '';
  return `<article class="glass desk-tile desk-third desk-banner desk-banner--amber">
    <p class="desk-kicker">Gratitude</p>
    <p class="desk-serif-row">Grateful for:
      <input class="desk-serif-input" data-desk="gratitude" value="${esc(value)}" maxlength="200" placeholder="${esc(GRATITUDE_PLACEHOLDER)}" aria-label="Grateful for">
    </p>
  </article>`;
}

function shelf(desk: HomeDeskData | null): string {
  const reading = desk?.reading || '';
  const listening = desk?.listening || '';
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker desk-kicker--violet">Reading / listening</p>
    <p class="desk-shelf"><span>Now reading</span><input class="desk-line" data-desk="reading" value="${esc(reading)}" maxlength="80" placeholder="${esc(READING_PLACEHOLDER)}" aria-label="Now reading"></p>
    <p class="desk-shelf"><span>Now listening</span><input class="desk-line" data-desk="listening" value="${esc(listening)}" maxlength="80" placeholder="${esc(LISTENING_PLACEHOLDER)}" aria-label="Now listening"></p>
  </article>`;
}

function recipe(now: Date): string {
  const item = recipeForDate(now);
  return `<article class="glass desk-tile desk-half"><p class="desk-kicker desk-kicker--amber">Recipe of the week</p><p class="desk-recipe"><span aria-hidden="true">${item.emoji}</span> <strong>${esc(item.name)}</strong> ${esc(item.line)}</p></article>`;
}
