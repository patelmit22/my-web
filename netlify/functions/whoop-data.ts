import type { Handler } from '@netlify/functions';
import { verifyRoseUser } from './_rose-auth';
import {
  WHOOP_NOT_CONFIGURED,
  WhoopBusyError,
  WhoopNotLinkedError,
  WhoopRevokedError,
  jsonResponse,
  loadWhoopSnapshot,
  textResponse,
  whoopIntegrationReady
} from './_whoop';

export const handler: Handler = async event => {
  if (event.httpMethod !== 'GET') return textResponse(405, 'method not allowed');
  const auth = await verifyRoseUser(event);
  if (!auth.ok) return auth.response;
  if (!whoopIntegrationReady()) return textResponse(503, WHOOP_NOT_CONFIGURED);

  try {
    const snapshot = await loadWhoopSnapshot(auth.uid);
    return jsonResponse(200, { connected: true, ...snapshot });
  } catch (error) {
    if (error instanceof WhoopNotLinkedError) return jsonResponse(200, { connected: false, reason: 'not_linked' });
    if (error instanceof WhoopRevokedError) {
      console.error('whoop-data', error.detail);
      return jsonResponse(200, { connected: false, reason: 'revoked', detail: error.detail });
    }
    if (error instanceof WhoopBusyError) return textResponse(503, 'WHOOP is busy, try again');
    console.error('whoop-data failed', error instanceof Error ? error.name : 'unknown');
    return textResponse(502, 'WHOOP is unavailable right now');
  }
};
