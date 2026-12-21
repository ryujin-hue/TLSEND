import { NextResponse } from "next/server";
import { getAdminSettings } from "@/lib/admin-settings";
import { requireAdmin } from "@/lib/firebase-rtdb";
import { telegramApi } from "@/lib/telegram-api";
import { decryptTelegramToken } from "@/lib/telegram-token";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const settings = await getAdminSettings(admin);
    const token = await decryptTelegramToken(settings);
    if (!token) return NextResponse.json({ connected: false });
    const me = await telegramApi<{ username?: string; first_name?: string }>(token, "getMe");
    return NextResponse.json({ connected: true, username: me.username, firstName: me.first_name });
  } catch {
    return NextResponse.json({ connected: false, error: "Unable to verify bot token" });
  }
}
