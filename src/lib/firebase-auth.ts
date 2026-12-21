const PROJECT_ID = "tlsend";
const ADMIN_UID = "hcPVVvCySXT71PlBHbXoLAJBJvz2";
const ADMIN_EMAIL = "muhammadrish94@gmail.com";
const GOOGLE_KEYS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

type JwkSet = { keys: JsonWebKey[] };
type FirebaseClaims = {
  iss?: string;
  aud?: string;
  exp?: number;
  iat?: number;
  sub?: string;
  email?: string;
  email_verified?: boolean;
};

let cachedKeys: JsonWebKey[] | null = null;
let keysExpireAt = 0;

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJsonPart<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T;
}

async function getGoogleKeys(forceRefresh = false): Promise<JsonWebKey[]> {
  if (!forceRefresh && cachedKeys && Date.now() < keysExpireAt) return cachedKeys;

  const response = await fetch(GOOGLE_KEYS_URL, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Unable to retrieve Firebase signing keys");

  const data = (await response.json()) as JwkSet;
  if (!Array.isArray(data.keys) || data.keys.length === 0) {
    throw new Error("Firebase signing key set is empty");
  }

  const cacheControl = response.headers.get("cache-control") ?? "";
  const maxAge = Number(cacheControl.match(/max-age=(\\d+)/)?.[1] ?? 300);
  cachedKeys = data.keys;
  keysExpireAt = Date.now() + Math.max(60, Math.min(maxAge, 3600)) * 1000;
  return cachedKeys;
}

export type VerifiedFirebaseAdmin = {
  uid: string;
  email: string;
  emailVerified: true;
};

export async function verifyFirebaseAdminToken(
  token: string,
): Promise<VerifiedFirebaseAdmin | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const header = decodeJsonPart<{ alg?: string; kid?: string }>(parts[0]);
    if (header.alg !== "RS256" || !header.kid) return null;

    let keys = await getGoogleKeys();
    let jwk = keys.find((key) => key.kid === header.kid);
    if (!jwk) {
      keys = await getGoogleKeys(true);
      jwk = keys.find((key) => key.kid === header.kid);
    }
    if (!jwk) return null;

    const publicKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const validSignature = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      decodeBase64Url(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!validSignature) return null;

    const claims = decodeJsonPart<FirebaseClaims>(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    if (
      claims.iss !== `https://securetoken.google.com/${PROJECT_ID}` ||
      claims.aud !== PROJECT_ID ||
      typeof claims.exp !== "number" ||
      claims.exp <= now ||
      typeof claims.iat !== "number" ||
      claims.iat > now + 60 ||
      now - claims.iat > 3600 ||
      claims.sub !== ADMIN_UID ||
      claims.email !== ADMIN_EMAIL ||
      claims.email_verified !== true
    ) {
      return null;
    }

    return { uid: ADMIN_UID, email: ADMIN_EMAIL, emailVerified: true };
  } catch {
    return null;
  }
}

export function getBearerToken(request: Request): string | null {
  const value = request.headers.get("authorization");
  if (!value) return null;
  const match = value.match(/^Bearer\\s+([^\\s]+)$/i);
  return match?.[1] ?? null;
}
