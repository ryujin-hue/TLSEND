import { NextResponse } from "next/server";
import { getMediaBucket } from "@/lib/cloudflare-media";
import { nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function DELETE(request: Request, props: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await props.params;
    const image = await rtdbRequest<Record<string, any>>(admin, `images/${admin.uid}/${id}`, "GET");
    if (!image) return NextResponse.json({ message: "Image not found" }, { status: 404 });
    const bucket = await getMediaBucket();
    if (image.objectKey) await bucket.delete(image.objectKey);
    if (image.thumbnailObjectKey) await bucket.delete(image.thumbnailObjectKey);
    await rtdbRequest(admin, `images/${admin.uid}/${id}`, "DELETE");
    return NextResponse.json({ message: "Image deleted" });
  } catch {
    return NextResponse.json({ message: "Error deleting image" }, { status: 500 });
  }
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await props.params;
    const image = await rtdbRequest<Record<string, any>>(admin, `images/${admin.uid}/${id}`, "GET");
    if (!image) return NextResponse.json({ message: "Image not found" }, { status: 404 });
    const body = await request.json();
    const updated = { ...image, caption: typeof body.caption === "string" ? body.caption.slice(0, 1024) : null, updatedAt: nowIso() };
    await rtdbRequest(admin, `images/${admin.uid}/${id}`, "PUT", updated);
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ message: "Error updating caption" }, { status: 500 });
  }
}
