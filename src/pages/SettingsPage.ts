import type { AppState } from '../state/appState';
import { esc } from '../utils/sanitize';
import { mergeTimezoneConfig } from '../utils/timezones';

function fmtPinSetBy(state: AppState): string {
  const pin = state.atlasPinConfig;
  if (!pin) return '';
  const who = pin.setBy === state.currentUser?.email ? 'you' : pin.setBy ? esc(pin.setBy) : 'someone';
  return ` — set by ${who}`;
}

export function renderSettingsPage(state: AppState): string {
  const her = state.herConfig;
  const tz = mergeTimezoneConfig(state.timezoneConfig);
  const visit = state.nextVisit;
  const isOwner = state.currentUser?.role === 'me';
  const pin = state.atlasPinConfig;
  return `<section class="page active" id="page-settings">
    <div class="page-header"><div><div class="page-title">Settings</div><div class="page-sub">manage who can sign in</div></div></div>
    <div class="settings-stack">
      <div class="settings-card">
        <div class="settings-card-title">you (owner)</div>
        <div id="owner-email" class="settings-muted settings-email">${esc(state.currentUser?.email || '')}</div>
      </div>
      <div class="settings-signout">
        <button type="button" class="btn-ghost settings-signout-btn" data-action="signout">Sign out</button>
      </div>
      ${isOwner ? `<div class="settings-card">
        <div class="settings-card-title">her access</div>
        <div class="settings-muted settings-help">create her as a Firebase Authentication user with email/password, then add the same email here so the app labels her entries as Her.</div>
        <div class="field"><label class="field-label" for="her-email">her email</label><input class="field-input" id="her-email" type="email" placeholder="her@example.com" value="${esc(her?.email || '')}"></div>
        <div class="field"><label class="field-label" for="her-name">her display name</label><input class="field-input" id="her-name" type="text" placeholder="e.g. Riya" value="${esc(her?.display || '')}"></div>
        <div class="settings-actions">
          <button class="btn-primary" data-action="save-her">save</button>
          <button class="btn-ghost ${her?.email ? '' : 'hidden'}" data-action="remove-her">remove her access</button>
        </div>
        <div id="her-status" class="settings-muted settings-status">${her?.email ? `✓ ${esc(her.email)} can sign in as "${esc(her.display || 'Her')}"` : 'no one added yet'}</div>
      </div>` : ''}
      <div class="settings-card">
        <div class="settings-card-title">atlas protected-section PIN</div>
        <div class="settings-muted settings-help">locks the "Our relation with protection" tab in Atlas behind a short passcode. Either of you can set or change it; it applies to whoever is signed in, on any device.</div>
        <div class="field"><label class="field-label" for="atlas-pin-new">new PIN <span class="label-note">(4-8 digits)</span></label><input class="field-input" id="atlas-pin-new" type="password" inputmode="numeric" autocomplete="off" placeholder="••••"></div>
        <div class="field"><label class="field-label" for="atlas-pin-confirm">confirm PIN</label><input class="field-input" id="atlas-pin-confirm" type="password" inputmode="numeric" autocomplete="off" placeholder="••••"></div>
        <div class="settings-actions">
          <button class="btn-primary" data-action="save-atlas-pin">${pin ? 'change PIN' : 'set PIN'}</button>
          <button class="btn-ghost ${pin ? '' : 'hidden'}" data-action="remove-atlas-pin">remove lock</button>
        </div>
        <div class="settings-muted settings-status">${pin ? `✓ protected section is locked${fmtPinSetBy(state)}` : 'no PIN set — the protected section is open to anyone signed in'}</div>
      </div>
      <div class="settings-card">
        <div class="settings-card-title">long-distance clocks</div>
        <div class="settings-muted settings-help">home shows both cities and the other person's local-day status.</div>
        ${isOwner ? `<div class="distance-settings-grid">
          <div class="field"><label class="field-label" for="tz-me-city">your city</label><input class="field-input" id="tz-me-city" type="text" value="${esc(tz.meCity)}" placeholder="Minneapolis"></div>
          <div class="field"><label class="field-label" for="tz-me-tz">your timezone</label><input class="field-input" id="tz-me-tz" type="text" value="${esc(tz.meTz)}" placeholder="America/Chicago"></div>
          <div class="field"><label class="field-label" for="tz-her-city">her city</label><input class="field-input" id="tz-her-city" type="text" value="${esc(tz.herCity)}" placeholder="Ahmedabad"></div>
          <div class="field"><label class="field-label" for="tz-her-tz">her timezone</label><input class="field-input" id="tz-her-tz" type="text" value="${esc(tz.herTz)}" placeholder="Asia/Kolkata"></div>
        </div>
        <div class="settings-actions"><button class="btn-primary" data-action="save-timezones">save clocks</button></div>` : `<div class="settings-muted settings-status">${esc(tz.meCity)} (${esc(tz.meTz)}) · ${esc(tz.herCity)} (${esc(tz.herTz)})<br>Only Mit can edit city and timezone settings.</div>`}
      </div>
      <div class="settings-card">
        <div class="settings-card-title">next visit</div>
        <div class="settings-muted settings-help">this shows on the home page so both of you can see the countdown.</div>
        <div class="field"><label class="field-label" for="next-visit-date">date</label><input class="field-input" id="next-visit-date" type="date" value="${esc(visit?.date || '')}"></div>
        <div class="field"><label class="field-label" for="next-visit-note">note</label><textarea class="field-input settings-textarea" id="next-visit-note" placeholder="airport, plan, little note...">${esc(visit?.note || '')}</textarea></div>
        <div class="settings-actions">
          <button class="btn-primary" data-action="save-next-visit">save next visit</button>
          <button class="btn-ghost ${visit?.date ? '' : 'hidden'}" data-action="clear-next-visit">clear</button>
        </div>
        <div class="settings-muted settings-status">${visit?.date ? `saved for ${esc(visit.date)}${visit.setBy ? ` by ${esc(visit.setBy === 'her' ? 'Her' : 'Mit')}` : ''}` : 'no visit date set yet'}</div>
      </div>
    </div>
  </section>`;
}
