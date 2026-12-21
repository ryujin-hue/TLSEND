import { NextResponse } from "next/server";
import { getMediaBucket, verifyMediaUrl } from "@/lib/cloudflare-media";

export async function GET(request: Request, props: { params: Promise<{ key: string[] }> }) {
  try {
    const { key: parts } = await props.params;
    const key = parts.join("/");
    if (!key || key.includes("..")) return new NextResponse("Not found", { status: 404 });
    const url = new URL(request.url);
    if (!(await verifyMediaUrl(key, url.searchParams.get("expires"), url.searchParams.get("sig")))) return new NextResponse("Forbidden", { status: 403 });
    const object = await (await getMediaBucket()).get(key);
    if (!object) return new NextResponse("Not found", { status: 404 });
    return new Response(object.body, { headers: { "Content-Type": object.httpMetadata?.contentType || "application/octet-stream", "Cache-Control": "private, max-age=120", "ETag": object.httpEtag, "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new NextResponse("Media unavailable", { status: 500 });
  }
}
