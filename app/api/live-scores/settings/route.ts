import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiAuth";
import prisma from "@/lib/prisma";
import { getLiveScoreSettings } from "@/lib/liveScores";

export const dynamic = "force-dynamic";

function format(settings: Awaited<ReturnType<typeof getLiveScoreSettings>>) {
  return {
    enabled: settings.enabled,
    lastRunAt: settings.lastRunAt,
    lastUpdateAt: settings.lastUpdateAt,
    lastError: settings.lastError,
  };
}

// GET: auto-update status, shown in the Scores tab and the admin dashboard.
export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json(format(await getLiveScoreSettings()));
  } catch (error) {
    console.error("API GET /live-scores/settings:", error);
    return NextResponse.json({ error: "Failed to load live score settings" }, { status: 500 });
  }
}

// PUT { enabled: boolean } — admin on/off switch for automatic updates.
export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await requirePermission("admin");
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  if (typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "enabled must be true or false" }, { status: 400 });
  }

  try {
    await getLiveScoreSettings();
    const settings = await prisma.liveScoreSettings.update({
      where: { id: 1 },
      data: { enabled: body.enabled },
    });
    return NextResponse.json(format(settings));
  } catch (error) {
    console.error("API PUT /live-scores/settings:", error);
    return NextResponse.json({ error: "Failed to save live score settings" }, { status: 500 });
  }
}
