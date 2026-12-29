import type { CurrentUser, PageId } from '../types/models';
import { esc } from '../utils/sanitize';

function icon(name: Exclude<PageId, 'whoop'> | 'settings'): string {
  const icons = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12L12 3l9 9"/><path d="M5 10v10h14V10"/></svg>',
    finance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>',
    work: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16M16 4v16"/></svg>',
    atlas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h12a3 3 0 013 3v13a2 2 0 00-2-2H4z"/><path d="M4 4v16"/></svg>',
    games: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="11" rx="3"/><path d="M7 12h3M8.5 10.5v3M14 11h.01M17 13h.01"/></svg>',
    us: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 000-7.8z"/></svg>',
    train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 7v10M18 7v10M3 10v4M21 10v4M7 12h10"/></svg>',
    documents: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/></svg>',
    fun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M8 13l2.5-3 2 2.5 1.5-1.8L18 16H6z"/><circle cx="8" cy="9" r="1"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 008 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.6 15a1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.6a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>'
  };
  return icons[name];
}

function initial(display: string): string {
  return esc(Array.from(display.trim())[0]?.toUpperCase() || '?');
}

function accountMenuItems(): string {
  return `<button type="button" role="menuitem" data-action="nav" data-page="settings">Settings</button>
    <button type="button" role="menuitem" data-action="signout">Sign out</button>`;
}

const moreIcon = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18" cy="12" r="1.7"/></svg>';

function navItem(page: Exclude<PageId, 'whoop'> | 'settings', label: string, active: PageId, hidden = false): string {
  return `<button class="sb-item ${active === page ? 'active' : ''} ${hidden ? 'is-hidden' : ''}" data-action="nav" data-page="${page}" aria-label="${label}" ${active === page ? 'aria-current="page"' : ''}>
    ${icon(page)}
    <span class="sb-tooltip">${label}</span>
  </button>`;
}

export function renderSidebar(active: PageId, user: CurrentUser): string {
  return `<aside class="sidebar">
    <div class="sb-logo">mp</div>
    <nav class="sb-nav">
      ${navItem('home', 'Home', active)}
      ${navItem('finance', 'Finance', active)}
      ${navItem('work', 'Work board', active)}
      ${navItem('games', 'Games', active)}
      ${user.role === 'me' ? navItem('train', 'Train', active) : ''}
      ${navItem('documents', 'Documents', active)}
      ${navItem('settings', 'Settings', active, user.role !== 'me')}
      <div class="sb-divider" role="separator" aria-label="Personal tabs"></div>
      ${navItem('atlas', 'Atlas', active)}
      ${navItem('us', 'Us', active)}
      ${navItem('fun', 'Fun vault', active)}
      <button type="button" class="sb-item sb-more account-menu-trigger" data-action="toggle-more" aria-label="More" aria-haspopup="menu" aria-expanded="false" aria-controls="more-menu">
        ${moreIcon}
        <span class="sb-tooltip">More</span>
      </button>
    </nav>
    <div class="sb-bottom">
      <button class="sb-avatar ${user.role === 'her' ? 'her' : ''}" title="sign out" data-action="signout">${user.display[0].toUpperCase()}</button>
    </div>
  </aside>`;
}

export function renderMobileChrome(user: CurrentUser): string {
  const her = user.role === 'her' ? 'her' : '';
  return `<div class="mobile-chrome">
    <div class="mobile-account">
      <button type="button" class="mobile-avatar account-menu-trigger ${her}" data-action="toggle-account" aria-label="${esc(user.display)} account menu" aria-haspopup="menu" aria-expanded="false" aria-controls="account-menu">${initial(user.display)}</button>
      <div id="account-menu" class="account-menu" role="menu" aria-label="Account" hidden>
        ${accountMenuItems()}
      </div>
    </div>
    <div id="more-menu" class="account-menu more-menu" role="menu" aria-label="More" hidden>
      ${accountMenuItems()}
    </div>
  </div>`;
}
