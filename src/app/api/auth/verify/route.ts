import { NextResponse } from "next/server";
import { getBearerToken, verifyFirebaseAdminToken } from "@/lib/firebase-auth";

export const runtime = "edge";

export async function GET(request: Request) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ ok: false, error: "Authentication required" }, { status: 401 });
  }

  const admin = await verifyFirebaseAdminToken(token);
  if (!admin) {
    return NextResponse.json({ ok: false, error: "Administrator access denied" }, { status: 403 });
  }

  return NextResponse.json({ ok: true, admin });
}
