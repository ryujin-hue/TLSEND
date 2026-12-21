import { NextResponse } from "next/server";
import { requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const [allJobs, allGroups, allImages] = await Promise.all([
      rtdbRequest<Record<string, any>>(admin, `sendJobs/${admin.uid}`, "GET"),
      rtdbRequest<Record<string, any>>(admin, `groups/${admin.uid}`, "GET"),
      rtdbRequest<Record<string, any>>(admin, `images/${admin.uid}`, "GET"),
    ]);
    const recordsByJob = await Promise.all(Object.keys(allJobs || {}).map(async jobId => {
      const records = await rtdbRequest<Record<string, any>>(admin, `sendRecords/${admin.uid}/${jobId}`, "GET");
      return Object.values(records || {});
    }));
    const records = recordsByJob.flat() as any[];
    records.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const headers = ["Date", "Image", "Group", "Type", "Status", "TelegramMsgId", "Error"];
    const rows = records.map(record => [
      record.createdAt || "", allImages?.[record.imageId]?.fileName || "",
      allGroups?.[record.groupId]?.title || "", allGroups?.[record.groupId]?.type || "",
      record.status || "", record.telegramMsgId || "", record.errorMessage || "",
    ]);
    const csvContent = [headers.join(","), ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","))].join("\n");
    return new NextResponse(csvContent, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=history.csv" } });
  } catch {
    return NextResponse.json({ message: "Error exporting history" }, { status: 500 });
  }
}
