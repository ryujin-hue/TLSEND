import { NextResponse } from "next/server";
import { updateAdminSettings } from "@/lib/admin-settings";
import { requireAdmin } from "@/lib/firebase-rtdb";
import { encryptTelegramToken } from "@/lib/telegram-token";

export async function PUT(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const botToken = typeof body.botToken === "string" ? body.botToken.trim() : "";
    if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(botToken)) return NextResponse.json({ message: "Invalid Telegram bot token format" }, { status: 400 });
    const encrypted = await encryptTelegramToken(botToken);
    await updateAdminSettings(admin, encrypted);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Error saving bot token" }, { status: 500 });
  }
}
