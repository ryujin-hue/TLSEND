import { NextResponse } from "next/server";
import { getAdminSettings } from "@/lib/admin-settings";
import { requireAdmin } from "@/lib/firebase-rtdb";
import { telegramApi } from "@/lib/telegram-api";
import { decryptTelegramToken } from "@/lib/telegram-token";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const token = await decryptTelegramToken(await getAdminSettings(admin));
    if (!token) return NextResponse.json({ message: "Bot token not configured" }, { status: 400 });
    const updates = await telegramApi<any[]>(token, "getUpdates", { limit: 100, timeout: 0, allowed_updates: ["message", "channel_post"] });
    const chats = new Map<string, any>();
    for (const update of updates || []) {
      const message = update.message || update.channel_post;
      if (message?.chat) chats.set(String(message.chat.id), { chatId: String(message.chat.id), name: message.chat.title || message.chat.username || "Unknown", type: message.chat.type });
    }
    return NextResponse.json({ chats: Array.from(chats.values()) });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Unable to fetch recent chats" }, { status: 500 });
  }
}
