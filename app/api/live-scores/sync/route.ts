import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiAuth";
import { hasBearerSecret } from "@/lib/secretAuth";
import { runLiveScoreSync, type LiveSyncOptions } from "@/lib/liveScores";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/live-scores/sync — run one live score update pass (issue #13).
 *
 * Callers:
 * - The WebSocket server's scheduler, with `Authorization: Bearer <LIVE_SCORES_SECRET>`.
 *   Body (all optional): { round, eventIds, includeFinal }
 * - An admin's "Update now" button: processes every in-progress and finished game
 *   in the current round, even when auto-updates are switched off.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let options: LiveSyncOptions;

  if (hasBearerSecret(request, "LIVE_SCORES_SECRET")) {
    const body = await request.json().catch(() => ({}));
    options = {
      round: typeof body.round === "string" ? body.round : undefined,
      eventIds: Array.isArray(body.eventIds) ? body.eventIds.map(String).slice(0, 20) : undefined,
      includeFinal: body.includeFinal === true,
    };
  } else {
    const denied = await requirePermission("admin");
    if (denied) return denied;
    options = { includeFinal: true, ignoreDisabled: true };
  }

  try {
    const result = await runLiveScoreSync(options);
    if (result.updated.length || result.errors.length) {
      console.log(
        `API /live-scores/sync: ${result.round} · ${result.updated.length} updated · ${result.errors.length} errors`
      );
    }
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("API /live-scores/sync: failed", error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Live score sync failed", details }, { status: 502 });
  }
}
