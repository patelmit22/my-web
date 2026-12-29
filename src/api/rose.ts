import { auth } from './firebaseClient';
import { readCache, writeCache } from '../utils/swr';

export interface RoseMessage { role: 'user' | 'assistant'; content: string; }
export type RoseModel = 'haiku' | 'sonnet';

async function roseHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('sign in required');
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

export async function roseChat(messages: RoseMessage[], model: RoseModel = 'haiku'): Promise<string> {
  const resp = await fetch('/.netlify/functions/rose-chat', {
    method: 'POST', headers: await roseHeaders(),
    body: JSON.stringify({ messages, model })
  });
  if (!resp.ok) throw new Error(await resp.text());
  return (await resp.json()).text as string;
}

const ROSE_GREETING_TTL_MS = 10 * 60_000;

export async function roseGreeting(display: string, hour: number, weekday: string): Promise<string> {
  const key = `rose-greeting-v1:${display}:${weekday}:${hour}`;
  const cached = readCache<string>(key, ROSE_GREETING_TTL_MS);
  if (cached?.fresh) return cached.value;
  const resp = await fetch('/.netlify/functions/rose-greeting', {
    method: 'POST', headers: await roseHeaders(),
    body: JSON.stringify({ display, hour, weekday })
  });
  if (!resp.ok) throw new Error(await resp.text());
  const text = (await resp.json()).text as string;
  writeCache(key, text);
  return text;
}

export async function roseWeekly(): Promise<string> {
  const resp = await fetch('/.netlify/functions/rose-weekly', {
    method: 'POST', headers: await roseHeaders(),
    body: JSON.stringify({})
  });
  if (!resp.ok) throw new Error(await resp.text());
  return (await resp.json()).text as string;
}
