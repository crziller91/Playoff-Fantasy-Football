import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiAuth";
import prisma from "@/lib/prisma";
import { checkScoreInput, MAX_BULK_SCORES } from "@/lib/scoreValidation";

// POST handler: Bulk update multiple player scores
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const denied = await requirePermission("editScores");
    if (denied) return denied;

    const data = await request.json();
    const { playerScores } = data;

    if (!playerScores || !Array.isArray(playerScores) || playerScores.length === 0) {
      return NextResponse.json(
        { error: "Invalid input: playerScores array is required" },
        { status: 400 }
      );
    }
    if (playerScores.length > MAX_BULK_SCORES) {
      return NextResponse.json(
        { error: `At most ${MAX_BULK_SCORES} scores can be saved at once` },
        { status: 400 }
      );
    }
    for (const [index, item] of playerScores.entries()) {
      const invalid = checkScoreInput(item);
      if (invalid) {
        return NextResponse.json({ error: `Score ${index + 1}: ${invalid}` }, { status: 400 });
      }
    }

    // Create an array of database operations
    const operations = playerScores.map((scoreData) => {
      const { playerId, round, isDisabled, statusReason, score, scoreData: playerScoreData, backupPlayerId, backupPlayerName, manualOverride } = scoreData;
      // Only change the live-update lock when the caller says so
      const overrideField = typeof manualOverride === "boolean" ? { manualOverride } : {};

      // Format score data for storage
      const formattedScoreData = playerScoreData ? JSON.stringify(playerScoreData) : null;

      return prisma.playerScore.upsert({
        where: {
          playerId_round: {
            playerId,
            round,
          },
        },
        update: {
          isDisabled,
          statusReason,
          score,
          scoreData: formattedScoreData,
          backupPlayerId: backupPlayerId || null,
          backupPlayerName: backupPlayerName || null,
          ...overrideField,
        },
        create: {
          playerId,
          round,
          isDisabled,
          statusReason,
          score,
          scoreData: formattedScoreData,
          backupPlayerId: backupPlayerId || null,
          backupPlayerName: backupPlayerName || null,
          ...overrideField,
        },
      });
    });

    // Execute all operations in a transaction
    const results = await prisma.$transaction(operations);

    return NextResponse.json({ 
      message: `Successfully updated ${results.length} player scores`,
      count: results.length 
    }, { status: 200 });
  } catch (error) {
    console.error("API POST /player-scores/bulk: Error bulk updating player scores:", error);
    return NextResponse.json(
      { error: "Failed to bulk update player scores" },
      { status: 500 }
    );
  }
}