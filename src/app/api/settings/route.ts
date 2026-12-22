import { NextResponse } from "next/server";
import { updateAdminSettings } from "@/lib/admin-settings";
import { requireAdmin } from "@/lib/firebase-rtdb";
import { encryptTelegramToken } from "@/lib/telegram-token";

export async function PUT(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const patch: Record<string, unknown> = {};
    if (typeof body.name === "string") patch.name = body.name.slice(0, 100);
    if (typeof body.telegramId === "string") patch.telegramId = body.telegramId.trim();
    if (typeof body.botToken === "string" && body.botToken.trim()) Object.assign(patch, await encryptTelegramToken(body.botToken.trim()));
    await updateAdminSettings(admin, patch);
    return NextResponse.json({ user: { name: patch.name ?? "Admin", email: admin.email } });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Internal error" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { type } = await request.json();
    if (type === "history") {
      await Promise.all([
        import("@/lib/firebase-rtdb").then(({ rtdbRequest }) => rtdbRequest(admin, `sendJobs/${admin.uid}`, "DELETE")),
        import("@/lib/firebase-rtdb").then(({ rtdbRequest }) => rtdbRequest(admin, `sendRecords/${admin.uid}`, "DELETE")),
        import("@/lib/firebase-rtdb").then(({ rtdbRequest }) => rtdbRequest(admin, `history/${admin.uid}`, "DELETE")),
      ]);
      return NextResponse.json({ message: "History cleared" });
    }
    if (type === "images") {
      const { listRecords, rtdbRequest } = await import("@/lib/firebase-rtdb");
      const { getMediaBucket } = await import("@/lib/cloudflare-media");
      const images = await listRecords<Record<string, any>>(admin, `images/${admin.uid}`);
      const bucket = await getMediaBucket();
      await Promise.all(images.filter(image => image.objectKey).map(image => bucket.delete(image.objectKey)));
      await rtdbRequest(admin, `images/${admin.uid}`, "DELETE");
      return NextResponse.json({ message: "Images cleared" });
    }
    return NextResponse.json({ message: "Invalid type" }, { status: 400 });
  } catch {
    return NextResponse.json({ message: "Internal error" }, { status: 500 });
  }
}
