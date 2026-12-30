import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderHomeDesk, renderQuickLinks } from '../src/components/HomeDesk';
import { renderHomePage } from '../src/pages/HomePage';
import { state } from '../src/state/appState';
import {
  affirmationForDate,
  countdownFill,
  daysUntilChicagoDate,
  emptyHomeDesk,
  factForDate,
  goalForDate,
  habitLevelAfterTap,
  normalizeHomeDesk,
  recipeForDate,
  weekDateKeys
} from '../src/utils/homeDesk';

describe('home desk', () => {
  it('picks the same affirmation and fact for a date, and a recipe by week', () => {
    assert.equal(affirmationForDate('2026-12-08'), affirmationForDate('2026-12-08'));
    assert.equal(factForDate('2026-12-08'), factForDate('2026-12-08'));
    assert.equal(recipeForDate(new Date('2026-12-08T18:00:00Z')).name, recipeForDate(new Date('2026-12-08T18:00:00Z')).name);
    assert.ok(affirmationForDate('2026-12-08').length > 8);
  });

  it('builds a 7-day week and a Chicago countdown', () => {
    const days = weekDateKeys(new Date(2026, 11, 8, 12));
    assert.equal(days.length, 7);
    assert.ok(days.includes('2026-12-08'));
    assert.equal(daysUntilChicagoDate('2027-01-01', new Date('2026-12-08T18:00:00Z')), 24);
    assert.equal(countdownFill(0), 1);
    assert.ok(countdownFill(24) > 0.9);
  });

  it('fills default habits and keeps a saved mood', () => {
    const desk = normalizeHomeDesk({ moods: { '2026-12-08': 'good' }, reading: '  Circe  ' });
    assert.deepEqual(desk.habits.map(habit => habit.name), ['Water', 'Stretch', 'Read']);
    assert.equal(desk.moods['2026-12-08'], 'good');
    assert.equal(desk.reading, 'Circe');
    assert.equal(normalizeHomeDesk(null).countdown.date, '2027-01-01');
    assert.equal(normalizeHomeDesk({ checks: { '2026-12-08': { water: true, stretch: 3 } } }).checks['2026-12-08'].water, 7);
    assert.equal(normalizeHomeDesk({ checks: { '2026-12-08': { stretch: 3 } } }).checks['2026-12-08'].stretch, 3);
  });

  it('fills habit dots up to the tap, and clears when that dot is tapped again', () => {
    assert.equal(habitLevelAfterTap(0, 3), 3);
    assert.equal(habitLevelAfterTap(3, 5), 5);
    assert.equal(habitLevelAfterTap(5, 5), 0);
    assert.equal(goalForDate('2026-12-08'), goalForDate('2026-12-08'));
  });

  it('shows the ten widgets only for the owner', () => {
    const html = renderHomeDesk({
      role: 'me',
      display: 'Mit',
      desk: emptyHomeDesk(),
      editingCountdown: false,
      today: '2026-12-08',
      now: new Date('2026-12-08T18:00:00Z')
    });
    for (const label of ['Habit tracker', 'Affirmation', 'How are you feeling, Mit?', 'Countdown', 'Daily goal', 'Gratitude', 'Now reading', 'Fun fact', 'Recipe of the week']) {
      assert.match(html, new RegExp(label));
    }
    assert.equal(html.includes('Quick links'), false);
    assert.match(html, /Atomic Habits by James Clear/);
    assert.match(html, /Huberman Lab/);
    assert.match(html, /data-desk="reading"/);
    assert.match(html, /data-desk="listening"/);
    assert.match(html, /Grateful for:/);
    assert.match(html, /data-desk="gratitude"/);
    assert.match(html, /placeholder="a warm meal and a little quiet"/);
    assert.match(html, new RegExp(`placeholder="${goalForDate('2026-12-08')}"`));
    assert.match(html, /data-desk="goal"/);
    assert.match(html, /data-desk="goal-done"/);
    assert.match(html, /data-desk="goal-progress"/);
    assert.equal(html.includes('Add a book'), false);
    assert.equal((html.match(/data-action="desk-habit"/g) || []).length, 21);
    const saved = emptyHomeDesk();
    saved.moods['2026-12-08'] = 'good';
    saved.checks['2026-12-08'] = { water: 4 };
    const picked = renderHomeDesk({ role: 'me', display: 'Mit', desk: saved, editingCountdown: false, today: '2026-12-08' });
    assert.match(picked, /desk-mood-picked/);
    assert.match(picked, /data-action="desk-mood-change"/);
    assert.equal(picked.includes('data-action="desk-mood"'), false);
    assert.equal((picked.match(/desk-dot is-on/g) || []).length, 4);
    assert.equal(renderHomeDesk({ role: 'her', display: 'Her', desk: emptyHomeDesk(), editingCountdown: false, today: '2026-12-08' }), '');
    assert.equal(renderQuickLinks('her'), '');
    const links = renderQuickLinks('me');
    assert.equal((links.match(/class="glass quick-links"/g) || []).length, 1);
    assert.match(links, /calendar\.google\.com/);
    assert.match(links, /Cricket/);
    state.currentUser = { email: 'owner@example.com', role: 'me', display: 'Mit' };
    const page = renderHomePage(state);
    assert.equal((page.match(/class="glass quick-links"/g) || []).length, 1);
    const lower = page.split('home-top__lead')[1] || '';
    assert.equal(lower.includes('Quick links'), false);
  });
});