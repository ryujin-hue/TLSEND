import { NextResponse } from "next/server";
import { updateAdminSettings } from "@/lib/admin-settings";
import { requireAdmin } from "@/lib/firebase-rtdb";

export async function PUT(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { telegramId } = await request.json();
    await updateAdminSettings(admin, { telegramId: telegramId == null ? "" : String(telegramId).trim() });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ message: "Error saving Telegram ID" }, { status: 500 });
  }
}
