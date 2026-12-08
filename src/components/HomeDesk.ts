import type { HomeDeskData } from '../utils/homeDesk';
import {
  affirmationForDate,
  countdownFill,
  daysUntilChicagoDate,
  factForDate,
  MOODS,
  recipeForDate,
  weekDateKeys
} from '../utils/homeDesk';
import { esc } from '../utils/sanitize';

export interface HomeDeskView {
  role: string | undefined;
  display: string;
  desk: HomeDeskData | null;
  editingCountdown: boolean;
  today: string;
  now?: Date;
}

const LINKS = [
  { label: 'Gmail', href: 'https://mail.google.com', icon: '✉' },
  { label: 'Drive', href: 'https://drive.google.com', icon: '▦' },
  { label: 'Fidelity', href: 'https://digital.fidelity.com', icon: '◈' },
  { label: 'YouTube', href: 'https://www.youtube.com', icon: '▶' },
  { label: 'Calendar', href: 'https://calendar.google.com', icon: '▦' }
];

export function renderQuickLinks(role: string | undefined): string {
  if (role !== 'me') return '';
  return `<section class="glass quick-links" aria-label="Quick links">
    <p class="desk-kicker">Quick links</p>
    <div class="quick-links__dock">
      ${LINKS.map(link => `<a class="quick-link" href="${link.href}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">${link.icon}</span>${link.label}</a>`).join('')}
      <button type="button" class="quick-link" data-action="nav" data-page="train"><span aria-hidden="true">🏏</span>Cricket</button>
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
    ${mood(desk, view.today, view.display || 'Mit')}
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
  const days = weekDateKeys(new Date(`${today}T12:00:00`));
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker">Habit tracker</p>
    ${list.map(habit => `<div class="desk-habit">
      <input class="desk-rename" data-desk="habit-name" data-id="${esc(habit.id)}" value="${esc(habit.name)}" maxlength="24" aria-label="Rename ${esc(habit.name)}">
      <div class="desk-dots">${days.map(date => {
        const on = Boolean(desk?.checks[date]?.[habit.id]);
        const isToday = date === today;
        return isToday
          ? `<button type="button" class="desk-dot ${on ? 'is-on' : ''}" data-action="desk-habit" data-id="${esc(habit.id)}" data-date="${date}" aria-pressed="${on}" aria-label="${esc(habit.name)} today"></button>`
          : `<span class="desk-dot ${on ? 'is-on' : ''}" title="${date}"></span>`;
      }).join('')}</div>
    </div>`).join('')}
  </article>`;
}

function banner(label: string, text: string, tone = 'amber'): string {
  const width = label === 'Fun fact' ? 'desk-half' : 'desk-wide';
  return `<article class="glass desk-tile ${width} desk-banner desk-banner--${tone}"><p class="desk-kicker">${esc(label)}</p><p>${esc(text)}</p></article>`;
}

function mood(desk: HomeDeskData | null, today: string, display: string): string {
  const current = desk?.moods[today];
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker desk-kicker--violet">Mood</p>
    <p class="desk-ask">How are you feeling, ${esc(display)}?</p>
    <div class="desk-moods">${MOODS.map(item => `<button type="button" class="desk-mood ${current === item.id ? 'is-on' : ''}" data-action="desk-mood" data-mood="${item.id}" aria-pressed="${current === item.id}" aria-label="${item.label}">${item.emoji}</button>`).join('')}</div>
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
  const goal = desk?.goals[today];
  const progress = goal?.done ? 100 : goal?.progress || 0;
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker desk-kicker--mint">Daily goal</p>
    <input class="desk-line" data-desk="goal" value="${esc(goal?.text || '')}" maxlength="80" placeholder="Today’s goal" aria-label="Today’s goal">
    <div class="desk-bar" aria-hidden="true"><span style="width:${progress}%"></span></div>
    <input type="range" min="0" max="100" value="${progress}" data-desk="goal-progress" aria-label="Goal progress">
    <label class="desk-done"><input type="checkbox" data-desk="goal-done" ${goal?.done ? 'checked' : ''}> Done</label>
  </article>`;
}

function gratitude(desk: HomeDeskData | null, today: string): string {
  return `<article class="glass desk-tile desk-third desk-banner desk-banner--amber">
    <p class="desk-kicker">Gratitude</p>
    <input class="desk-serif" data-desk="gratitude" value="${esc(desk?.gratitude[today] || '')}" maxlength="200" placeholder="Grateful for: …" aria-label="Grateful for">
  </article>`;
}

function shelf(desk: HomeDeskData | null): string {
  return `<article class="glass desk-tile desk-third">
    <p class="desk-kicker desk-kicker--violet">Reading / listening</p>
    <label>Now reading<input data-desk="reading" value="${esc(desk?.reading || '')}" maxlength="80" placeholder="Add a book"></label>
    <label>Now listening<input data-desk="listening" value="${esc(desk?.listening || '')}" maxlength="80" placeholder="Add a podcast"></label>
  </article>`;
}

function recipe(now: Date): string {
  const item = recipeForDate(now);
  return `<article class="glass desk-tile desk-half"><p class="desk-kicker desk-kicker--amber">Recipe of the week</p><p class="desk-recipe"><span aria-hidden="true">${item.emoji}</span> <strong>${esc(item.name)}</strong> ${esc(item.line)}</p></article>`;
}
