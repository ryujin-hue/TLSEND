import { NextResponse } from "next/server";
import { getAdminSettings, updateAdminSettings } from "@/lib/admin-settings";
import { requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";
import { telegramApi } from "@/lib/telegram-api";
import { decryptTelegramToken } from "@/lib/telegram-token";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await props.params;
    const group = await rtdbRequest<Record<string, any>>(admin, `groups/${admin.uid}/${id}`, "GET");
    if (!group) return NextResponse.json({ message: "Group not found" }, { status: 404 });
    const token = await decryptTelegramToken(await getAdminSettings(admin));
    if (!token) return NextResponse.json({ message: "Bot token not configured" }, { status: 400 });
    try {
      await telegramApi(token, "sendMessage", { chat_id: group.chatId, text: "TLSEND connection test: bot is active." });
      const updated = { ...group, testStatus: "success", testMessage: "Test successful", updatedAt: new Date().toISOString() };
      await rtdbRequest(admin, `groups/${admin.uid}/${id}`, "PUT", updated);
      return NextResponse.json({ success: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Telegram request failed";
      await rtdbRequest(admin, `groups/${admin.uid}/${id}`, "PATCH", { testStatus: "failed", testMessage: message, updatedAt: new Date().toISOString() });
      return NextResponse.json({ success: false, message }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ message: "Error testing connection" }, { status: 500 });
  }
}
