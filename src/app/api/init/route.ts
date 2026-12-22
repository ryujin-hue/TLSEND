import { NextResponse } from "next/server";

// The former endpoint silently created a placeholder Prisma administrator.
// It is intentionally disabled while the Firebase/RTDB migration is in progress.
export async function GET() {
  return NextResponse.json(
    { ok: false, error: "Legacy initialization is disabled. Use Firebase authentication." },
    { status: 410 },
  );
}

export async function POST() {
  return NextResponse.json(
    { ok: false, error: "Admin bootstrap is not enabled until RTDB rules and backend writes are deployed." },
    { status: 503 },
  );
}
