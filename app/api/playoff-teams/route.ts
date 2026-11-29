import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiAuth";
import prisma from "@/lib/prisma";
import { NFL_TEAMS } from "@/app/constants/nflTeams";

export const dynamic = "force-dynamic";

const listSelected = async (): Promise<string[]> =>
  (await prisma.playoffTeam.findMany({ orderBy: { abbreviation: "asc" } })).map(
    (t) => t.abbreviation
  );

// GET /api/playoff-teams -> { teams: ["BUF", ...] }
// Readable by anyone so the draft page can warn when the selection is incomplete.
export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json({ teams: await listSelected() });
  } catch (error) {
    console.error("API GET /playoff-teams:", error);
    return NextResponse.json({ error: "Failed to fetch playoff teams" }, { status: 500 });
  }
}

// PUT /api/playoff-teams  { teams: ["BUF", ...] }  (admin only)
// Replaces the whole selection. An empty list clears it, which turns the
// player filter off.
export async function PUT(request: Request): Promise<NextResponse> {
  const denied = await requirePermission("admin");
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);
    const teams: unknown = body?.teams;
    if (!Array.isArray(teams) || !teams.every((t) => typeof t === "string")) {
      return NextResponse.json({ error: "Body must be { teams: string[] }" }, { status: 400 });
    }

    const abbreviations = Array.from(new Set(teams.map((t) => t.trim().toUpperCase())));
    const unknown = abbreviations.filter((a) => !(a in NFL_TEAMS));
    if (unknown.length > 0) {
      return NextResponse.json(
        { error: `Unknown team abbreviation(s): ${unknown.join(", ")}` },
        { status: 400 }
      );
    }

    await prisma.$transaction([
      prisma.playoffTeam.deleteMany({}),
      prisma.playoffTeam.createMany({
        data: abbreviations.map((abbreviation) => ({ abbreviation })),
      }),
    ]);

    return NextResponse.json({ teams: await listSelected() });
  } catch (error) {
    console.error("API PUT /playoff-teams:", error);
    return NextResponse.json({ error: "Failed to update playoff teams" }, { status: 500 });
  }
}
