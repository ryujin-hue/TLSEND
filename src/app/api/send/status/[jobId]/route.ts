import { NextResponse } from "next/server";
import { createMediaUrl } from "@/lib/cloudflare-media";
import { requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function GET(request: Request, props: { params: Promise<{ jobId: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { jobId } = await props.params;
    const [job, records, groups, images] = await Promise.all([
      rtdbRequest<Record<string, any>>(admin, `sendJobs/${admin.uid}/${jobId}`, "GET"),
      rtdbRequest<Record<string, any>>(admin, `sendRecords/${admin.uid}/${jobId}`, "GET"),
      rtdbRequest<Record<string, any>>(admin, `groups/${admin.uid}`, "GET"),
      rtdbRequest<Record<string, any>>(admin, `images/${admin.uid}`, "GET"),
    ]);
    if (!job) return NextResponse.json({ message: "Job not found" }, { status: 404 });
    const hydrated = await Promise.all(Object.values(records || {}).map(async (record: any) => {
      const image = images?.[record.imageId] || null;
      return {
        ...record,
        group: groups?.[record.groupId] || null,
        image: image ? { ...image, filePath: image.objectKey ? await createMediaUrl(image.objectKey) : null, thumbnailPath: image.objectKey ? await createMediaUrl(image.objectKey) : null } : null,
      };
    }));
    return NextResponse.json({ ...job, records: hydrated });
  } catch {
    return NextResponse.json({ message: "Error fetching job status" }, { status: 500 });
  }
}
