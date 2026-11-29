import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import prisma from "../../../lib/prisma";
import { MIN_PLAYER_SEARCH_LENGTH, Player, PlayerPosition, PLAYER_POSITIONS } from "../../types";

export const dynamic = "force-dynamic";

const SEARCH_LIMIT = 25;
const MAX_TOP_LIMIT = 100;

const playerSelect = {
  id: true,
  name: true,
  position: true,
  teamName: true,
  team: true,
  injuryStatus: true,
} satisfies Prisma.PlayerSelect;

type PlayerRow = Prisma.PlayerGetPayload<{ select: typeof playerSelect }>;

const formatPlayer = (player: PlayerRow): Player => ({
  id: player.id,
  name: player.name,
  position: player.position as PlayerPosition,
  teamName: player.teamName || undefined,
  team: player.team || undefined,
  injuryStatus: player.injuryStatus || undefined,
});

// GET /api/players
//
// Never returns the whole table. Supported modes:
//   ?q=<text>[&position=QB][&available=1]
//       Search active players by name (and team name / abbreviation for DEF).
//       Returns [] until q is at least 3 characters; at most 25 results.
//   ?teamName=<full team name>&position=<pos>
//       Active players at one position on one NFL team (QB backup picker).
//   ?top=<n>[&position=QB][&available=1]
//       The n most relevant active players by Sleeper search rank (max 100).
// `available=1` leaves out players already picked in the current draft.
// When an admin has picked playoff teams (PlayoffTeam rows), the `q` and
// `top` modes only return players on those teams; with none picked, all
// active players are returned.
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    const positionParam = (searchParams.get("position") || "").toUpperCase();
    const teamName = (searchParams.get("teamName") || "").trim();
    const top = parseInt(searchParams.get("top") || "", 10);
    const availableOnly = searchParams.get("available") === "1";

    if (positionParam && !(PLAYER_POSITIONS as readonly string[]).includes(positionParam)) {
      return NextResponse.json({ error: `Unknown position: ${positionParam}` }, { status: 400 });
    }

    const where: Prisma.PlayerWhereInput = { isActive: true };
    if (positionParam) where.position = positionParam;
    if (availableOnly) where.draftPicks = { none: {} };

    // Playoff-team filter for the draftable-player modes (q / top).
    const restrictToPlayoffTeams = async () => {
      const playoffTeams = await prisma.playoffTeam.findMany({ select: { abbreviation: true } });
      if (playoffTeams.length > 0) where.team = { in: playoffTeams.map((t) => t.abbreviation) };
    };

    let take: number;
    if (q) {
      if (q.length < MIN_PLAYER_SEARCH_LENGTH) return NextResponse.json([], { status: 200 });
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { position: "DEF", teamName: { contains: q, mode: "insensitive" } },
        { position: "DEF", team: { equals: q, mode: "insensitive" } },
      ];
      take = SEARCH_LIMIT;
      await restrictToPlayoffTeams();
    } else if (teamName && positionParam) {
      where.teamName = teamName;
      take = SEARCH_LIMIT;
    } else if (Number.isFinite(top) && top > 0) {
      take = Math.min(top, MAX_TOP_LIMIT);
      await restrictToPlayoffTeams();
    } else {
      return NextResponse.json([], { status: 200 });
    }

    const players = await prisma.player.findMany({
      where,
      select: playerSelect,
      orderBy: [{ searchRank: { sort: "asc", nulls: "last" } }, { name: "asc" }],
      take,
    });

    return NextResponse.json(players.map(formatPlayer), { status: 200 });
  } catch (error) {
    console.error("API GET /players: Error fetching players:", error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to fetch players", details }, { status: 500 });
  }
}
