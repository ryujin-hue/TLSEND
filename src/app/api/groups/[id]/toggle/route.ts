import { NextResponse } from "next/server";
import { nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export const runtime = "edge";

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await props.params;
    const group = await rtdbRequest<Record<string, any>>(admin, `groups/${admin.uid}/${id}`, "GET");
    if (!group) return NextResponse.json({ message: "Group not found" }, { status: 404 });
    const updated = { ...group, isActive: !group.isActive, updatedAt: nowIso() };
    await rtdbRequest(admin, `groups/${admin.uid}/${id}`, "PUT", updated);
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ message: "Error toggling group" }, { status: 500 });
  }
}
