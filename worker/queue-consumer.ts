interface Env {
  FIREBASE_SERVICE_ACCOUNT_JSON: string;
  FIREBASE_DATABASE_URL: string;
  TELEGRAM_TOKEN_ENCRYPTION_KEY: string;
  MEDIA_BUCKET: R2Bucket;
}

type SendRecord = Record<string, any>;
let cachedAccessToken = "";
let accessTokenExpiresAt = 0;

const encoder = new TextEncoder();
const b64url = (bytes: Uint8Array) => {
  let binary = "";
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};

function pemBytes(pem: string) {
  const base64 = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}

async function firebaseAccessToken(env: Env): Promise<string> {
  if (cachedAccessToken && Date.now() < accessTokenExpiresAt - 60_000) return cachedAccessToken;
  const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(encoder.encode(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.database",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })));
  const unsigned = `${header}.${claims}`;
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(account.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(unsigned));
  const assertion = `${unsigned}.${b64url(new Uint8Array(signature))}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error("Firebase service authentication failed");
  const token = await response.json() as { access_token: string; expires_in: number };
  cachedAccessToken = token.access_token;
  accessTokenExpiresAt = Date.now() + token.expires_in * 1000;
  return cachedAccessToken;
}

async function db(env: Env, token: string, path: string, method = "GET", body?: unknown, headers?: HeadersInit) {
  const url = new URL(`${path.split("/").map(encodeURIComponent).join("/")}.json`, env.FIREBASE_DATABASE_URL.endsWith("/") ? env.FIREBASE_DATABASE_URL : env.FIREBASE_DATABASE_URL + "/");
  url.searchParams.set("access_token", token);
  const response = await fetch(url, {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`RTDB request failed: ${response.status}`);
  const value = await response.text();
  return { value: value ? JSON.parse(value) : null, etag: response.headers.get("etag"), status: response.status };
}

async function decryptBotToken(env: Env, settings: any): Promise<string> {
  if (!settings?.botTokenCiphertext || !settings?.botTokenIv) throw new Error("Telegram bot token is not configured");
  const raw = Uint8Array.from(atob(env.TELEGRAM_TOKEN_ENCRYPTION_KEY), c => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error("Telegram token encryption key is invalid");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const iv = Uint8Array.from(atob(settings.botTokenIv), c => c.charCodeAt(0));
  const cipher = Uint8Array.from(atob(settings.botTokenCiphertext), c => c.charCodeAt(0));
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return new TextDecoder().decode(clear);
}

async function telegram(token: string, method: string, form: FormData) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", body: form });
  const result = await response.json() as any;
  if (!response.ok || !result.ok) {
    const error = new Error(result.description || `Telegram API error ${response.status}`) as Error & { retryAfter?: number };
    error.retryAfter = result.parameters?.retry_after;
    throw error;
  }
  return result.result;
}

async function sendPhoto(env: Env, token: string, chatId: string, objectKey: string, filename: string, caption?: string) {
  const object = await env.MEDIA_BUCKET.get(objectKey);
  if (!object) throw new Error("Image object is missing from R2");
  const form = new FormData();
  form.set("chat_id", chatId);
  form.set("photo", new Blob([await object.arrayBuffer()], { type: object.httpMetadata?.contentType || "image/jpeg" }), filename);
  if (caption) { form.set("caption", caption); form.set("parse_mode", "HTML"); }
  return telegram(token, "sendPhoto", form);
}

async function sendAlbum(env: Env, token: string, chatId: string, items: Array<{ record: SendRecord; image: any }>, caption?: string) {
  if (items.length === 1) {
    const item = items[0];
    return [await sendPhoto(env, token, chatId, item.image.objectKey, item.image.fileName, caption || item.image.caption || undefined)];
  }
  const form = new FormData();
  form.set("chat_id", chatId);
  const media: any[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const object = await env.MEDIA_BUCKET.get(item.image.objectKey);
    if (!object) throw new Error(`Image ${item.image.fileName} is missing from R2`);
    const attachName = `file${index}`;
    form.set(attachName, new Blob([await object.arrayBuffer()], { type: object.httpMetadata?.contentType || "image/jpeg" }), item.image.fileName);
    const entry: any = { type: "photo", media: `attach://${attachName}` };
    const finalCaption = index === 0 ? caption || item.image.caption : undefined;
    if (finalCaption) { entry.caption = finalCaption; entry.parse_mode = "HTML"; }
    media.push(entry);
  }
  form.set("media", JSON.stringify(media));
  return telegram(token, "sendMediaGroup", form);
}

async function claimRecord(env: Env, token: string, path: string) {
  const current = await db(env, token, path, "GET", undefined, { "X-Firebase-ETag": "true" });
  if (!current.value) return null;
  const record = current.value as SendRecord;
  const now = Date.now();
  if (record.status !== "pending" && !(record.status === "processing" && now - Number(record.claimedAt || 0) > 600_000)) return null;
  const next = { ...record, status: "processing", claimedAt: now, updatedAt: new Date(now).toISOString() };
  const result = await db(env, token, path, "PUT", next, { "if-match": current.etag || "null" }).catch(() => null);
  return result ? next : null;
}

async function updateRecord(env: Env, token: string, path: string, patch: Record<string, unknown>) {
  await db(env, token, path, "PATCH", { ...patch, updatedAt: new Date().toISOString() });
}

async function releaseClaims(env: Env, token: string, uid: string, jobId: string) {
  const path = `sendRecords/${uid}/${jobId}`;
  const records = await db(env, token, path).catch(() => ({ value: null, etag: null, status: 0 }));
  for (const record of Object.values(records.value || {}) as SendRecord[]) {
    if (record.status === "processing") {
      await updateRecord(env, token, `${path}/${record.id}`, {
        status: "pending",
        claimedAt: null,
        errorMessage: "Worker interrupted; queued for retry",
      }).catch(() => {});
    }
  }
}

async function processJob(env: Env, token: string, uid: string, jobId: string) {
  if (uid !== "hcPVVvCySXT71PlBHbXoLAJBJvz2") throw new Error("Queue message rejected: unknown administrator");
  const base = `${uid}`;
  const jobPath = `sendJobs/${base}/${jobId}`;
  const jobResult = await db(env, token, jobPath);
  const job = jobResult.value;
  if (!job || job.status === "cancelled" || job.status === "completed") return;
  const [settingsResult, recordsResult] = await Promise.all([
    db(env, token, `settings/${base}`),
    db(env, token, `sendRecords/${base}/${jobId}`),
  ]);
  const botToken = await decryptBotToken(env, settingsResult.value);
  const rawRecords = Object.values(recordsResult.value || {}) as SendRecord[];
  const groupsResult = await db(env, token, `groups/${base}`);
  const imagesResult = await db(env, token, `images/${base}`);
  const groups = groupsResult.value || {};
  const images = imagesResult.value || {};
  await db(env, token, jobPath, "PATCH", { status: "processing", startedAt: job.startedAt || new Date().toISOString(), updatedAt: new Date().toISOString() });

  const grouped = new Map<string, SendRecord[]>();
  for (const record of rawRecords) {
    const key = String(record.groupId);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(record);
  }

  const groupedEntries = Array.from(grouped.entries());
  for (const [groupIndex, [groupId, records]] of groupedEntries.entries()) {
    const group = groups[groupId];
    if (!group) {
      for (const record of records) await updateRecord(env, token, `sendRecords/${base}/${jobId}/${record.id}`, { status: "failed", errorMessage: "Target group no longer exists" });
      if (Number(job.delayMs) > 0 && groupIndex < groupedEntries.length - 1) await new Promise(resolve => setTimeout(resolve, Math.min(60_000, Number(job.delayMs))));
      continue;
    }
    const batchSize = job.sendAsAlbum ? Math.min(10, Math.max(2, Number(job.albumSize) || 10)) : 1;
    for (let offset = 0; offset < records.length; offset += batchSize) {
      const latestJob = (await db(env, token, jobPath)).value;
      if (latestJob?.status === "cancelled") break;
      const batch = records.slice(offset, offset + batchSize);
      const claimed: Array<{ record: SendRecord; image: any; path: string }> = [];
      for (const record of batch) {
        const path = `sendRecords/${base}/${jobId}/${record.id}`;
        const claimedRecord = await claimRecord(env, token, path);
        const image = images[String(record.imageId)];
        if (claimedRecord && image?.objectKey) claimed.push({ record: claimedRecord, image, path });
        else if (claimedRecord) await updateRecord(env, token, path, { status: "failed", errorMessage: "Image object metadata is missing" });
      }
      if (claimed.length) {
        let sent: any[] = [];
        let failure = "";
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            if (job.sendAsAlbum) {
              sent = await sendAlbum(env, botToken, group.chatId, claimed, job.caption || undefined);
            } else {
              const item = claimed[0];
              sent = [await sendPhoto(env, botToken, group.chatId, item.image.objectKey, item.image.fileName, job.caption || item.image.caption || undefined)];
            }
            failure = "";
            break;
          } catch (error) {
            const err = error as Error & { retryAfter?: number };
            failure = err.message;
            if (attempt < 2) await new Promise(resolve => setTimeout(resolve, Math.min(300, Math.max(1, err.retryAfter || (attempt + 1) * 2)) * 1000));
          }
        }
        for (let index = 0; index < claimed.length; index++) {
          const item = claimed[index];
          const message = sent[index];
          await updateRecord(env, token, item.path, failure
            ? { status: "failed", errorMessage: failure, retryCount: Number(item.record.retryCount || 0) + 1 }
            : { status: "sent", telegramMsgId: message?.message_id ? String(message.message_id) : null, sentAt: new Date().toISOString(), errorMessage: null });
        }
      }
      if (Number(job.delayMs) > 0 && offset + batchSize < records.length) await new Promise(resolve => setTimeout(resolve, Math.min(60_000, Number(job.delayMs))));
    }
    if (Number(job.delayMs) > 0 && groupIndex < groupedEntries.length - 1) await new Promise(resolve => setTimeout(resolve, Math.min(60_000, Number(job.delayMs))));
  }

  const [finalJob, finalRecords] = await Promise.all([db(env, token, jobPath), db(env, token, `sendRecords/${base}/${jobId}`)]);
  if (finalJob.value?.status === "cancelled") return;
  const values = Object.values(finalRecords.value || {}) as SendRecord[];
  const completed = values.filter(record => record.status === "sent").length;
  const failed = values.filter(record => record.status === "failed").length;
  const pending = values.filter(record => record.status === "pending" || record.status === "processing").length;
  const status = pending ? "processing" : completed === 0 && failed > 0 ? "failed" : failed > 0 ? "partial" : "completed";
  await db(env, token, jobPath, "PATCH", { completedSends: completed, failedSends: failed, status, completedAt: pending ? null : new Date().toISOString(), updatedAt: new Date().toISOString() });
}

export default {
  async queue(batch: MessageBatch<any>, env: Env) {
    for (const message of batch.messages) {
      const body = message.body as { uid?: string; jobId?: string; version?: number };
      let token: string | null = null;
      try {
        token = await firebaseAccessToken(env);
        if (body.version !== 1 || !body.uid || !body.jobId) throw new Error("Invalid queue message");
        await processJob(env, token, body.uid, body.jobId);
        message.ack();
      } catch (error) {
        console.error("TLSEND queue job failed:", error instanceof Error ? error.message : "unknown error");
        if (token && body.uid && body.jobId) await releaseClaims(env, token, body.uid, body.jobId);
        message.retry({ delaySeconds: 30 });
      }
    }
  },
};
