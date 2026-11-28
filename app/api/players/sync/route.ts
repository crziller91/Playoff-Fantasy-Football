import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { syncPlayers } from "@/lib/playerSync";

export const dynamic = "force-dynamic";
// The Sleeper download is ~15 MB and the first sync inserts ~900 rows.
export const maxDuration = 60;

// Callers authenticate with `Authorization: Bearer <CRON_SECRET>`. Vercel Cron
// sends this header automatically when the CRON_SECRET env var is set.
function hasValidSecret(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function isAdminSession(): Promise<boolean> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return false;
  const permission = await prisma.permission.findUnique({ where: { userId: session.user.id } });
  return !!permission?.isAdmin;
}

async function runSync(source: string): Promise<NextResponse> {
  try {
    console.log(`API /players/sync: starting sync (${source})`);
    const result = await syncPlayers();
    console.log("API /players/sync: done", JSON.stringify({ ...result, unmatchedExisting: result.unmatchedExisting.length }));
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("API /players/sync: sync failed", error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Player sync failed", details }, { status: 500 });
  }
}

// GET: used by the daily Vercel Cron job (crons always send GET).
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!hasValidSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return runSync("cron");
}

// POST: manual sync, either with the secret header or from a signed-in admin
// (the "Sync players now" button on the admin dashboard).
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (hasValidSecret(request)) return runSync("secret");
  if (await isAdminSession()) return runSync("admin");
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
