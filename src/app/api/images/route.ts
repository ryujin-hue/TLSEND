import { NextResponse } from "next/server";
import { createMediaUrl } from "@/lib/cloudflare-media";
import { listRecords, requireAdmin } from "@/lib/firebase-rtdb";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").toLowerCase();
    const status = searchParams.get("status") || "all";
    const sort = searchParams.get("sort") || "newest";
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
    const take = Math.min(100, Math.max(1, Number.parseInt(searchParams.get("take") || "20", 10) || 20));
    let images = await listRecords<Record<string, any>>(admin, `images/${admin.uid}`);
    images = images.filter(image => (!search || String(image.fileName || "").toLowerCase().includes(search)) && (status === "all" || image.status === status));
    images.sort((a, b) => {
      if (sort === "oldest") return String(a.createdAt).localeCompare(String(b.createdAt));
      if (sort === "largest") return Number(b.fileSize || 0) - Number(a.fileSize || 0);
      if (sort === "name") return String(a.fileName).localeCompare(String(b.fileName));
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
    const total = images.length;
    const pageItems = await Promise.all(images.slice((page - 1) * take, page * take).map(async image => ({
      ...image,
      filePath: image.objectKey ? await createMediaUrl(image.objectKey) : null,
      thumbnailPath: image.thumbnailObjectKey ? await createMediaUrl(image.thumbnailObjectKey) : image.objectKey ? await createMediaUrl(image.objectKey) : null,
    })));
    return NextResponse.json({ images: pageItems, total, page, take });
  } catch {
    return NextResponse.json({ message: "Error fetching images" }, { status: 500 });
  }
}
