export type WhoopBand = 'good' | 'okay' | 'low' | 'unknown';

export interface WhoopReading {
  date: string;
  strain: number | null;
  recovery: { score: number | null; restingHr: number | null; hrvRmssdMilli: number | null } | null;
  sleep: { performance: number | null } | null;
}

export function sleepBand(performance: number | null | undefined): WhoopBand {
  if (typeof performance !== 'number' || !Number.isFinite(performance)) return 'unknown';
  if (performance >= 85) return 'good';
  if (performance >= 70) return 'okay';
  return 'low';
}

/** WHOOP paints recovery green from 67, yellow from 34, and red below that. */
export function recoveryBand(score: number | null | undefined): WhoopBand {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 'unknown';
  if (score >= 67) return 'good';
  if (score >= 34) return 'okay';
  return 'low';
}

/**
 * Compare today's resting heart rate and HRV with the other days in the window.
 * Higher HRV and a resting heart rate at or below the average are the good side.
 */
export function heartBand(
  today: { restingHr: number | null; hrv: number | null },
  earlier: Array<{ restingHr: number | null; hrv: number | null }>
): WhoopBand {
  const hrvAverage = average(earlier.map(day => day.hrv));
  const hrAverage = average(earlier.map(day => day.restingHr));
  const votes: WhoopBand[] = [];
  if (today.hrv != null && hrvAverage != null) {
    if (today.hrv >= hrvAverage) votes.push('good');
    else if (today.hrv < hrvAverage * 0.9) votes.push('low');
    else votes.push('okay');
  }
  if (today.restingHr != null && hrAverage != null) {
    if (today.restingHr <= hrAverage) votes.push('good');
    else if (today.restingHr > hrAverage * 1.05) votes.push('low');
    else votes.push('okay');
  }
  if (!votes.length) return 'unknown';
  if (votes.includes('low')) return 'low';
  if (votes.every(vote => vote === 'good')) return 'good';
  return 'okay';
}

export function sleepWords(band: WhoopBand): string {
  if (band === 'good') return 'Sleep is in good condition';
  if (band === 'okay') return 'Sleep was alright — nothing to force';
  if (band === 'low') return 'Sleep was light — be kind today';
  return 'Sleep is not scored yet';
}

export function recoveryWords(band: WhoopBand): string {
  if (band === 'good') return "You're recovered and ready to push";
  if (band === 'okay') return 'Recovery is okay — keep the day measured';
  if (band === 'low') return 'Recovery is low — keep today easy';
  return 'Recovery is not in yet';
}

export function heartWords(band: WhoopBand): string {
  if (band === 'good') return 'My heart is in good condition';
  if (band === 'okay') return 'Heart is steady enough for today';
  if (band === 'low') return 'Heart wants a quieter day';
  return 'Heart needs a few more days to compare';
}

export function sleepShort(band: WhoopBand): string {
  if (band === 'good') return 'good';
  if (band === 'okay') return 'okay';
  if (band === 'low') return 'light';
  return 'waiting';
}

export function recoveryShort(band: WhoopBand): string {
  if (band === 'good') return 'ready to push';
  if (band === 'okay') return 'steady';
  if (band === 'low') return 'go easy';
  return 'waiting';
}

export function hasWhoopReadings(days: WhoopReading[]): boolean {
  return days.some(day =>
    day.strain != null
    || day.recovery?.score != null
    || day.recovery?.restingHr != null
    || day.recovery?.hrvRmssdMilli != null
    || day.sleep?.performance != null
  );
}

export function homeWhoopCopy(days: WhoopReading[]): { sleep: string; recovery: string; heart: string; sleepBand: WhoopBand; recoveryBand: WhoopBand; heartBand: WhoopBand } {
  const latest = days[0];
  const earlier = days.slice(1).map(day => ({
    restingHr: day.recovery?.restingHr ?? null,
    hrv: day.recovery?.hrvRmssdMilli ?? null
  }));
  const sleep = sleepBand(latest?.sleep?.performance);
  const recovery = recoveryBand(latest?.recovery?.score);
  const heart = heartBand({
    restingHr: latest?.recovery?.restingHr ?? null,
    hrv: latest?.recovery?.hrvRmssdMilli ?? null
  }, earlier);
  return {
    sleep: sleepWords(sleep),
    recovery: recoveryWords(recovery),
    heart: heartWords(heart),
    sleepBand: sleep,
    recoveryBand: recovery,
    heartBand: heart
  };
}

export function formatDuration(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
  const minutes = Math.round(ms / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}h ${rest}m` : `${rest}m`;
}

function average(values: Array<number | null | undefined>): number | null {
  const numbers = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (!numbers.length) return null;
  return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
}

export const DAILY_QUOTES = [
  'Small things, done daily, add up.',
  'Rest is part of the work.',
  'Show up, then adjust.',
  'Steady beats perfect.',
  'One good night changes the day.',
  'Leave a little in the tank.',
  'The quiet days count too.'
];

export function quoteForDate(dateKey: string): string {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i += 1) hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  return DAILY_QUOTES[hash % DAILY_QUOTES.length];
}

export function shiftDateKey(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, (month || 1) - 1, (day || 1) + days));
  return date.toISOString().slice(0, 10);
}

/** Consecutive green recoveries (67+) ending today, or yesterday if today is not scored yet. */
export function greenRecoveryStreak(days: Array<{ date: string; score: number | null }>, today: string): number {
  const scores = new Map<string, number | null>();
  for (const day of days) scores.set(day.date, day.score);
  let cursor = scores.has(today) ? today : shiftDateKey(today, -1);
  let streak = 0;
  while (scores.has(cursor)) {
    const score = scores.get(cursor);
    if (typeof score !== 'number' || score < 67) break;
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

export function hrvVersusAverage(latest: number | null, earlier: Array<number | null>): number | null {
  if (typeof latest !== 'number' || !Number.isFinite(latest)) return null;
  const avg = average(earlier);
  if (avg == null) return null;
  return Math.round(latest - avg);
}

export function formatHrvDelta(delta: number): string {
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
  return `HRV ${sign}${Math.abs(delta)} ms vs 7-day avg`;
}

export function weekStrain(values: Array<number | null>): number | null {
  const numbers = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (!numbers.length) return null;
  return Math.round(numbers.reduce((sum, value) => sum + value, 0) * 10) / 10;
}

export function formatWhoopDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
