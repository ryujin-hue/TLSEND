import { NextResponse } from "next/server";
import { getMediaBucket } from "@/lib/cloudflare-media";
import { listRecords, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function DELETE(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const images = await listRecords<Record<string, any>>(admin, `images/${admin.uid}`);
    const bucket = await getMediaBucket();
    await Promise.all(images.flatMap(image => [image.objectKey, image.thumbnailObjectKey].filter(Boolean).map((key: string) => bucket.delete(key))));
    await rtdbRequest(admin, `images/${admin.uid}`, "DELETE");
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ message: "Error clearing images" }, { status: 500 });
  }
}
