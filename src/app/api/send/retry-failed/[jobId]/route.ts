import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function POST(request: Request, props: { params: Promise<{ jobId: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { env } = await getCloudflareContext({ async: true });
    const queue = (env as Record<string, any>).SEND_QUEUE;
    if (!queue) return NextResponse.json({ message: "Cloudflare Queue binding SEND_QUEUE is not configured" }, { status: 503 });

    const { jobId } = await props.params;
    const job = await rtdbRequest<Record<string, any>>(admin, `sendJobs/${admin.uid}/${jobId}`, "GET");
    if (!job) return NextResponse.json({ message: "Job not found" }, { status: 404 });
    const records = await rtdbRequest<Record<string, any>>(admin, `sendRecords/${admin.uid}/${jobId}`, "GET");
    const retryRecords = Object.values(records || {}).filter((record: any) =>
      record.status === "failed" || (job.status === "queue_failed" && record.status === "pending")
    ) as any[];
    if (!retryRecords.length) return NextResponse.json({ message: "No failed records to retry" }, { status: 400 });

    await Promise.all(retryRecords.map(record => rtdbRequest(admin, `sendRecords/${admin.uid}/${jobId}/${record.id}`, "PATCH", { status: "pending", errorMessage: null, updatedAt: nowIso() })));
    await rtdbRequest(admin, `sendJobs/${admin.uid}/${jobId}`, "PATCH", { status: "queued", failedSends: 0, completedAt: null, updatedAt: nowIso() });
    try {
      await queue.send({ uid: admin.uid, jobId, version: 1 });
    } catch {
      await Promise.all(retryRecords.map(record => rtdbRequest(admin, `sendRecords/${admin.uid}/${jobId}/${record.id}`, "PATCH", { status: "failed", errorMessage: "Queue dispatch failed" })));
      await rtdbRequest(admin, `sendJobs/${admin.uid}/${jobId}`, "PATCH", { status: "queue_failed", updatedAt: nowIso() });
      return NextResponse.json({ message: "Unable to queue retry. No messages were sent." }, { status: 503 });
    }
    return NextResponse.json({ message: "Retrying failed records" }, { status: 202 });
  } catch {
    return NextResponse.json({ message: "Error retrying failed records" }, { status: 500 });
  }
}
