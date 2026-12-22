import { NextResponse } from "next/server";
import { nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export const runtime = "edge";

export async function PUT(request: Request, props: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await props.params;
    const current = await rtdbRequest<Record<string, any>>(admin, `groups/${admin.uid}/${id}`, "GET");
    if (!current) return NextResponse.json({ message: "Group not found" }, { status: 404 });
    const body = await request.json();
    const updated = { ...current, title: typeof body.title === "string" ? body.title.trim() : current.title, chatId: body.chatId == null ? current.chatId : String(body.chatId), type: body.type || current.type, updatedAt: nowIso() };
    await rtdbRequest(admin, `groups/${admin.uid}/${id}`, "PUT", updated);
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ message: "Error updating group" }, { status: 500 });
  }
}

export async function DELETE(request: Request, props: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await props.params;
    const current = await rtdbRequest(admin, `groups/${admin.uid}/${id}`, "GET");
    if (!current) return NextResponse.json({ message: "Group not found" }, { status: 404 });
    await rtdbRequest(admin, `groups/${admin.uid}/${id}`, "DELETE");
    return NextResponse.json({ message: "Group deleted" });
  } catch {
    return NextResponse.json({ message: "Error deleting group" }, { status: 500 });
  }
}
