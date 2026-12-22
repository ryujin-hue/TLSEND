import { NextResponse } from "next/server";
import { listRecords, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const [images, groups, jobs] = await Promise.all([
      listRecords<Record<string, any>>(admin, `images/${admin.uid}`),
      listRecords<Record<string, any>>(admin, `groups/${admin.uid}`),
      listRecords<Record<string, any>>(admin, `sendJobs/${admin.uid}`),
    ]);
    const recordGroups = await Promise.all(jobs.map(job => rtdbRequest<Record<string, any>>(admin, `sendRecords/${admin.uid}/${job.id}`, "GET")));
    const records = recordGroups.flatMap(group => Object.values(group || {}) as any[]);
    const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
    const sent = records.filter(record => record.status === "sent");
    const failed = records.filter(record => record.status === "failed");
    const attempts = sent.length + failed.length;
    return NextResponse.json({
      totalImages: images.length,
      totalGroups: groups.filter(group => group.isActive).length,
      sentToday: sent.filter(record => new Date(record.sentAt || 0) >= startOfDay).length,
      successRate: attempts ? Math.round(sent.length / attempts * 100) : 100,
    });
  } catch {
    return NextResponse.json({ message: "Error fetching stats" }, { status: 500 });
  }
}
