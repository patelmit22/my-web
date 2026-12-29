import type { Handler } from '@netlify/functions';
import { verifyRoseUser } from './_rose-auth';
import {
  WHOOP_NOT_CONFIGURED,
  buildAuthorizeUrl,
  buildOauthState,
  createOauthState,
  jsonResponse,
  requireWhoopConfig,
  saveOauthState,
  textResponse,
  whoopIntegrationReady
} from './_whoop';

// A browser redirect cannot send Authorization: Bearer. Putting the Firebase ID
// token in the query string would leak it to WHOOP, the history, and Referer.
// This POST checks the token, stores a one-time state bound to that uid, and
// returns the authorize URL for the client to navigate to.

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return textResponse(405, 'method not allowed');
  const auth = await verifyRoseUser(event);
  if (!auth.ok) return auth.response;
  if (!whoopIntegrationReady()) return textResponse(503, WHOOP_NOT_CONFIGURED);

  try {
    const state = createOauthState();
    await saveOauthState(state, buildOauthState(auth.uid, Date.now()));
    const url = buildAuthorizeUrl(requireWhoopConfig(), state);
    return jsonResponse(200, { url });
  } catch (error) {
    console.error('whoop-login failed', error instanceof Error ? error.name : 'unknown');
    return textResponse(502, 'WHOOP is unavailable right now');
  }
};
