import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiAuth";
import prisma from "@/lib/prisma";
import { checkScoreKey } from "@/lib/scoreValidation";

// POST handler: Deletes a player score entry
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const denied = await requirePermission("editScores");
    if (denied) return denied;

    const data = await request.json();
    const { playerId, round } = data;

    const invalid = checkScoreKey({ playerId, round });
    if (invalid) {
      return NextResponse.json({ error: invalid }, { status: 400 });
    }

    // Delete the player score entry
    const result = await prisma.playerScore.delete({
      where: {
        playerId_round: {
          playerId,
          round,
        },
      },
    });

    return NextResponse.json({ 
      message: "Player score deleted successfully",
      id: result.id
    }, { status: 200 });
  } catch (error: unknown) {
    // Properly type the error and handle Prisma's "record not found" error
    if (error instanceof Error && 'code' in error && error.code === 'P2025') {
      return NextResponse.json({ 
        message: "Record not found, no deletion needed" 
      }, { status: 200 });
    }

    console.error("API POST /player-scores/delete: Error deleting player score:", error);
    return NextResponse.json(
      { error: "Failed to delete player score" },
      { status: 500 }
    );
  }
}