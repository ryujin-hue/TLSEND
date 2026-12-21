import { NextResponse } from "next/server";
import { nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function POST(request: Request, props: { params: Promise<{ jobId: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { jobId } = await props.params;
    const job = await rtdbRequest<Record<string, any>>(admin, `sendJobs/${admin.uid}/${jobId}`, "GET");
    if (!job) return NextResponse.json({ message: "Job not found" }, { status: 404 });
    if (["completed", "failed", "partial", "cancelled"].includes(job.status)) return NextResponse.json({ message: "Job already finished" }, { status: 400 });
    await rtdbRequest(admin, `sendJobs/${admin.uid}/${jobId}`, "PATCH", { status: "cancelled", cancelRequestedAt: nowIso(), updatedAt: nowIso() });
    return NextResponse.json({ message: "Job cancellation requested" });
  } catch {
    return NextResponse.json({ message: "Error cancelling job" }, { status: 500 });
  }
}
