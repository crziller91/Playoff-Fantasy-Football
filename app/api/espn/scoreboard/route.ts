import { NextRequest, NextResponse } from "next/server";
import { rejectCrossSite } from "@/lib/espnProxy";

/**
 * API proxy for ESPN's NFL scoreboard endpoint.
 * Query params (all numeric): seasontype, week, dates (season year).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const forbidden = rejectCrossSite(request);
  if (forbidden) return forbidden;

  try {
    const { searchParams } = new URL(request.url);
    const params = new URLSearchParams();

    for (const key of ["seasontype", "week", "dates"]) {
      const value = searchParams.get(key);
      if (value === null) continue;
      if (!/^\d{1,4}$/.test(value)) {
        return NextResponse.json({ error: `Invalid ${key}` }, { status: 400 });
      }
      params.set(key, value);
    }

    const espnUrl = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?${params.toString()}`;
    const response = await fetch(espnUrl, { headers: { Accept: "application/json" } });

    if (!response.ok) {
      console.error(`ESPN API returned status ${response.status} for ${espnUrl}`);
      return NextResponse.json(
        { error: `ESPN API returned status ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    console.error("Error proxying ESPN scoreboard request:", error);
    return NextResponse.json({ error: "Failed to fetch scoreboard from ESPN" }, { status: 500 });
  }
}
