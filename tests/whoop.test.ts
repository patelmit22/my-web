import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  WHOOP_NOT_CONFIGURED,
  WHOOP_SCOPES,
  buildAuthorizeUrl,
  classifyOptionalStatus,
  buildOauthState,
  clearedLock,
  createOauthState,
  decideTokenAccess,
  isOauthState,
  localDateFromWhoop,
  parseServiceAccount,
  planRevokedRefresh,
  readOauthState,
  recordFromRefresh,
  resolveWhoopConfig,
  sleepDurationMilli,
  summarizeWhoop,
  summarizeWorkouts,
  tokenNeedsRefresh,
  trainRedirect,
  type WhoopTokenRecord
} from '../netlify/functions/_whoop';

const NOW = Date.parse('2026-12-08T18:00:00.000Z');

function tokens(overrides: Partial<WhoopTokenRecord> = {}): WhoopTokenRecord {
  return {
    accessToken: 'access-old',
    refreshToken: 'refresh-old',
    expiresAt: NOW + 10 * 60 * 1000,
    scope: WHOOP_SCOPES,
    updatedAt: NOW - 1000,
    refreshingUntil: null,
    ...overrides
  };
}

describe('optional WHOOP status', () => {
  it('does not treat a missing-scope 401 as a fatal token failure', () => {
    assert.equal(classifyOptionalStatus(401), 'skip');
    assert.equal(classifyOptionalStatus(403), 'skip');
    assert.equal(classifyOptionalStatus(200), 'ok');
    assert.equal(classifyOptionalStatus(500), 'fail');
  });
});

describe('oauth state', () => {
  it('creates an 8-character state, which is the length WHOOP requires', () => {
    const first = createOauthState();
    const second = createOauthState();
    assert.equal(first.length, 8);
    assert.equal(isOauthState(first), true);
    assert.equal(isOauthState('short'), false);
    assert.equal(isOauthState(`${first}extra`), false);
    assert.notEqual(first, second);
  });

  it('binds a state to a uid until it expires', () => {
    const record = buildOauthState('uid123', NOW);
    assert.deepEqual(readOauthState(record, NOW + 1000), { ok: true, uid: 'uid123' });
    assert.deepEqual(readOauthState(record, record.exp), { ok: false, reason: 'expired' });
    assert.deepEqual(readOauthState(null, NOW), { ok: false, reason: 'missing' });
    assert.deepEqual(readOauthState({ uid: 'bad/uid', exp: NOW + 1000 }, NOW), { ok: false, reason: 'malformed' });
  });

  it('builds an authorize URL without the client secret', () => {
    const url = new URL(buildAuthorizeUrl({
      clientId: 'client-123',
      clientSecret: 'super-secret',
      redirectUri: 'https://mitpatel.family/.netlify/functions/whoop-callback'
    }, 'state-value-1'));
    assert.equal(url.origin + url.pathname, 'https://api.prod.whoop.com/oauth/oauth2/auth');
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get('client_id'), 'client-123');
    assert.equal(url.searchParams.get('state'), 'state-value-1');
    assert.equal(url.searchParams.get('scope'), WHOOP_SCOPES);
    assert.equal(url.searchParams.get('redirect_uri'), 'https://mitpatel.family/.netlify/functions/whoop-callback');
    assert.equal(url.toString().includes('super-secret'), false);
  });
});

describe('refresh decisions', () => {
  it('uses a token that is outside the skew window', () => {
    const record = tokens();
    assert.equal(tokenNeedsRefresh(record, NOW), false);
    assert.equal(decideTokenAccess(record, NOW).action, 'use');
  });

  it('refreshes an expired token and a token inside the skew window', () => {
    assert.equal(decideTokenAccess(tokens({ expiresAt: NOW + 30_000 }), NOW).action, 'refresh');
    assert.equal(decideTokenAccess(tokens({ expiresAt: NOW - 1 }), NOW).action, 'refresh');
  });

  it('waits on a live lock and takes over a stale one', () => {
    const live = tokens({ expiresAt: NOW - 1, refreshingUntil: NOW + 5_000 });
    assert.equal(decideTokenAccess(live, NOW).action, 'wait');
    const stale = tokens({ expiresAt: NOW - 1, refreshingUntil: NOW - 1 });
    const decision = decideTokenAccess(stale, NOW);
    assert.equal(decision.action, 'refresh');
    if (decision.action === 'refresh') assert.equal(decision.record.refreshingUntil, NOW + 30_000);
  });

  it('refreshes when WHOOP rejected the current access token', () => {
    const record = tokens();
    assert.equal(decideTokenAccess(record, NOW, 'access-old').action, 'refresh');
    assert.equal(decideTokenAccess(record, NOW, 'access-newer').action, 'use');
  });

  it('always stores the rotated refresh token and refuses to clobber a newer one', () => {
    const issued = { access_token: 'access-new', refresh_token: 'refresh-new', expires_in: 3600, scope: 'offline read:recovery' };
    const saved = recordFromRefresh(tokens(), 'refresh-old', issued, NOW, WHOOP_SCOPES);
    assert.ok(saved);
    assert.equal(saved.refreshToken, 'refresh-new');
    assert.equal(saved.accessToken, 'access-new');
    assert.equal(saved.expiresAt, NOW + 3600 * 1000);
    assert.equal(saved.refreshingUntil, null);
    assert.equal(recordFromRefresh(null, 'refresh-old', issued, NOW, WHOOP_SCOPES)?.refreshToken, 'refresh-new');
    assert.equal(recordFromRefresh(tokens({ refreshToken: 'refresh-newer' }), 'refresh-old', issued, NOW, WHOOP_SCOPES), null);
  });

  it('clears a rejected refresh token only when it is still the one we spent', () => {
    assert.deepEqual(planRevokedRefresh(tokens(), 'refresh-old'), { action: 'clear' });
    assert.equal(planRevokedRefresh(null, 'refresh-old').action, 'already-clear');
    const newer = tokens({ refreshToken: 'refresh-newer', accessToken: 'access-newer' });
    assert.deepEqual(planRevokedRefresh(newer, 'refresh-old'), { action: 'keep', record: newer });
  });

  it('releases a lock only for the holder that still has the spent refresh token', () => {
    const locked = tokens({ refreshingUntil: NOW + 1000 });
    assert.equal(clearedLock(locked, NOW + 1000, 'refresh-old')?.refreshingUntil, null);
    assert.equal(clearedLock(locked, NOW + 999, 'refresh-old'), null);
    assert.equal(clearedLock(tokens({ refreshToken: 'refresh-newer', refreshingUntil: NOW + 1000 }), NOW + 1000, 'refresh-old'), null);
  });
});

describe('summary', () => {
  it('joins recovery and the main sleep onto the cycle', () => {
    const days = summarizeWhoop(
      [{
        id: 10,
        start: '2022-04-24T02:25:44.774Z',
        end: '2022-04-25T02:25:44.774Z',
        timezone_offset: '-05:00',
        score: { strain: 5.2 }
      }],
      [{
        cycle_id: 10,
        score: { recovery_score: 44, resting_heart_rate: 64, hrv_rmssd_milli: 31.8 }
      }],
      [
        {
          cycle_id: 10,
          nap: true,
          start: '2022-04-24T18:00:00.000Z',
          end: '2022-04-24T18:20:00.000Z',
          score: { sleep_performance_percentage: 10, stage_summary: { total_light_sleep_time_milli: 1000, total_slow_wave_sleep_time_milli: 0, total_rem_sleep_time_milli: 0 } }
        },
        {
          cycle_id: 10,
          nap: false,
          start: '2022-04-24T02:25:44.774Z',
          end: '2022-04-24T10:25:44.774Z',
          score: {
            sleep_performance_percentage: 98,
            stage_summary: {
              total_in_bed_time_milli: 30000000,
              total_awake_time_milli: 1400000,
              total_light_sleep_time_milli: 14900000,
              total_slow_wave_sleep_time_milli: 6600000,
              total_rem_sleep_time_milli: 5800000
            }
          }
        }
      ]
    );
    assert.equal(days.length, 1);
    assert.equal(days[0].date, '2022-04-23');
    assert.equal(days[0].strain, 5.2);
    assert.deepEqual(days[0].recovery, { score: 44, restingHr: 64, hrvRmssdMilli: 31.8 });
    assert.equal(days[0].sleep?.nap, false);
    assert.equal(days[0].sleep?.performance, 98);
    assert.equal(days[0].sleep?.durationMilli, 14900000 + 6600000 + 5800000);
    assert.equal(localDateFromWhoop('2022-04-24T02:25:44.774Z', '-05:00'), '2022-04-23');
    assert.equal(sleepDurationMilli(undefined, '2022-04-24T02:00:00.000Z', '2022-04-24T03:00:00.000Z'), 60 * 60 * 1000);
    const workouts = summarizeWorkouts([{
      id: 'w1',
      start: '2022-04-24T15:00:00.000Z',
      end: '2022-04-24T16:00:00.000Z',
      timezone_offset: '-05:00',
      sport_name: 'running',
      score: { strain: 8.2, average_heart_rate: 142, kilojoule: 900 }
    }]);
    assert.equal(workouts[0].sport, 'running');
    assert.equal(workouts[0].date, '2022-04-24');
    assert.equal(workouts[0].strain, 8.2);
  });
});

describe('config', () => {
  it('stays unconfigured while the WHOOP placeholders are in place', () => {
    assert.equal(WHOOP_NOT_CONFIGURED, 'WHOOP not configured');
    assert.equal(resolveWhoopConfig({}), null);
    assert.equal(resolveWhoopConfig({
      WHOOP_CLIENT_ID: 'TODO_WHOOP_CLIENT_ID',
      WHOOP_CLIENT_SECRET: 'real-looking'
    }), null);
    const ready = resolveWhoopConfig({
      WHOOP_CLIENT_ID: 'client',
      WHOOP_CLIENT_SECRET: 'secret'
    });
    assert.equal(ready?.redirectUri, 'https://mitpatel.family/.netlify/functions/whoop-callback');
  });

  it('parses a service account without keeping a broken key', () => {
    assert.equal(parseServiceAccount(undefined), null);
    assert.equal(parseServiceAccount('TODO'), null);
    const account = parseServiceAccount(JSON.stringify({
      client_email: 'firebase-adminsdk@our-atlas-6f5f7.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----'
    }));
    assert.equal(account?.client_email, 'firebase-adminsdk@our-atlas-6f5f7.iam.gserviceaccount.com');
    assert.equal(account?.private_key, '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----');
  });

  it('sends the browser back to Train and ignores a foreign host', () => {
    const ok = trainRedirect({ headers: { host: 'deploy-preview-9--mitpatel.netlify.app' } }, 'connected');
    assert.equal(ok.statusCode, 302);
    assert.equal(ok.headers?.Location, 'https://deploy-preview-9--mitpatel.netlify.app/?whoop=connected#train');
    const blocked = trainRedirect({ headers: { host: 'evil.example' } }, 'error', 'state');
    assert.equal(blocked.headers?.Location, 'https://mitpatel.family/?whoop=error&reason=state#train');
  });
});
