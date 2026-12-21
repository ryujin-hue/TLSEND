# TLSEND Admin Bootstrap

**Status:** Bootstrap endpoint implemented in the migration branch; not yet executed against production Firebase.
**Firebase project:** `tlsend`
**Realtime Database:** `https://tlsend-default-rtdb.asia-southeast1.firebasedatabase.app`

## Existing administrator identity

Use the existing Firebase Authentication account. Do not create another account.

- Firebase UID: `hcPVVvCySXT71PlBHbXoLAJBJvz2`
- Email allowlist: `muhammadrish94@gmail.com`
- Enabled sign-in providers reported by the owner: Google and Email/Password.

The UID is an identifier, not a password or credential. Never put passwords, ID tokens, refresh tokens, Telegram bot tokens, service-account keys, or Cloudflare secrets in this file or in source control.

## Target RTDB record

The backend may provision this record only after it verifies a Firebase ID token and confirms all of the following:

- JWT signature is valid against Google's Secure Token public keys.
- `iss` is `https://securetoken.google.com/tlsend`.
- `aud` is `tlsend`.
- Token is not expired and has a valid issue time.
- Token `sub` exactly matches the configured administrator UID.
- Token email exactly matches the allowlisted email.
- `email_verified` is `true`.

Target path:

```text
/admins/hcPVVvCySXT71PlBHbXoLAJBJvz2
```

Target record (server-generated timestamps):

```json
{
  "email": "muhammadrish94@gmail.com",
  "emailVerified": true,
  "createdAt": 0,
  "updatedAt": 0
}
```

The zero timestamps above are placeholders only. The implementation must set real server-side millisecond timestamps and must preserve the original `createdAt` on subsequent logins.

## Required behavior

1. Authenticate with the existing Firebase account using Google or Email/Password.
2. Send the resulting Firebase ID token to a protected backend bootstrap endpoint.
3. Verify the token cryptographically; never decode-only or trust a client-supplied UID/email.
4. Require both the exact UID and exact verified email above.
5. Create the RTDB record if absent; if present, update only `email`, `emailVerified`, and `updatedAt`, preserving `createdAt`.
6. Return only a minimal success response. Never return tokens or secrets.
7. Apply deny-by-default RTDB rules and ensure all other TLSEND data paths are scoped to the verified UID.
8. Make the operation idempotent and log only a non-sensitive result.

## Production safety

- Do not use Firebase Authentication "Add user"; the existing account is the one to retain.
- Do not manually create an admin record based only on a UID pasted by a browser.
- Do not deploy permissive RTDB rules.
- Do not use a service-account JSON file in the repository.
- Do not write to the production database until the backend verification and RTDB access model have been implemented and tested against a staging project.

## Current limitation

The `/api/auth/verify` endpoint now verifies the existing Firebase ID token and then creates or updates the admin RTDB record while preserving `createdAt`. It will only succeed after the reviewed RTDB rules are applied. This code has not yet been executed against the live database; it does not change Firebase rules, configure Cloudflare resources, set secrets, or deploy either Worker.
