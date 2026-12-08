import type { Handler } from '@netlify/functions';
import {
  WHOOP_NOT_CONFIGURED,
  WHOOP_SCOPES,
  WhoopStorageError,
  WhoopTokenRejectedError,
  WhoopUnavailableError,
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
  if (params.error) {
    console.error('whoop-callback', 'denied');
    return trainRedirect(event, 'error', 'denied');
  }

  const code = params.code || '';
  const state = params.state || '';
  if (!code || !state) {
    console.error('whoop-callback', 'missing');
    return trainRedirect(event, 'error', 'missing');
  }
  if (!isOauthState(state)) {
    console.error('whoop-callback', 'state_malformed', state.length);
    return trainRedirect(event, 'error', 'state_malformed');
  }
  if (!isAuthorizationCode(code)) {
    console.error('whoop-callback', 'code_rejected', code.length);
    return trainRedirect(event, 'error', 'code_rejected');
  }

  try {
    const lookedUp = await lookupOauthState(state, Date.now());
    if (!('uid' in lookedUp)) {
      console.error('whoop-callback', `state_${lookedUp.reason}`);
      return trainRedirect(event, 'error', `state_${lookedUp.reason}`);
    }
    const issued = await exchangeAuthorizationCode(requireWhoopConfig(), code);
    await storeWhoopTokens(lookedUp.uid, tokenRecordFromIssued(issued, Date.now(), WHOOP_SCOPES));
    try {
      await consumeOauthState(state, Date.now());
    } catch (error) {
      console.error('whoop-callback', 'state_cleanup', error instanceof Error ? error.name : 'unknown');
    }
    console.log('whoop-callback', 'connected');
    return trainRedirect(event, 'connected');
  } catch (error) {
    const status = error instanceof WhoopTokenRejectedError || error instanceof WhoopUnavailableError ? error.status : 0;
    const category = error instanceof WhoopStorageError ? 'storage' : error instanceof WhoopTokenRejectedError ? 'token_rejected' : 'exchange';
    console.error('whoop-callback', category, status || '');
    return trainRedirect(event, 'error', category);
  }
};
