type TelegramEnvelope<T> = {
  ok: boolean;
  result?: T;
  description?: string;
  parameters?: { retry_after?: number };
};

export async function telegramApi<T = unknown>(
  token: string,
  method: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    throw new Error("Telegram bot token is not configured correctly");
  }
  if (!/^[A-Za-z][A-Za-z0-9]{1,63}$/.test(method)) {
    throw new Error("Invalid Telegram API method");
  }

  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    body.set(key, typeof value === "string" ? value : typeof value === "object" ? JSON.stringify(value) : String(value));
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body,
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json() as TelegramEnvelope<T>;
  if (!response.ok || !payload.ok || payload.result === undefined) {
    const error = new Error(payload.description || `Telegram API request failed (${response.status})`) as Error & { retryAfter?: number };
    error.retryAfter = payload.parameters?.retry_after;
    throw error;
  }
  return payload.result;
}
