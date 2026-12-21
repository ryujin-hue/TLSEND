import { NextResponse } from "next/server";
import { requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function DELETE(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    await Promise.all([
      rtdbRequest(admin, `sendJobs/${admin.uid}`, "DELETE"),
      rtdbRequest(admin, `sendRecords/${admin.uid}`, "DELETE"),
      rtdbRequest(admin, `history/${admin.uid}`, "DELETE"),
    ]);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ message: "Error clearing history" }, { status: 500 });
  }
}
