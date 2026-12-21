import { NextResponse } from "next/server";
import { getBearerToken, verifyFirebaseAdminToken } from "@/lib/firebase-auth";
import { rtdbRequest, type AdminContext } from "@/lib/firebase-rtdb";

export const runtime = "edge";

export async function GET(request: Request) {
  const token = getBearerToken(request);
  if (!token) return NextResponse.json({ ok: false, error: "Authentication required" }, { status: 401 });
  const admin = await verifyFirebaseAdminToken(token);
  if (!admin) return NextResponse.json({ ok: false, error: "Administrator access denied" }, { status: 403 });

  try {
    const context: AdminContext = { ...admin, idToken: token };
    const path = `admins/${admin.uid}`;
    const existing = await rtdbRequest<Record<string, any>>(context, path, "GET");
    const now = Date.now();
    await rtdbRequest(context, path, "PUT", {
      email: admin.email,
      emailVerified: true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    return NextResponse.json({ ok: true, admin });
  } catch {
    return NextResponse.json({ ok: false, error: "Firebase Realtime Database access is not configured. Apply the reviewed database rules first." }, { status: 503 });
  }
}
