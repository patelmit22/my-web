import { SignJWT, importPKCS8 } from 'jose';
import { webcrypto } from 'node:crypto';

// TODO(Mit): register WHOOP developer app
export const WHOOP_CLIENT_ID_PLACEHOLDER = 'TODO_WHOOP_CLIENT_ID';
// TODO(Mit): register WHOOP developer app
export const WHOOP_CLIENT_SECRET_PLACEHOLDER = 'TODO_WHOOP_CLIENT_SECRET';
export const DEFAULT_WHOOP_REDIRECT_URI = 'https://mitpatel.family/.netlify/functions/whoop-callback';
export const DEFAULT_DATABASE_URL = 'https://our-atlas-6f5f7-default-rtdb.firebaseio.com';
export const WHOOP_NOT_CONFIGURED = 'WHOOP not configured';
export const WHOOP_SCOPES = 'read:recovery read:cycles read:sleep read:workout read:profile offline';

export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
export const REFRESH_SKEW_MS = 60 * 1000;
export const REFRESH_LOCK_MS = 30 * 1000;

const WHOOP_AUTHORIZE_URL = 'https://api.prod.whoop.com/oauth/oauth2/auth';
const WHOOP_TOKEN_URL = 'https://api.prod.whoop.com/oauth/oauth2/token';
// Base URL is the one used by WHOOP's own tutorials (developer.whoop.com).
// Collection paths are the v2 routes on https://developer.whoop.com/api/
const WHOOP_API = 'https://api.prod.whoop.com/developer';
const RECOVERY_PATH = '/v2/recovery';
const SLEEP_PATH = '/v2/activity/sleep';
const CYCLE_PATH = '/v2/cycle';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FIREBASE_SCOPES = 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email';
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export class WhoopNotLinkedError extends Error {
  constructor() {
    super('not linked');
    this.name = 'WhoopNotLinkedError';
  }
}

export class WhoopRevokedError extends Error {
  constructor() {
    super('revoked');
    this.name = 'WhoopRevokedError';
  }
}

export class WhoopBusyError extends Error {
  constructor() {
    super('WHOOP is busy, try again');
    this.name = 'WhoopBusyError';
  }
}

export class WhoopUnauthorizedError extends Error {
  constructor() {
    super('unauthorized');
    this.name = 'WhoopUnauthorizedError';
  }
}

export class WhoopTokenRejectedError extends Error {
  constructor(readonly oauthError: string) {
    super('token rejected');
    this.name = 'WhoopTokenRejectedError';
  }
}

export class WhoopStorageError extends Error {
  constructor() {
    super('storage');
    this.name = 'WhoopStorageError';
  }
}

export class WhoopUnavailableError extends Error {
  constructor() {
    super('WHOOP is unavailable right now');
    this.name = 'WhoopUnavailableError';
  }
}

export interface WhoopConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface OauthStateRecord {
  uid: string;
  exp: number;
}

export interface WhoopTokenRecord {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scope: string;
  updatedAt: number;
  refreshingUntil: number | null;
}

export interface WhoopIssuedTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope?: string;
}

export interface WhoopDay {
  date: string;
  cycleId: number;
  start: string;
  end: string | null;
  strain: number | null;
  recovery: {
    score: number | null;
    restingHr: number | null;
    hrvRmssdMilli: number | null;
  } | null;
  sleep: {
    durationMilli: number | null;
    performance: number | null;
    nap: boolean;
    stages: {
      awakeMilli: number;
      lightMilli: number;
      slowWaveMilli: number;
      remMilli: number;
      inBedMilli: number;
    } | null;
  } | null;
}

interface WhoopStageSummary {
  total_in_bed_time_milli?: number;
  total_awake_time_milli?: number;
  total_light_sleep_time_milli?: number;
  total_slow_wave_sleep_time_milli?: number;
  total_rem_sleep_time_milli?: number;
}

interface WhoopCycle {
  id?: number;
  start?: string;
  end?: string | null;
  timezone_offset?: string;
  score?: { strain?: number } | null;
}

interface WhoopRecovery {
  cycle_id?: number;
  score?: {
    recovery_score?: number;
    resting_heart_rate?: number;
    hrv_rmssd_milli?: number;
  } | null;
}

interface WhoopSleep {
  id?: string;
  cycle_id?: number;
  start?: string;
  end?: string;
  nap?: boolean;
  score?: {
    sleep_performance_percentage?: number;
    stage_summary?: WhoopStageSummary;
  } | null;
}

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

interface HeaderBag {
  headers: Record<string, string | undefined>;
}

export interface HttpResult {
  statusCode: number;
  headers?: Record<string, string>;
  body: string;
}

type LockDecision =
  | { action: 'use' }
  | { action: 'wait' }
  | { action: 'refresh'; lockUntil: number; record: WhoopTokenRecord };

type Env = Record<string, string | undefined>;

export function resolveWhoopConfig(env: Env): WhoopConfig | null {
  const clientId = env.WHOOP_CLIENT_ID?.trim() || WHOOP_CLIENT_ID_PLACEHOLDER;
  const clientSecret = env.WHOOP_CLIENT_SECRET?.trim() || WHOOP_CLIENT_SECRET_PLACEHOLDER;
  const redirectUri = env.WHOOP_REDIRECT_URI?.trim() || DEFAULT_WHOOP_REDIRECT_URI;
  if (clientId.startsWith('TODO') || clientSecret.startsWith('TODO')) return null;
  if (!redirectUri.startsWith('https://')) return null;
  return { clientId, clientSecret, redirectUri };
}

export function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('TODO')) return null;
  try {
    let parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'string') parsed = JSON.parse(parsed);
    if (!parsed || typeof parsed !== 'object') return null;
    const row = parsed as { client_email?: unknown; private_key?: unknown };
    if (typeof row.client_email !== 'string' || typeof row.private_key !== 'string') return null;
    if (!row.client_email.includes('@') || !row.private_key.includes('PRIVATE KEY')) return null;
    return {
      client_email: row.client_email,
      private_key: row.private_key.replace(/\\n/g, '\n')
    };
  } catch {
    return null;
  }
}

export function whoopIntegrationReady(env: Env = process.env): boolean {
  return resolveWhoopConfig(env) != null && parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT) != null;
}

export function requireWhoopConfig(env: Env = process.env): WhoopConfig {
  const config = resolveWhoopConfig(env);
  if (!config || !parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT)) {
    throw new WhoopUnavailableError();
  }
  return config;
}

export function createOauthState(): string {
  const bytes = new Uint8Array(32);
  webcrypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString('base64url');
}

export function isOauthState(value: string): boolean {
  return /^[A-Za-z0-9_-]{8,128}$/.test(value);
}

export function isRtdbKey(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export function isAuthorizationCode(value: string): boolean {
  return value.length >= 1 && value.length <= 1024 && /^[\x21-\x7E]+$/.test(value);
}

export function buildOauthState(uid: string, now: number): OauthStateRecord {
  return { uid, exp: now + OAUTH_STATE_TTL_MS };
}

export function readOauthState(record: unknown, now: number): { ok: true; uid: string } | { ok: false; reason: 'missing' | 'expired' | 'malformed' } {
  if (record == null) return { ok: false, reason: 'missing' };
  if (typeof record !== 'object') return { ok: false, reason: 'malformed' };
  const uid = (record as { uid?: unknown }).uid;
  const exp = (record as { exp?: unknown }).exp;
  if (typeof uid !== 'string' || !isRtdbKey(uid) || typeof exp !== 'number' || !Number.isFinite(exp)) {
    return { ok: false, reason: 'malformed' };
  }
  if (exp <= now) return { ok: false, reason: 'expired' };
  return { ok: true, uid };
}

export function buildAuthorizeUrl(config: WhoopConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: WHOOP_SCOPES,
    state
  });
  return `${WHOOP_AUTHORIZE_URL}?${params.toString().replace(/\+/g, '%20')}`;
}

export function tokenNeedsRefresh(record: WhoopTokenRecord, now: number): boolean {
  return record.expiresAt - now <= REFRESH_SKEW_MS;
}

export function decideTokenAccess(record: WhoopTokenRecord, now: number, rejectedAccessToken?: string): LockDecision {
  const lockHeld = record.refreshingUntil != null && record.refreshingUntil > now;
  if (lockHeld) return { action: 'wait' };
  const rejected = rejectedAccessToken != null && record.accessToken === rejectedAccessToken;
  if (!rejected && !tokenNeedsRefresh(record, now)) return { action: 'use' };
  const lockUntil = now + REFRESH_LOCK_MS;
  return {
    action: 'refresh',
    lockUntil,
    record: { ...record, refreshingUntil: lockUntil }
  };
}

export function tokenRecordFromIssued(issued: WhoopIssuedTokens, now: number, scopeFallback: string): WhoopTokenRecord {
  return {
    accessToken: issued.access_token,
    refreshToken: issued.refresh_token,
    expiresAt: now + issued.expires_in * 1000,
    scope: issued.scope?.trim() || scopeFallback,
    updatedAt: now,
    refreshingUntil: null
  };
}

/**
 * Persist a rotated refresh token when the stored one is still the token we
 * just spent, or the row was cleared underneath us. Never overwrite a different
 * refresh token — that row is a newer rotation.
 */
export function recordFromRefresh(
  current: WhoopTokenRecord | null,
  spentRefreshToken: string,
  issued: WhoopIssuedTokens,
  now: number,
  scopeFallback: string
): WhoopTokenRecord | null {
  if (!issued.access_token || !issued.refresh_token || !Number.isFinite(issued.expires_in)) return null;
  if (current && current.refreshToken !== spentRefreshToken) return null;
  return tokenRecordFromIssued(issued, now, current?.scope || scopeFallback);
}

export function planRevokedRefresh(
  current: WhoopTokenRecord | null,
  spentRefreshToken: string
): { action: 'clear' } | { action: 'keep'; record: WhoopTokenRecord } | { action: 'already-clear' } {
  if (!current) return { action: 'already-clear' };
  if (current.refreshToken === spentRefreshToken) return { action: 'clear' };
  return { action: 'keep', record: current };
}

export function clearedLock(record: WhoopTokenRecord, expectedLockUntil: number, spentRefreshToken: string): WhoopTokenRecord | null {
  if (record.refreshingUntil !== expectedLockUntil) return null;
  if (record.refreshToken !== spentRefreshToken) return null;
  return { ...record, refreshingUntil: null };
}

export function normalizeToken(value: unknown): WhoopTokenRecord | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<WhoopTokenRecord>;
  if (typeof row.accessToken !== 'string' || !row.accessToken) return null;
  if (typeof row.refreshToken !== 'string' || !row.refreshToken) return null;
  if (typeof row.expiresAt !== 'number' || !Number.isFinite(row.expiresAt)) return null;
  return {
    accessToken: row.accessToken,
    refreshToken: row.refreshToken,
    expiresAt: row.expiresAt,
    scope: typeof row.scope === 'string' ? row.scope : '',
    updatedAt: typeof row.updatedAt === 'number' ? row.updatedAt : 0,
    refreshingUntil: typeof row.refreshingUntil === 'number' ? row.refreshingUntil : null
  };
}

export function localDateFromWhoop(startIso: string, timezoneOffset?: string): string {
  const instant = Date.parse(startIso);
  if (!Number.isFinite(instant)) return '';
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(timezoneOffset || '');
  let shift = 0;
  if (match) {
    const sign = match[1] === '-' ? -1 : 1;
    shift = sign * (Number(match[2]) * 60 + Number(match[3])) * 60_000;
  }
  return new Date(instant + shift).toISOString().slice(0, 10);
}

export function sleepDurationMilli(stages: WhoopStageSummary | undefined, start?: string, end?: string): number | null {
  if (stages) {
    const total = finite(stages.total_light_sleep_time_milli) + finite(stages.total_slow_wave_sleep_time_milli) + finite(stages.total_rem_sleep_time_milli);
    if (total > 0) return total;
  }
  if (start && end) {
    const ms = Date.parse(end) - Date.parse(start);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return null;
}

export function summarizeWhoop(cycles: WhoopCycle[], recoveries: WhoopRecovery[], sleeps: WhoopSleep[]): WhoopDay[] {
  const recoveryByCycle = new Map<number, WhoopRecovery>();
  for (const recovery of recoveries) {
    if (typeof recovery?.cycle_id === 'number') recoveryByCycle.set(recovery.cycle_id, recovery);
  }
  const sleepsByCycle = new Map<number, WhoopSleep[]>();
  for (const sleep of sleeps) {
    if (typeof sleep?.cycle_id !== 'number') continue;
    const list = sleepsByCycle.get(sleep.cycle_id) ?? [];
    list.push(sleep);
    sleepsByCycle.set(sleep.cycle_id, list);
  }

  const days: WhoopDay[] = [];
  for (const cycle of cycles) {
    if (typeof cycle?.id !== 'number' || typeof cycle.start !== 'string') continue;
    const sleep = pickSleep(sleepsByCycle.get(cycle.id) ?? []);
    days.push({
      date: localDateFromWhoop(cycle.start, cycle.timezone_offset),
      cycleId: cycle.id,
      start: cycle.start,
      end: typeof cycle.end === 'string' ? cycle.end : null,
      strain: typeof cycle.score?.strain === 'number' ? cycle.score.strain : null,
      recovery: recoveryView(recoveryByCycle.get(cycle.id)),
      sleep: sleepView(sleep)
    });
  }
  days.sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0));
  return days;
}

export function jsonResponse(statusCode: number, body: unknown): HttpResult {
  return {
    statusCode,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    body: JSON.stringify(body)
  };
}

export function textResponse(statusCode: number, body: string): HttpResult {
  return { statusCode, headers: { 'cache-control': 'no-store' }, body };
}

export function trainRedirect(event: HeaderBag, flag: 'connected' | 'error', reason?: string): HttpResult {
  const origin = redirectOrigin(event);
  const allowedReason = reason && ['denied', 'state', 'exchange', 'storage', 'missing'].includes(reason) ? reason : '';
  const query = flag === 'error'
    ? `whoop=error${allowedReason ? `&reason=${allowedReason}` : ''}`
    : 'whoop=connected';
  return {
    statusCode: 302,
    headers: {
      Location: `${origin}/?${query}#train`,
      'cache-control': 'no-store'
    },
    body: ''
  };
}

export async function saveOauthState(state: string, record: OauthStateRecord): Promise<void> {
  if (!isOauthState(state) || !isRtdbKey(record.uid)) throw new WhoopStorageError();
  await rtdbPut(`whoopOauthState/${state}`, record);
}

export async function lookupOauthState(state: string, now: number): Promise<string | null> {
  if (!isOauthState(state)) return null;
  const path = `whoopOauthState/${state}`;
  const snap = await rtdbGet(path);
  const parsed = readOauthState(snap.value, now);
  if (!parsed.ok) {
    if (parsed.reason === 'expired' && snap.etag) await rtdbCompareAndPut(path, null, snap.etag);
    return null;
  }
  return parsed.uid;
}

export async function consumeOauthState(state: string, now: number): Promise<string | null> {
  if (!isOauthState(state)) return null;
  const path = `whoopOauthState/${state}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const snap = await rtdbGet(path);
    const parsed = readOauthState(snap.value, now);
    if (!parsed.ok) {
      if (parsed.reason === 'expired' && snap.etag) await rtdbCompareAndPut(path, null, snap.etag);
      return null;
    }
    if (!snap.etag) continue;
    const removed = await rtdbCompareAndPut(path, null, snap.etag);
    if (removed) return parsed.uid;
  }
  return null;
}

export async function storeWhoopTokens(uid: string, record: WhoopTokenRecord): Promise<void> {
  if (!isRtdbKey(uid)) throw new WhoopStorageError();
  await rtdbPut(`whoopTokens/${uid}`, record);
}

export async function clearWhoopTokens(uid: string): Promise<void> {
  if (!isRtdbKey(uid)) throw new WhoopStorageError();
  await rtdbPut(`whoopTokens/${uid}`, null);
}

export async function accessTokenFor(uid: string, options?: { rejectedAccessToken?: string }): Promise<string> {
  if (!isRtdbKey(uid)) throw new WhoopNotLinkedError();
  const config = requireWhoopConfig();
  const path = `whoopTokens/${uid}`;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const snap = await rtdbGet(path);
    const record = normalizeToken(snap.value);
    if (!record) throw new WhoopNotLinkedError();
    const decision = decideTokenAccess(record, Date.now(), options?.rejectedAccessToken);
    if (decision.action === 'use') return record.accessToken;
    if (decision.action === 'wait' || !snap.etag) {
      await delay(400);
      continue;
    }
    const locked = await rtdbCompareAndPut(path, decision.record, snap.etag);
    if (!locked) continue;
    try {
      const issued = await refreshWhoopToken(config, record.refreshToken);
      return await persistRefresh(uid, record.refreshToken, issued, record.scope);
    } catch (error) {
      if (error instanceof WhoopTokenRejectedError) {
        const kept = await settleRejectedRefresh(uid, record.refreshToken);
        if (kept) return kept.accessToken;
        throw new WhoopRevokedError();
      }
      await releaseLock(uid, decision.lockUntil, record.refreshToken);
      throw error;
    }
  }
  throw new WhoopBusyError();
}

export async function recentWhoopDays(uid: string): Promise<WhoopDay[]> {
  let access = await accessTokenFor(uid);
  try {
    return await fetchWhoopWindow(access);
  } catch (error) {
    if (!(error instanceof WhoopUnauthorizedError)) throw error;
  }
  try {
    access = await accessTokenFor(uid, { rejectedAccessToken: access });
  } catch (error) {
    if (error instanceof WhoopRevokedError) throw error;
    throw error;
  }
  try {
    return await fetchWhoopWindow(access);
  } catch (error) {
    if (error instanceof WhoopUnauthorizedError) {
      await clearWhoopTokens(uid);
      throw new WhoopRevokedError();
    }
    throw error;
  }
}

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function pickSleep(list: WhoopSleep[]): WhoopSleep | null {
  if (!list.length) return null;
  return [...list].sort((a, b) => {
    const napDelta = Number(Boolean(a.nap)) - Number(Boolean(b.nap));
    if (napDelta !== 0) return napDelta;
    return (sleepDurationMilli(b.score?.stage_summary, b.start, b.end) ?? 0)
      - (sleepDurationMilli(a.score?.stage_summary, a.start, a.end) ?? 0);
  })[0];
}

function recoveryView(recovery: WhoopRecovery | undefined): WhoopDay['recovery'] {
  if (!recovery?.score) return null;
  return {
    score: typeof recovery.score.recovery_score === 'number' ? recovery.score.recovery_score : null,
    restingHr: typeof recovery.score.resting_heart_rate === 'number' ? recovery.score.resting_heart_rate : null,
    hrvRmssdMilli: typeof recovery.score.hrv_rmssd_milli === 'number' ? recovery.score.hrv_rmssd_milli : null
  };
}

function sleepView(sleep: WhoopSleep | null): WhoopDay['sleep'] {
  if (!sleep) return null;
  const stages = sleep.score?.stage_summary;
  return {
    durationMilli: sleepDurationMilli(stages, sleep.start, sleep.end),
    performance: typeof sleep.score?.sleep_performance_percentage === 'number' ? sleep.score.sleep_performance_percentage : null,
    nap: Boolean(sleep.nap),
    stages: stages ? {
      awakeMilli: finite(stages.total_awake_time_milli),
      lightMilli: finite(stages.total_light_sleep_time_milli),
      slowWaveMilli: finite(stages.total_slow_wave_sleep_time_milli),
      remMilli: finite(stages.total_rem_sleep_time_milli),
      inBedMilli: finite(stages.total_in_bed_time_milli)
    } : null
  };
}

function redirectOrigin(event: HeaderBag): string {
  const host = (header(event, 'x-forwarded-host') || header(event, 'host') || 'mitpatel.family')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const allowed = host === 'mitpatel.family'
    || host.endsWith('.mitpatel.family')
    || host.endsWith('.netlify.app')
    || host === 'localhost'
    || host.startsWith('localhost:')
    || host === '127.0.0.1'
    || host.startsWith('127.0.0.1:');
  const safeHost = allowed ? host : 'mitpatel.family';
  const local = safeHost.startsWith('localhost') || safeHost.startsWith('127.0.0.1');
  return `${local ? 'http' : 'https'}://${safeHost}`;
}

function header(event: HeaderBag, name: string): string {
  const direct = event.headers[name] ?? event.headers[name.toLowerCase()];
  if (direct) return direct;
  const found = Object.entries(event.headers).find(([key]) => key.toLowerCase() === name);
  return found?.[1] || '';
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

async function persistRefresh(uid: string, spentRefreshToken: string, issued: WhoopIssuedTokens, scopeFallback: string): Promise<string> {
  const path = `whoopTokens/${uid}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const snap = await rtdbGet(path);
    const current = normalizeToken(snap.value);
    const next = recordFromRefresh(current, spentRefreshToken, issued, Date.now(), scopeFallback);
    if (!next) {
      if (current && !tokenNeedsRefresh(current, Date.now())) return current.accessToken;
      throw new WhoopStorageError();
    }
    if (!snap.etag) continue;
    const wrote = await rtdbCompareAndPut(path, next, snap.etag);
    if (wrote) return next.accessToken;
  }
  throw new WhoopStorageError();
}

async function settleRejectedRefresh(uid: string, spentRefreshToken: string): Promise<WhoopTokenRecord | null> {
  const path = `whoopTokens/${uid}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const snap = await rtdbGet(path);
    const current = normalizeToken(snap.value);
    const plan = planRevokedRefresh(current, spentRefreshToken);
    if (plan.action === 'keep') return plan.record;
    if (plan.action === 'already-clear') return null;
    if (!snap.etag) continue;
    const cleared = await rtdbCompareAndPut(path, null, snap.etag);
    if (cleared) return null;
  }
  return null;
}

async function releaseLock(uid: string, expectedLockUntil: number, spentRefreshToken: string): Promise<void> {
  const path = `whoopTokens/${uid}`;
  const snap = await rtdbGet(path);
  const current = normalizeToken(snap.value);
  if (!current || !snap.etag) return;
  const next = clearedLock(current, expectedLockUntil, spentRefreshToken);
  if (!next) return;
  await rtdbCompareAndPut(path, next, snap.etag);
}

async function exchangeAuthorizationCode(config: WhoopConfig, code: string): Promise<WhoopIssuedTokens> {
  return requestWhoopToken(config, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
    client_secret: config.clientSecret
  });
}

async function refreshWhoopToken(config: WhoopConfig, refreshToken: string): Promise<WhoopIssuedTokens> {
  return requestWhoopToken(config, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    scope: 'offline'
  });
}

async function requestWhoopToken(config: WhoopConfig, fields: Record<string, string>): Promise<WhoopIssuedTokens> {
  let response: Response;
  try {
    response = await fetch(WHOOP_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields)
    });
  } catch {
    throw new WhoopUnavailableError();
  }
  let body: unknown = null;
  try { body = await response.json(); } catch { body = null; }
  const record = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const oauthError = typeof record.error === 'string' ? record.error : '';
  if (response.status === 400 || response.status === 401) {
    if (oauthError === 'invalid_grant' || oauthError === 'invalid_token') throw new WhoopTokenRejectedError(oauthError);
    throw new WhoopUnavailableError();
  }
  if (!response.ok) throw new WhoopUnavailableError();
  if (typeof record.access_token !== 'string' || typeof record.refresh_token !== 'string' || typeof record.expires_in !== 'number') {
    throw new WhoopUnavailableError();
  }
  return {
    access_token: record.access_token,
    refresh_token: record.refresh_token,
    expires_in: record.expires_in,
    scope: typeof record.scope === 'string' ? record.scope : undefined
  };
}

async function fetchWhoopWindow(accessToken: string): Promise<WhoopDay[]> {
  const end = new Date();
  const start = new Date(end.getTime() - WINDOW_MS);
  const query = { start: start.toISOString(), end: end.toISOString() };
  const [cycles, recoveries, sleeps] = await Promise.all([
    whoopCollection<WhoopCycle>(accessToken, CYCLE_PATH, query),
    whoopCollection<WhoopRecovery>(accessToken, RECOVERY_PATH, query),
    whoopCollection<WhoopSleep>(accessToken, SLEEP_PATH, query)
  ]);
  return summarizeWhoop(cycles, recoveries, sleeps);
}

async function whoopCollection<T>(accessToken: string, path: string, range: { start: string; end: string }): Promise<T[]> {
  const records: T[] = [];
  const seen = new Set<string>();
  let nextToken = '';
  for (let page = 0; page < 4; page += 1) {
    const params = new URLSearchParams({ limit: '25', start: range.start, end: range.end });
    if (nextToken) params.set('nextToken', nextToken);
    const body = await whoopGet<{ records?: T[]; next_token?: string | null }>(accessToken, `${path}?${params.toString()}`);
    records.push(...(body.records ?? []));
    if (!body.next_token || seen.has(body.next_token)) break;
    seen.add(body.next_token);
    nextToken = body.next_token;
  }
  return records;
}

async function whoopGet<T>(accessToken: string, pathAndQuery: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${WHOOP_API}${pathAndQuery}`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
  } catch {
    throw new WhoopUnavailableError();
  }
  if (response.status === 401) throw new WhoopUnauthorizedError();
  if (!response.ok) throw new WhoopUnavailableError();
  try {
    return await response.json() as T;
  } catch {
    throw new WhoopUnavailableError();
  }
}

let googleToken: { value: string; exp: number } | null = null;

async function firebaseAccessToken(): Promise<string> {
  const now = Date.now();
  if (googleToken && googleToken.exp - now > 60_000) return googleToken.value;
  const account = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  if (!account) throw new WhoopStorageError();
  const key = await importPKCS8(account.private_key, 'RS256');
  const assertion = await new SignJWT({ scope: FIREBASE_SCOPES })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience(GOOGLE_TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key);
  let response: Response;
  try {
    response = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion
      })
    });
  } catch {
    throw new WhoopStorageError();
  }
  if (!response.ok) throw new WhoopStorageError();
  const json = await response.json() as { access_token?: string; expires_in?: number };
  if (!json.access_token) throw new WhoopStorageError();
  googleToken = { value: json.access_token, exp: now + (json.expires_in ?? 3600) * 1000 };
  return json.access_token;
}

interface RtdbSnap {
  value: unknown;
  etag: string | null;
}

function databaseUrl(): string {
  return (process.env.FIREBASE_DATABASE_URL || DEFAULT_DATABASE_URL).replace(/\/$/, '');
}

function rtdbUrl(path: string, accessToken: string): string {
  // A service-account access token is passed as `access_token`, which is how
  // the RTDB REST API authenticates admin requests. Callers must not log the URL.
  const url = new URL(`${databaseUrl()}/${path}.json`);
  url.searchParams.set('access_token', accessToken);
  return url.toString();
}

async function rtdbGet(path: string): Promise<RtdbSnap> {
  const accessToken = await firebaseAccessToken();
  let response: Response;
  try {
    response = await fetch(rtdbUrl(path, accessToken), { headers: { 'X-Firebase-ETag': 'true' } });
  } catch {
    throw new WhoopStorageError();
  }
  if (!response.ok) throw new WhoopStorageError();
  return { value: await response.json() as unknown, etag: response.headers.get('etag') };
}

async function rtdbPut(path: string, value: unknown): Promise<void> {
  const accessToken = await firebaseAccessToken();
  let response: Response;
  try {
    response = await fetch(rtdbUrl(path, accessToken), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value)
    });
  } catch {
    throw new WhoopStorageError();
  }
  if (!response.ok) throw new WhoopStorageError();
}

async function rtdbCompareAndPut(path: string, value: unknown, etag: string): Promise<boolean> {
  const accessToken = await firebaseAccessToken();
  let response: Response;
  try {
    response = await fetch(rtdbUrl(path, accessToken), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'if-match': etag,
        'X-Firebase-ETag': 'true'
      },
      body: JSON.stringify(value)
    });
  } catch {
    throw new WhoopStorageError();
  }
  if (response.status === 412) return false;
  if (!response.ok) throw new WhoopStorageError();
  return true;
}

export { exchangeAuthorizationCode };
