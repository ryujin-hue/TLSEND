import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { listRecords, newRecordId, nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const imageIds = Array.isArray(body.imageIds) ? [...new Set(body.imageIds.map(String))] : [];
    const groupIds = Array.isArray(body.groupIds) ? [...new Set(body.groupIds.map(String))] : [];
    if (!imageIds.length || !groupIds.length) return NextResponse.json({ message: "Images and Groups are required" }, { status: 400 });
    if (imageIds.length * groupIds.length > 500) return NextResponse.json({ message: "A campaign may contain at most 500 image/group sends" }, { status: 400 });

    const [allImages, allGroups] = await Promise.all([
      listRecords<Record<string, any>>(admin, `images/${admin.uid}`),
      listRecords<Record<string, any>>(admin, `groups/${admin.uid}`),
    ]);
    const images = new Map(allImages.filter(item => imageIds.includes(String(item.id)) && item.status === "ready").map(item => [String(item.id), item]));
    const groups = new Map(allGroups.filter(item => groupIds.includes(String(item.id)) && item.isActive).map(item => [String(item.id), item]));
    if (images.size !== imageIds.length || groups.size !== groupIds.length) return NextResponse.json({ message: "One or more selected images or active groups could not be found" }, { status: 400 });

    const jobId = newRecordId();
    const now = nowIso();
    const records: Record<string, any> = {};
    for (const imageId of imageIds) {
      for (const groupId of groupIds) {
        const id = newRecordId();
        records[id] = { id, jobId, imageId, groupId, status: "pending", telegramMsgId: null, errorMessage: null, retryCount: 0, createdAt: now, updatedAt: now };
      }
    }
    const job = {
      id: jobId, status: "queued", totalSends: Object.keys(records).length,
      completedSends: 0, failedSends: 0,
      delayMs: Math.max(1000, Math.min(60000, Number(body.delayMs) || 1000)),
      sendAsAlbum: body.sendAsAlbum === true,
      albumSize: Math.max(2, Math.min(10, Number(body.albumSize) || 10)),
      caption: typeof body.caption === "string" ? body.caption.slice(0, 1024) : null,
      createdAt: now, startedAt: null, completedAt: null, updatedAt: now,
    };
    await rtdbRequest(admin, `sendJobs/${admin.uid}/${jobId}`, "PUT", job);
    await rtdbRequest(admin, `sendRecords/${admin.uid}/${jobId}`, "PUT", records);

    try {
      const { env } = await getCloudflareContext({ async: true });
      const queue = (env as Record<string, any>).SEND_QUEUE;
      if (!queue) throw new Error("Cloudflare Queue binding SEND_QUEUE is not configured");
      await queue.send({ uid: admin.uid, jobId, version: 1 });
    } catch (error) {
      await rtdbRequest(admin, `sendJobs/${admin.uid}/${jobId}`, "PATCH", { status: "queue_failed", updatedAt: nowIso() });
      return NextResponse.json({ message: error instanceof Error ? error.message : "Unable to queue send job", jobId }, { status: 503 });
    }
    return NextResponse.json(job, { status: 202 });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Error starting send job" }, { status: 500 });
  }
}
