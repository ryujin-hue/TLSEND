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
    if (!files.length) return NextResponse.json({ message: "No files uploaded" }, { status: 400 });
    if (files.length > 30) return NextResponse.json({ message: "Maximum 30 files per upload" }, { status: 400 });
    const invalid = files.find(file => !ALLOWED_TYPES.includes(file.type) || file.size <= 0 || file.size > MAX_FILE_SIZE);
    if (invalid) {
      const message = !ALLOWED_TYPES.includes(invalid.type)
        ? `Unsupported image type: ${invalid.type || "unknown"}`
        : `${invalid.name} exceeds the 10 MB file limit`;
      return NextResponse.json({ message }, { status: !ALLOWED_TYPES.includes(invalid.type) ? 415 : 413 });
    }

    const bucket = await getMediaBucket();
    const results = [];
    for (const file of files) {
      const id = newRecordId();
      const objectKey = `${admin.uid}/images/${id}/original`;
      try {
        await bucket.put(objectKey, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
        const now = nowIso();
        const image = {
          id, objectKey, fileName: file.name, fileSize: file.size, mimeType: file.type,
          thumbnailPath: null, width: null, height: null, status: "ready", caption: null,
          createdAt: now, updatedAt: now,
        };
        await rtdbRequest(admin, `images/${admin.uid}/${id}`, "PUT", image);
        results.push({ ...image, filePath: await createMediaUrl(objectKey) });
      } catch (error) {
        await bucket.delete(objectKey).catch(() => {});
        throw error;
      }
    }
    return NextResponse.json(results, { status: 201 });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Upload failed" }, { status: 500 });
  }
}
