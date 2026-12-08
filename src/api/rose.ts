import { auth } from './firebaseClient';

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

export async function roseGreeting(display: string, hour: number, weekday: string): Promise<string> {
  const resp = await fetch('/.netlify/functions/rose-greeting', {
    method: 'POST', headers: await roseHeaders(),
    body: JSON.stringify({ display, hour, weekday })
  });
  if (!resp.ok) throw new Error(await resp.text());
  return (await resp.json()).text as string;
}

export async function roseWeekly(): Promise<string> {
  const resp = await fetch('/.netlify/functions/rose-weekly', {
    method: 'POST', headers: await roseHeaders(),
    body: JSON.stringify({})
  });
  if (!resp.ok) throw new Error(await resp.text());
  return (await resp.json()).text as string;
}
