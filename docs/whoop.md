# WHOOP on mitpatel.family

This connects a dashboard user to WHOOP and reads the last 7 days of recovery, sleep, and cycle strain from the server. It is live: a WHOOP summary shows on Home, a fuller one on the Train page, and there's a dedicated WHOOP page with recovery/sleep/strain charts.

## 1. Register the WHOOP app

1. Open the [WHOOP Developer Dashboard](https://developer-dashboard.whoop.com/) and create an app.
2. Copy the client id and client secret into Netlify. Do not put them in the repo.
3. Register this redirect URL exactly:

   `https://mitpatel.family/.netlify/functions/whoop-callback`

4. To try the flow on a deploy preview, also register that preview's callback and set `WHOOP_REDIRECT_URI` for the Deploy Preview context to the same value. It looks like:

   `https://<preview-host>/.netlify/functions/whoop-callback`

   WHOOP rejects the login if the redirect URL does not match character for character.

Scopes requested:

```text
read:recovery read:cycles read:sleep read:workout read:profile offline
```

`offline` is what makes WHOOP return a refresh token. `read:workout` and `read:profile` are requested now so a later step does not have to ask for consent again. This step only fetches recovery, sleep, and cycles.

## 2. Netlify environment variables

Set these in Site configuration → Environment variables. Mark the secret and the service account as secret. `.env.example` lists the names.

| Name | Value |
| --- | --- |
| `WHOOP_CLIENT_ID` | Client id from the WHOOP dashboard |
| `WHOOP_CLIENT_SECRET` | Client secret from the WHOOP dashboard |
| `WHOOP_REDIRECT_URI` | `https://mitpatel.family/.netlify/functions/whoop-callback` |
| `FIREBASE_SERVICE_ACCOUNT` | Service account JSON, one line |
| `FIREBASE_DATABASE_URL` | Optional. Defaults to `https://our-atlas-6f5f7-default-rtdb.firebaseio.com` |

Until the client id and secret are real, the functions respond with `503` and the body `WHOOP not configured`. They do not crash, and the placeholders in the source are not credentials.

## 3. Firebase service account

The browser Firebase config cannot write these tokens. The functions mint a Google access token from a service account and call the Realtime Database REST API. That credential bypasses security rules, which is why the rules below have to deny clients.

1. Open Firebase project `our-atlas-6f5f7`.
2. Project settings → Service accounts.
3. Under Firebase Admin SDK, choose **Generate new private key**.
4. Paste that JSON as the single-line value of `FIREBASE_SERVICE_ACCOUNT` in Netlify.
5. Do not commit the file. Do not put it in `VITE_` variables.

Use the Firebase Admin SDK service account (`firebase-adminsdk-...@our-atlas-6f5f7.iam.gserviceaccount.com`). The token asks for `https://www.googleapis.com/auth/firebase.database` and `https://www.googleapis.com/auth/userinfo.email`.

## 4. Database rules to add (not applied)

Tokens and OAuth states are server-only:

- `whoopTokens/{uid}` — `accessToken`, `refreshToken`, `expiresAt`, `scope`, `updatedAt`, `refreshingUntil`
- `whoopOauthState/{state}` — `uid`, `exp` (10 minutes)

In Realtime Database, a parent `.read` or `.write` grant cannot be revoked by a child. If the root (or any ancestor) already allows signed-in users to read, a nested `.read: false` does **not** hide these paths. The ancestor rule has to stop granting access, and these two paths have to be denied on their own. Clients must not be able to read or write them. The service account still can.

```json
"whoopTokens": {
  ".read": false,
  ".write": false
},
"whoopOauthState": {
  ".read": false,
  ".write": false
}
```

These rules live in the Firebase console, not in this repo, so this doc can't confirm whether they're actually applied. Check them directly in Firebase: Realtime Database → Rules.

## 5. How login works

`POST /.netlify/functions/whoop-login` with `Authorization: Bearer <Firebase ID token>`.

The function reuses the Rose check: `jose` verifies the ID token against Google's securetoken JWKS for `our-atlas-6f5f7`, then the email allowlist. A redirect cannot send that header. Putting the ID token in the query string would leak it to WHOOP and into history, so the function does not redirect. It stores a random 8-character state (WHOOP's OAuth guide requires that length) bound to the Firebase uid and returns `{ "url": "..." }`. `connectWhoop()` in `src/api/whoop.ts` navigates to that URL.

WHOOP sends the browser to `whoop-callback` with `code` and `state`. The callback checks the state, exchanges the code at `https://api.prod.whoop.com/oauth/oauth2/token`, writes the tokens under `whoopTokens/{uid}`, and redirects to `/?whoop=connected#train`. Failures redirect to `/?whoop=error&reason=denied|state|exchange|storage|missing#train`. The tokens are not in the URL or the JSON.

`GET /.netlify/functions/whoop-data` with the same Bearer token loads the row, refreshes it when it is expired or within 60 seconds of expiry, and returns the last 7 days. WHOOP rotates the refresh token on every refresh. The new `refreshToken` is saved every time. A short lock (`refreshingUntil`) stops two requests from spending the same refresh token. If WHOOP returns 401, the function refreshes once and retries. If the refresh token is rejected, the response is `{ "connected": false, "reason": "revoked" }`. No row yet is `{ "connected": false, "reason": "not_linked" }`.

Data calls, checked against the [WHOOP API reference](https://developer.whoop.com/api/) and the base URL in WHOOP's tutorials:

- `GET https://api.prod.whoop.com/developer/v2/recovery`
- `GET https://api.prod.whoop.com/developer/v2/activity/sleep`
- `GET https://api.prod.whoop.com/developer/v2/cycle`
- `GET https://api.prod.whoop.com/developer/v2/activity/workout`
- `GET https://api.prod.whoop.com/developer/v2/user/profile/basic`
- `GET https://api.prod.whoop.com/developer/v2/user/measurement/body` when the token's scopes allow it. The current login does not request `read:body_measurement`, so a 403 there is omitted instead of failing the page.

Each call uses `start`, `end`, and `limit=25`, and follows `next_token` as `nextToken`.

## 6. Where this shows up in the app

`src/api/whoop.ts` is the typed client: `connectWhoop()` and `fetchWhoopSummary()`. `src/components/WhoopSummary.ts` renders the compact summary used on Home and on the Train page's `.whoop-today` widget; `src/pages/WhoopPage.ts` is the full page (`#whoop`) with the recovery/sleep/strain charts. The app's history rewrite drops the `?whoop=` query after sign-in resolves, and the connect/retry UI reads `state.whoopReason` to show a specific message (e.g. access was turned off) rather than the raw reason string.
