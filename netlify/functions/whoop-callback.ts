import type { Handler } from '@netlify/functions';
import {
  WHOOP_NOT_CONFIGURED,
  WHOOP_SCOPES,
  WhoopStorageError,
  consumeOauthState,
  exchangeAuthorizationCode,
  isAuthorizationCode,
  isOauthState,
  lookupOauthState,
  requireWhoopConfig,
  storeWhoopTokens,
  textResponse,
  tokenRecordFromIssued,
  trainRedirect,
  whoopIntegrationReady
} from './_whoop';

export const handler: Handler = async event => {
  if (event.httpMethod !== 'GET') return textResponse(405, 'method not allowed');
  if (!whoopIntegrationReady()) return textResponse(503, WHOOP_NOT_CONFIGURED);

  const params = event.queryStringParameters || {};
  if (params.error) return trainRedirect(event, 'error', 'denied');

  const code = params.code || '';
  const state = params.state || '';
  if (!code || !state) return trainRedirect(event, 'error', 'missing');
  if (!isOauthState(state)) return trainRedirect(event, 'error', 'state');
  if (!isAuthorizationCode(code)) return trainRedirect(event, 'error', 'exchange');

  try {
    const uid = await lookupOauthState(state, Date.now());
    if (!uid) return trainRedirect(event, 'error', 'state');
    const issued = await exchangeAuthorizationCode(requireWhoopConfig(), code);
    await storeWhoopTokens(uid, tokenRecordFromIssued(issued, Date.now(), WHOOP_SCOPES));
    try {
      await consumeOauthState(state, Date.now());
    } catch (error) {
      console.error('whoop-callback state cleanup failed', error instanceof Error ? error.name : 'unknown');
    }
    return trainRedirect(event, 'connected');
  } catch (error) {
    console.error('whoop-callback failed', error instanceof Error ? error.name : 'unknown');
    return trainRedirect(event, 'error', error instanceof WhoopStorageError ? 'storage' : 'exchange');
  }
};
