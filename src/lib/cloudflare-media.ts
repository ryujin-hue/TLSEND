import { getCloudflareContext } from "@opennextjs/cloudflare";

async function getBindings() {
  const context = await getCloudflareContext({ async: true });
  return context.env as Record<string, any>;
}

export async function getMediaBucket(): Promise<any> {
  const bucket = (await getBindings()).MEDIA_BUCKET;
  if (!bucket) throw new Error("Cloudflare R2 binding MEDIA_BUCKET is not configured");
  return bucket;
}

async function sign(key: string, expires: number): Promise<string> {
  const secret = (await getBindings()).MEDIA_URL_SIGNING_KEY;
  if (!secret || typeof secret !== "string") throw new Error("MEDIA_URL_SIGNING_KEY secret is not configured");
  const cryptoKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(`${key}:${expires}`));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function createMediaUrl(key: string, ttlSeconds = 300): Promise<string> {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const signature = await sign(key, expires);
  return `/api/media/${key.split("/").map(encodeURIComponent).join("/")}?expires=${expires}&sig=${signature}`;
}

export async function verifyMediaUrl(key: string, expiresValue: string | null, signature: string | null): Promise<boolean> {
  if (!expiresValue || !signature || !/^\d+$/.test(expiresValue)) return false;
  const expires = Number(expiresValue);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expires) || expires < now || expires > now + 600) return false;
  const expected = await sign(key, expires);
  if (expected.length !== signature.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return mismatch === 0;
}
