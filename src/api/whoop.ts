import { auth } from './firebaseClient';
import { readCache, writeCache, type Cached } from '../utils/swr';

/** Compact day from `GET /.netlify/functions/whoop-data`. A day is one WHOOP cycle. */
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

export interface WhoopWorkout {
  id: string;
  sport: string;
  start: string;
  end: string | null;
  date: string;
  strain: number | null;
  averageHr: number | null;
  kilojoule: number | null;
}

export interface WhoopProfile {
  firstName: string;
  lastName: string;
  email: string;
}

export interface WhoopBody {
  heightMeter: number | null;
  weightKilogram: number | null;
  maxHeartRate: number | null;
}

export interface WhoopSummary {
  connected: boolean;
  reason?: 'not_linked' | 'revoked';
  detail?: string;
  days?: WhoopDay[];
  workouts?: WhoopWorkout[];
  profile?: WhoopProfile | null;
  body?: WhoopBody | null;
}

const WHOOP_AUTHORIZE_ORIGIN = 'https://api.prod.whoop.com';
const WHOOP_AUTHORIZE_PATH = '/oauth/oauth2/auth';
const WHOOP_CACHE_KEY = 'whoop-summary-v1';
/** Short enough that a new recovery still shows up, long enough to skip repeat loads. */
export const WHOOP_CACHE_TTL_MS = 60_000;

async function bearer(): Promise<string> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('sign in required');
  return token;
}

/**
 * Start WHOOP OAuth. Posts the Firebase ID token same-origin, then navigates
 * to the authorize URL the function returns. The token is not placed in the URL.
 */
export async function connectWhoop(): Promise<void> {
  const resp = await fetch('/.netlify/functions/whoop-login', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await bearer()}` }
  });
  if (!resp.ok) throw new Error(await resp.text());
  const body = await resp.json() as { url?: string };
  if (!body.url) throw new Error('WHOOP login did not return a url');
  const target = new URL(body.url);
  if (target.origin !== WHOOP_AUTHORIZE_ORIGIN || target.pathname !== WHOOP_AUTHORIZE_PATH) {
    throw new Error('unexpected WHOOP authorize URL');
  }
  window.location.assign(target.toString());
}

export function cachedWhoopSummary(now = Date.now()): Cached<WhoopSummary> | null {
  return readCache<WhoopSummary>(WHOOP_CACHE_KEY, WHOOP_CACHE_TTL_MS, now);
}

/** Last 7 days of recovery, sleep, strain, workouts, and profile. Tokens stay on the server. */
export async function fetchWhoopSummary(): Promise<WhoopSummary> {
  const resp = await fetch('/.netlify/functions/whoop-data', {
    headers: { Authorization: `Bearer ${await bearer()}` }
  });
  if (!resp.ok) throw new Error(await resp.text());
  const summary = await resp.json() as WhoopSummary;
  writeCache(WHOOP_CACHE_KEY, summary);
  return summary;
}
