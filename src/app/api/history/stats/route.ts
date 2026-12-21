import { NextResponse } from "next/server";
import { requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const jobs = await rtdbRequest<Record<string, any>>(admin, `sendJobs/${admin.uid}`, "GET");
    const jobIds = Object.keys(jobs || {});
    const recordGroups = await Promise.all(jobIds.map(id => rtdbRequest<Record<string, any>>(admin, `sendRecords/${admin.uid}/${id}`, "GET")));
    const records = recordGroups.flatMap(group => Object.values(group || {}) as any[]);
    const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
    const totalSent = records.filter(record => record.status === "sent").length;
    const sentToday = records.filter(record => record.status === "sent" && new Date(record.sentAt || 0) >= startOfDay).length;
    const successRate = records.length ? totalSent / records.length * 100 : 100;
    return NextResponse.json({ totalSent, sentToday, successRate: Math.round(successRate) });
  } catch {
    return NextResponse.json({ message: "Error fetching history stats" }, { status: 500 });
  }
}
