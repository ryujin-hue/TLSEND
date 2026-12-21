import { NextResponse } from "next/server";
import { requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const [jobs, groups, images] = await Promise.all([
      rtdbRequest<Record<string, any>>(admin, `sendJobs/${admin.uid}`, "GET"),
      rtdbRequest<Record<string, any>>(admin, `groups/${admin.uid}`, "GET"),
      rtdbRequest<Record<string, any>>(admin, `images/${admin.uid}`, "GET"),
    ]);
    const rows = await Promise.all(Object.entries(jobs || {}).map(async ([jobId]) => {
      const records = await rtdbRequest<Record<string, any>>(admin, `sendRecords/${admin.uid}/${jobId}`, "GET");
      return Object.values(records || {}).map((record: any) => ({ ...record, jobId, group: groups?.[record.groupId] || null, image: images?.[record.imageId] || null }));
    }));
    return NextResponse.json(rows.flat().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 10));
  } catch {
    return NextResponse.json({ message: "Error fetching recent activity" }, { status: 500 });
  }
}
