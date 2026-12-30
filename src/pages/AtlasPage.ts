import type { AppState } from '../state/appState';
import type { AtlasEntry, AtlasSection } from '../types/models';
import { fmtDate } from '../utils/format';
import { esc } from '../utils/sanitize';

export const moods = ['wild', 'happy', 'soft', 'chaotic', 'cozy', 'sad', 'unreal', 'in love', 'proud', 'grateful'];

const sections: Array<{ key: AtlasSection; name: string; sub: string }> = [
  { key: 'stories', name: 'our stories', sub: 'daily life, trips, memories, and all the normal Atlas entries' },
  { key: 'protected', name: 'Our relation with protection', sub: 'personal relationship stories you want kept in its own protected section' }
];

function entrySection(entry: AtlasEntry): AtlasSection {
  return entry.section || 'stories';
}

export function filteredEntries(state: AppState): AtlasEntry[] {
  const q = state.atlasSearch.toLowerCase().trim();
  let list = state.entries.filter(entry => entrySection(entry) === state.atlasSection);
  list = list.filter(entry => state.entryFilter === 'all' || entry.who === state.entryFilter);
  if (q) {
    list = list.filter(entry =>
      (entry.title || '').toLowerCase().includes(q) ||
      (entry.body || '').toLowerCase().includes(q) ||
      (entry.thought || '').toLowerCase().includes(q) ||
      (entry.tags || []).some(tag => tag.toLowerCase().includes(q))
    );
  }
  return [...list].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

function isAtlasLocked(state: AppState): boolean {
  return state.atlasSection === 'protected' && !!state.atlasPinConfig && !state.atlasUnlocked;
}

function renderProtectedGate(state: AppState): string {
  if (!state.atlasPinConfig) {
    return `<div class="empty-state atlas-pin-gate">
      no PIN set for this section yet.
      <button class="btn-ghost" data-action="nav" data-page="settings">set one up in Settings</button>
    </div>`;
  }
  return `<div class="atlas-pin-gate">
    <p class="atlas-pin-label">this section is locked. enter the PIN to view it.</p>
    <input class="auth-input" id="atlas-pin-entry" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" aria-label="Enter PIN">
    ${state.atlasPinError ? `<p class="atlas-pin-error">${esc(state.atlasPinError)}</p>` : ''}
    <button type="button" class="btn-primary" data-action="atlas-pin-submit">unlock</button>
  </div>`;
}

export function renderAtlasPage(state: AppState): string {
  const locked = isAtlasLocked(state);
  const list = locked ? [] : filteredEntries(state);
  const active = sections.find(section => section.key === state.atlasSection) || sections[0];
  return `<section class="page active" id="page-atlas">
    <div class="page-header"><div><div class="page-title">Atlas</div><div class="page-sub">two spaces for the stories you both want to keep</div></div><div class="page-actions"><button class="btn-ghost" data-action="export-atlas-pdf">PDF all stories</button><button class="btn-accent" data-action="open-entry-modal">+ write</button></div></div>
    <div class="atlas-wrap">
      <div class="atlas-section-tabs">
        ${sections.map(section => `<button class="atlas-section ${state.atlasSection === section.key ? 'active' : ''}" data-action="atlas-section" data-section="${section.key}">
          <span>${section.name}</span><small>${section.sub}</small>
        </button>`).join('')}
      </div>
      <div class="atlas-section-title">${active.name}</div>
      ${locked ? renderProtectedGate(state) : `
      <input class="auth-input atlas-search" id="atlas-search" placeholder="search entries..." aria-label="Search entries" value="${esc(state.atlasSearch)}" data-action="atlas-search">
      <div class="atlas-filter">
        ${(['all', 'me', 'her'] as const).map(filter => `<button class="gtab ${state.entryFilter === filter ? 'active' : ''}" data-action="atlas-filter" data-filter="${filter}">${filter === 'all' ? 'all' : filter === 'me' ? 'mine' : 'hers'}</button>`).join('')}
      </div>
      <div class="entries-grid" id="entries-list">${renderEntriesList(state, list)}</div>`}
    </div>
  </section>`;
}

export function renderEntriesList(state: AppState, list = filteredEntries(state)): string {
  if (!list.length) {
    return '<div class="empty-state">nothing yet — hit + write to add the first</div>';
  }
  return list.map(entry => `<div class="entry" data-entry-id="${entry.id}" tabindex="-1">
    <div class="e-head"><span class="e-who ${entry.who}">${entry.who === 'me' ? 'Me' : 'Her'}</span><span class="e-date">${fmtDate(entry.date)}</span></div>
    <div class="e-title">${esc(entry.title)}</div><div class="e-body">${esc(entry.body)}</div>
    ${renderMedia(entry)}
    ${entry.thought ? `<div class="e-thought">"${esc(entry.thought)}"</div>` : ''}
    <div class="e-tags">${entry.mood ? `<span class="e-tag">${esc(entry.mood)}</span>` : ''}${(entry.tags || []).map(tag => `<span class="e-tag">${esc(tag)}</span>`).join('')}</div>
    <div class="entry-actions"><button class="e-del" data-action="delete-entry" data-id="${entry.id}">delete</button></div>
  </div>`).join('');
}

function renderMedia(entry: AtlasEntry): string {
  const media = entry.media || [];
  if (!media.length) return '';
  const shown = media.slice(0, 4);
  const extra = media.length - shown.length;
  const cls = media.length === 1 ? 'one' : media.length === 2 ? 'two' : 'many';
  return `<div class="media-grid ${cls}">${shown.map((item, index) => {
    const tag = item.type === 'video'
      ? `<video src="${item.data}" controls playsinline preload="metadata"></video>`
      : `<img src="${item.data}" loading="lazy" decoding="async" data-action="open-lightbox" data-id="${entry.id}" data-index="${index}">`;
    return `<div class="m-item">${tag}${index === 3 && extra > 0 ? `<div class="m-more">+${extra + 1}</div>` : ''}</div>`;
  }).join('')}</div>`;
}

export function renderEntryModal(state: AppState): string {
  return `<div class="modal-backdrop" id="modal-entry">
    <div class="modal"><button class="modal-close" data-action="close-modal" data-modal="modal-entry">×</button>
      <div class="modal-title">new entry</div>
      <div class="field"><label class="field-label" for="m-esection">section</label><select class="field-sel" id="m-esection">
        ${sections.map(section => `<option value="${section.key}" ${state.atlasSection === section.key ? 'selected' : ''}>${section.name}</option>`).join('')}
      </select></div>
      <div class="field"><label class="field-label" for="m-et">title</label><input class="field-input" id="m-et"></div>
      <div class="field"><label class="field-label" for="m-eb">the story</label><textarea class="field-ta" id="m-eb" placeholder="write it out..."></textarea></div>
      <div class="field"><label class="field-label" for="m-eth">a thought</label><input class="field-input" id="m-eth" placeholder="one line that sums it up"></div>
      <div class="field"><span class="field-label" id="m-emood-label">mood</span><div class="chips" id="m-emood" role="group" aria-labelledby="m-emood-label">${moods.map(mood => `<button class="chip ${state.selectedMood === mood ? 'sel' : ''}" data-action="pick-mood" data-mood="${mood}">${mood}</button>`).join('')}</div></div>
      <div class="field"><label class="field-label" for="m-efiles">photos &amp; videos <span class="label-note">(up to 15)</span></label><div class="upload-box" role="button" tabindex="0" data-action="choose-media">📷 🎥 tap to add</div><input type="file" id="m-efiles" accept="image/*,video/*" multiple hidden><div class="preview-row" id="m-eprev">${renderMediaPreviews(state)}</div></div>
      <div class="field"><label class="field-label" for="m-etg">tags <span class="label-note">(comma separated)</span></label><input class="field-input" id="m-etg"></div>
      <button class="btn-primary" id="m-save" data-action="save-entry">save entry ✦</button>
    </div>
  </div>`;
}

export function renderMediaPreviews(state: AppState): string {
  return state.mediaPicks.map((pick, index) => `<div class="prev-item">${pick.type === 'video' ? `<video src="${pick.prev}" muted preload="metadata"></video>` : `<img src="${pick.prev}" loading="lazy" decoding="async">`}<button class="prev-rm" data-action="remove-media" data-index="${index}">×</button></div>`).join('');
}
