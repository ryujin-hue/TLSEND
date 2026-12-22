import { NextResponse } from "next/server";
import { listRecords, newRecordId, nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export const runtime = "edge";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const groups = await listRecords<Record<string, any>>(admin, `groups/${admin.uid}`);
    groups.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
    return NextResponse.json(groups);
  } catch {
    return NextResponse.json({ message: "Error fetching groups" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const chatId = body.chatId == null ? "" : String(body.chatId).trim();
    if (!title || !chatId) return NextResponse.json({ message: "Title and chat ID are required" }, { status: 400 });
    const id = newRecordId();
    const now = nowIso();
    const group = { id, title, chatId, type: body.type || "group", isActive: true, testStatus: null, testMessage: null, createdAt: now, updatedAt: now };
    await rtdbRequest(admin, `groups/${admin.uid}/${id}`, "PUT", group);
    return NextResponse.json(group, { status: 201 });
  } catch {
    return NextResponse.json({ message: "Error creating group" }, { status: 500 });
  }
}
