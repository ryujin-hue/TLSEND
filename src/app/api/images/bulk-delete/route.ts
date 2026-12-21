import { NextResponse } from "next/server";
import { getMediaBucket } from "@/lib/cloudflare-media";
import { requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    if (!Array.isArray(body.ids) || body.ids.length > 100) return NextResponse.json({ message: "Invalid IDs" }, { status: 400 });
    const bucket = await getMediaBucket();
    for (const rawId of body.ids) {
      const id = String(rawId);
      const image = await rtdbRequest<Record<string, any>>(admin, `images/${admin.uid}/${id}`, "GET");
      if (!image) continue;
      if (image.objectKey) await bucket.delete(image.objectKey);
      if (image.thumbnailObjectKey) await bucket.delete(image.thumbnailObjectKey);
      await rtdbRequest(admin, `images/${admin.uid}/${id}`, "DELETE");
    }
    return NextResponse.json({ message: "Images deleted" });
  } catch {
    return NextResponse.json({ message: "Error deleting images" }, { status: 500 });
  }
}
