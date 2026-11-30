// File: app/api/player-scores/recalculate/route.ts
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/apiAuth";
import { computeScore } from "@/app/utils/scoring";

// POST handler: Recalculate all player scores based on updated scoring rules
export async function POST(request: NextRequest): Promise<NextResponse> {
    try {
        const denied = await requirePermission("editScores");
        if (denied) return denied;

        // Optional: get position parameter to only recalculate for a specific position
        const { searchParams } = new URL(request.url);
        const position = searchParams.get("position");

        console.log(`Recalculating scores for position: ${position || 'all positions'}`);

        // Get all player scores that need recalculation
        // IMPORTANT: We don't filter by isDisabled to force recalculation of all scores
        // This ensures even when values are reverted to original values, scores are still recalculated
        const playerScores = await prisma.playerScore.findMany({
            where: {
                scoreData: { not: null },
                ...(position ? {
                    player: {
                        position: position
                    }
                } : {})
            },
            include: {
                player: true,
            },
        });

        console.log(`Found ${playerScores.length} scores to recalculate`);

        // Fetch all scoring rules from database once (avoid HTTP calls)
        const scoringRules = await prisma.scoringRule.findMany();
        const rulesMap: Record<string, Record<string, number>> = {};

        scoringRules.forEach(rule => {
            if (!rulesMap[rule.position]) {
                rulesMap[rule.position] = {};
            }
            rulesMap[rule.position][rule.category] = rule.value;
        });

        // Helper to get scoring rule from our local map
        const getRule = (position: string, category: string): number => {
            return rulesMap[position]?.[category] ?? 0;
        };

        // Calculate all new scores first (fast, no external calls)
        const scoreUpdates = playerScores.map((score) => {
            try {
                // Parse the score data
                const scoreData = score.scoreData ? JSON.parse(score.scoreData) : {};
                const calculatedScore = computeScore(score.player.position, scoreData, getRule);

                return {
                    id: score.id,
                    newScore: calculatedScore,
                    success: true
                };
            } catch (error) {
                console.error(`Error calculating score ID ${score.id}:`, error);
                return {
                    id: score.id,
                    newScore: 0,
                    success: false
                };
            }
        });

        // Batch update all scores in transactions (chunk to avoid transaction limits)
        const successfulUpdates = scoreUpdates.filter(u => u.success);
        const chunkSize = 50; // Update 50 at a time to stay within transaction limits

        for (let i = 0; i < successfulUpdates.length; i += chunkSize) {
            const chunk = successfulUpdates.slice(i, i + chunkSize);
            await prisma.$transaction(
                chunk.map(update =>
                    prisma.playerScore.update({
                        where: { id: update.id },
                        data: {
                            score: update.newScore,
                            updatedAt: new Date(),
                        },
                    })
                )
            );
        }

        return NextResponse.json({
            message: `Successfully recalculated and updated ${successfulUpdates.length} player scores`,
            totalProcessed: playerScores.length,
            updated: successfulUpdates.length,
        });
    } catch (error) {
        console.error("API POST /player-scores/recalculate: Error recalculating scores:", error);
        return NextResponse.json(
            { error: "Failed to recalculate player scores" },
            { status: 500 }
        );
    }
}