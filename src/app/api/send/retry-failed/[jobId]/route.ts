import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function POST(request: Request, props: { params: Promise<{ jobId: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { jobId } = await props.params;
    const job = await rtdbRequest<Record<string, any>>(admin, `sendJobs/${admin.uid}/${jobId}`, "GET");
    if (!job) return NextResponse.json({ message: "Job not found" }, { status: 404 });
    const records = await rtdbRequest<Record<string, any>>(admin, `sendRecords/${admin.uid}/${jobId}`, "GET");
    const failed = Object.values(records || {}).filter((record: any) => record.status === "failed") as any[];
    if (!failed.length) return NextResponse.json({ message: "No failed records to retry" }, { status: 400 });
    await Promise.all(failed.map(record => rtdbRequest(admin, `sendRecords/${admin.uid}/${jobId}/${record.id}`, "PATCH", { status: "pending", errorMessage: null, updatedAt: nowIso() })));
    await rtdbRequest(admin, `sendJobs/${admin.uid}/${jobId}`, "PATCH", { status: "queued", failedSends: 0, completedAt: null, updatedAt: nowIso() });
    const { env } = await getCloudflareContext({ async: true });
    const queue = (env as Record<string, any>).SEND_QUEUE;
    if (!queue) return NextResponse.json({ message: "Cloudflare Queue binding SEND_QUEUE is not configured" }, { status: 503 });
    await queue.send({ uid: admin.uid, jobId, version: 1 });
    return NextResponse.json({ message: "Retrying failed records" }, { status: 202 });
  } catch {
    return NextResponse.json({ message: "Error retrying failed records" }, { status: 500 });
  }
}
