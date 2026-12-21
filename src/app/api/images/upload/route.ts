import { NextResponse } from "next/server";
import { getMediaBucket, createMediaUrl } from "@/lib/cloudflare-media";
import { ALLOWED_TYPES, MAX_FILE_SIZE } from "@/lib/config";
import { newRecordId, nowIso, requireAdmin, rtdbRequest } from "@/lib/firebase-rtdb";

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const formData = await request.formData();
    const files = formData.getAll("files").filter((value): value is File => value instanceof File);
    const thumbnails = formData.getAll("thumbnails").filter((value): value is File => value instanceof File);
    if (!files.length) return NextResponse.json({ message: "No files uploaded" }, { status: 400 });
    if (files.length > 50) return NextResponse.json({ message: "Maximum 50 files per upload" }, { status: 400 });
    if (thumbnails.length !== files.length) return NextResponse.json({ message: "Thumbnail metadata is incomplete" }, { status: 400 });
    const invalid = files.find(file => !ALLOWED_TYPES.includes(file.type as any) || file.size <= 0 || file.size > MAX_FILE_SIZE);
    if (invalid) {
      const unsupported = !ALLOWED_TYPES.includes(invalid.type as any);
      const message = unsupported ? `Unsupported image type: ${invalid.type || "unknown"}` : `${invalid.name} exceeds the 10 MB file limit`;
      return NextResponse.json({ message }, { status: unsupported ? 415 : 413 });
    }
    const dimensionsValue = formData.get("dimensions");
    let dimensions: Array<{ width: number | null; height: number | null }> = [];
    try { dimensions = JSON.parse(String(dimensionsValue || "[]")); } catch {}
    if (!Array.isArray(dimensions) || dimensions.length !== files.length) dimensions = files.map(() => ({ width: null, height: null }));

    const bucket = await getMediaBucket();
    const results = [];
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const thumbnail = thumbnails[index];
      if (thumbnail.size <= 0 || thumbnail.size > MAX_FILE_SIZE || !ALLOWED_TYPES.includes(thumbnail.type as any)) {
        return NextResponse.json({ message: `Invalid thumbnail for ${file.name}` }, { status: 400 });
      }
      const id = newRecordId();
      const objectKey = `${admin.uid}/images/${id}/original`;
      const thumbnailObjectKey = `${admin.uid}/images/${id}/thumbnail`;
      try {
        await bucket.put(objectKey, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
        await bucket.put(thumbnailObjectKey, await thumbnail.arrayBuffer(), { httpMetadata: { contentType: thumbnail.type } });
        const now = nowIso();
        const image = {
          id, objectKey, thumbnailObjectKey, fileName: file.name, fileSize: file.size, mimeType: file.type,
          thumbnailPath: null, width: Number.isFinite(dimensions[index]?.width) ? dimensions[index].width : null,
          height: Number.isFinite(dimensions[index]?.height) ? dimensions[index].height : null,
          status: "ready", caption: null, createdAt: now, updatedAt: now,
        };
        await rtdbRequest(admin, `images/${admin.uid}/${id}`, "PUT", image);
        results.push({
          ...image,
          filePath: await createMediaUrl(objectKey),
          thumbnailPath: await createMediaUrl(thumbnailObjectKey),
        });
      } catch (error) {
        await Promise.all([bucket.delete(objectKey).catch(() => {}), bucket.delete(thumbnailObjectKey).catch(() => {})]);
        throw error;
      }
    }
    return NextResponse.json(results, { status: 201 });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Upload failed" }, { status: 500 });
  }
}
