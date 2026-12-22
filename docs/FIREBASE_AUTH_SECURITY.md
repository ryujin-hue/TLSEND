# TLSEND Firebase Authentication and Authorization Design

**Status:** Implemented in the migration branch; Firebase project settings and RTDB rules have not been changed by the code commits.
**Firebase project:** `tlsend`
**Authorized administrator email configured for this project:** `muhammadrish94@gmail.com`

## Security objective

TLSEND is a single-administrator application. Email/Password and Google Sign-In may be enabled as identity providers, but provider availability must not imply that every authenticated account is authorized to use TLSEND.

The backend is the authorization boundary. Hiding dashboard pages in the browser is only a user-experience measure and is never sufficient security.

## Sign-in flow

1. The browser signs in with Firebase Authentication using an enabled provider.
2. The browser obtains a Firebase ID token.
3. The browser sends the token as `Authorization: Bearer <ID_TOKEN>` to protected API routes.
4. The Cloudflare Worker verifies the token signature using Google's published Secure Token signing keys and Web Crypto.
5. The Worker validates:
   - JWT algorithm and key ID against the published key set.
   - `iss` equals `https://securetoken.google.com/tlsend`.
   - `aud` equals `tlsend`.
   - `exp` is in the future and `iat` is valid.
   - `sub` is present and non-empty.
   - `email` exactly equals the configured administrator email.
   - `email_verified` is true.
6. Only after all checks pass does the Worker create an authenticated request context containing the verified UID and email.
7. Every RTDB path is constructed using the verified UID from that context, never a UID supplied by the request body or query string.

Use the Google Secure Token public JWK endpoint and cache keys according to its HTTP cache headers. Handle key rotation and unknown `kid` by refreshing keys once. Never accept an unverified JWT payload or trust client-supplied email/UID.

## Authorization requirements

- Enforce the administrator allowlist on every protected API route, including upload, image deletion, group test, settings, history export, send, retry and cancel.
- Protect initialization endpoints; remove the existing auto-create placeholder administrator behavior.
- Return 401 for missing/invalid tokens and 403 for authenticated but unauthorized identities.
- Do not expose bot tokens, ciphertext, encryption keys or internal credentials in API responses.
- Apply CSRF/origin protections to cookie-authenticated mutations if cookies are introduced. Bearer-token APIs must still validate origin policy as appropriate.
- Rate-limit sign-in-sensitive and expensive operations.
- Record security-relevant audit events without logging bearer tokens or secrets.

## Firebase Realtime Database rules proposal

The final rules should be deny-by-default and permit only the verified administrator identity. For this single-admin project, a root-level authorization predicate can require:
- `auth != null`
- `auth.token.email == "muhammadrish94@gmail.com"`
- `auth.token.email_verified == true`

However, do not deploy a root-level allow rule until the exact client/server access model is settled. A root-level grant allows that administrator to read and write every descendant path, so it is appropriate only if all data is intentionally admin-only and all privileged state transitions are validated by trusted server code. Prefer more granular path rules and validation where browser clients write directly.

Cloudflare Workers using a privileged server credential may bypass RTDB Security Rules. In that case, the Worker must perform authorization and validation on every request itself; RTDB rules remain an additional boundary for browser SDK access, not a substitute for backend authorization.

Do not use open rules such as `".read": true` or `".write": true`. Do not treat an email address supplied by the client as proof of identity.

## Email/Password and Google provider configuration

- Keep only the providers the owner intends to use enabled.
- Disable public account creation where the Firebase product configuration permits it; still enforce the backend allowlist because provider-level settings alone are not an authorization policy.
- Ensure the authorized account has a verified email.
- Verify the exact Firebase UID of the authorized account from the Authentication Users page; do not infer it from the email.
- Do not delete or recreate the existing admin account during setup.

## Worker configuration (names only; values supplied through Cloudflare secrets/vars)

Non-secret variables:
- `FIREBASE_PROJECT_ID=tlsend`
- `FIREBASE_DATABASE_URL=https://tlsend-default-rtdb.asia-southeast1.firebasedatabase.app`
- `ADMIN_EMAIL=muhammadrish94@gmail.com`

Secrets:
- A dedicated AES-GCM encryption key for Telegram bot-token encryption.
- Any privileged Firebase credential only if the selected RTDB REST access model requires it; prefer short-lived credentials and never commit service-account JSON.
- Cloudflare R2/other credentials only when required by the chosen binding/API.

Never place secrets in `.env.example` except clearly named empty placeholders, GitHub workflow files, client-side `NEXT_PUBLIC_*` variables, or logs.

## Required security tests

- No token -> 401.
- Malformed token -> 401.
- Expired token -> 401.
- Wrong issuer/audience -> 401.
- Invalid signature/unknown key -> 401.
- Unverified email -> 403.
- Different Google account -> 403.
- Different Email/Password account -> 403.
- Authorized verified administrator -> allowed.
- Request attempts to substitute another UID -> rejected/ignored.
- Every API route rejects unauthorized access, not only dashboard navigation.

## Open decisions before implementation

1. Confirm whether browser Firebase SDK will read/write RTDB directly or all data access will go through Worker APIs. Preferred initial approach: all application data access through Worker APIs to centralize validation and preserve existing API contracts.
2. Confirm the exact admin Firebase UID from the console.
3. Decide whether Telegram token encryption will use AES-GCM with a Cloudflare secret and RTDB ciphertext storage, or a dedicated secret-management workflow.
4. Create a separate staging Firebase project for tests before any production data migration.

## Explicit non-actions

This document does not change sign-in providers, create/delete users, deploy RTDB Security Rules, create Cloudflare secrets, or access production records.
