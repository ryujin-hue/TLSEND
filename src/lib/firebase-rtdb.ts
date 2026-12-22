import { getBearerToken, verifyFirebaseAdminToken } from "@/lib/firebase-auth";

const DATABASE_URL =
  process.env.FIREBASE_DATABASE_URL ??
  "https://tlsend-default-rtdb.asia-southeast1.firebasedatabase.app";

export type AdminContext = {
  uid: string;
  email: string;
  emailVerified: true;
  idToken: string;
};

export async function requireAdmin(request: Request): Promise<AdminContext | null> {
  const idToken = getBearerToken(request);
  if (!idToken) return null;
  const admin = await verifyFirebaseAdminToken(idToken);
  return admin ? { ...admin, idToken } : null;
}

function databaseUrl(path: string, idToken: string) {
  const safePath = path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  const url = new URL(`/${safePath}.json`, DATABASE_URL);
  url.searchParams.set("auth", idToken);
  return url.toString();
}

export async function rtdbRequest<T>(
  context: AdminContext,
  path: string,
  method: "GET" | "PUT" | "PATCH" | "POST" | "DELETE",
  body?: unknown,
): Promise<T | null> {
  const response = await fetch(databaseUrl(path, context.idToken), {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Firebase RTDB request failed (${response.status}): ${detail.slice(0, 240)}`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? (JSON.parse(text) as T) : null;
}

export async function listRecords<T extends { id?: string }>(
  context: AdminContext,
  path: string,
): Promise<T[]> {
  const data = await rtdbRequest<Record<string, T>>(context, path, "GET");
  if (!data || typeof data !== "object") return [];
  return Object.entries(data).map(([id, value]) => ({ ...value, id }));
}

export function newRecordId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
