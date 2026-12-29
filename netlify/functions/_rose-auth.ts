import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { HandlerEvent, HandlerResponse } from '@netlify/functions';

const PROJECT_ID = 'our-atlas-6f5f7';
const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
  { timeoutDuration: 5000 }
);

const FALLBACK_EMAILS = [
  'patelmit4127@gmail.com',
  'shrushtithakor8125@gmail.com'
];

function allowlist(): Set<string> {
  const configured = process.env.ROSE_ALLOWED_EMAILS?.trim();
  const emails = configured ? configured.split(',') : FALLBACK_EMAILS;
  return new Set(emails.map(email => email.trim().toLowerCase()).filter(email => email.includes('@')));
}

export type RoseAuth =
  | { ok: true; uid: string; email: string }
  | { ok: false; response: HandlerResponse };

export async function verifyRoseUser(event: HandlerEvent): Promise<RoseAuth> {
  const header = event.headers?.authorization || event.headers?.Authorization || '';
  const token = /^Bearer\s+(\S+)$/i.exec(header.trim())?.[1];
  if (!token) return { ok: false, response: { statusCode: 401, body: 'sign in required' } };

  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
      algorithms: ['RS256'],
      clockTolerance: 5,
      requiredClaims: ['exp', 'iat', 'sub', 'auth_time']
    });
    const now = Math.floor(Date.now() / 1000);
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const authTime = payload.auth_time;
    if (typeof payload.sub !== 'string' || !payload.sub || typeof payload.iat !== 'number' || payload.iat > now + 5 || typeof authTime !== 'number' || authTime > now + 5 || !email.includes('@')) {
      return { ok: false, response: { statusCode: 401, body: 'sign in required' } };
    }
    if (!allowlist().has(email)) return { ok: false, response: { statusCode: 403, body: 'not allowed' } };
    return { ok: true, uid: payload.sub, email };
  } catch {
    return { ok: false, response: { statusCode: 401, body: 'sign in required' } };
  }
}

export async function requireRoseUser(event: HandlerEvent): Promise<HandlerResponse | null> {
  const result = await verifyRoseUser(event);
  return result.ok ? null : result.response;
}
