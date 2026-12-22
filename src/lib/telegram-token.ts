import { getCloudflareContext } from "@opennextjs/cloudflare";

type EncryptedTelegramToken = {
  botTokenCiphertext: string;
  botTokenIv: string;
};

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

async function getEncryptionKey(usage: KeyUsage[]): Promise<CryptoKey> {
  const { env } = await getCloudflareContext({ async: true });
  const encoded = (env as Record<string, unknown>).TELEGRAM_TOKEN_ENCRYPTION_KEY;
  if (typeof encoded !== "string" || !encoded) {
    throw new Error("TELEGRAM_TOKEN_ENCRYPTION_KEY is not configured");
  }
  const raw = fromBase64(encoded);
  if (raw.length !== 32) throw new Error("Telegram encryption key must contain 32 bytes");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, usage);
}

export async function encryptTelegramToken(token: string): Promise<EncryptedTelegramToken> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getEncryptionKey(["encrypt"]);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(token));
  return { botTokenCiphertext: toBase64(new Uint8Array(encrypted)), botTokenIv: toBase64(iv) };
}

export async function decryptTelegramToken(settings: Record<string, unknown> | null | undefined): Promise<string | null> {
  if (!settings?.botTokenCiphertext || !settings?.botTokenIv) return null;
  const key = await getEncryptionKey(["decrypt"]);
  const iv = fromBase64(String(settings.botTokenIv));
  const ciphertext = fromBase64(String(settings.botTokenCiphertext));
  if (iv.length !== 12) throw new Error("Stored Telegram token IV is invalid");
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(clear);
}
