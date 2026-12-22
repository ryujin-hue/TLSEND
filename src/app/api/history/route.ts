import { NextResponse } from "next/server";
import { listRecords, requireAdmin } from "@/lib/firebase-rtdb";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const take = Math.min(100, Math.max(1, Number.parseInt(searchParams.get("take") || "10", 10) || 10));
    const jobs = await listRecords<Record<string, any>>(admin, `sendJobs/${admin.uid}`);
    jobs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return NextResponse.json({ jobs: jobs.slice((page - 1) * take, page * take), total: jobs.length, page, take });
  } catch {
    return NextResponse.json({ message: "Error fetching history" }, { status: 500 });
  }
}
