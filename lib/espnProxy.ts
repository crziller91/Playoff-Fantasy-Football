import { NextResponse } from "next/server";

// Server-only helpers for the /api/espn/* pass-through routes.

/**
 * Only this app's own pages may use the ESPN pass-through routes, so other
 * websites can't use the app as a free ESPN proxy.
 *
 * Browsers send `Sec-Fetch-Site: same-origin` on requests from our own pages.
 * Requests without that header (older browsers) must at least carry a Referer
 * from this site. A determined script can fake these headers, so this stops
 * other websites and casual reuse, not every possible caller.
 */
export function rejectCrossSite(request: Request): NextResponse | null {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "same-origin") return null;

  if (!fetchSite) {
    const referer = request.headers.get("referer");
    const host = request.headers.get("host");
    try {
      if (referer && host && new URL(referer).host === host) return null;
    } catch {
      // Invalid Referer: fall through to the rejection
    }
  }

  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

/** ESPN ids (athletes, games) are plain numbers. */
export const isEspnId = (value: string | null | undefined): value is string =>
  !!value && /^\d{1,12}$/.test(value);

/** Headers ESPN's search and athlete endpoints expect. */
export const ESPN_HEADERS = {
  Accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Referer: "https://www.espn.com/",
  Origin: "https://www.espn.com",
};

export const MAX_SEARCH_LENGTH = 100;

/** Searches ESPN for NFL players or teams. Throws an Error carrying `status` when ESPN fails. */
export async function searchEspn(query: string, type: "player" | "team" = "player"): Promise<any> {
  const params = new URLSearchParams({
    query,
    limit: "10",
    lang: "en",
    region: "us",
    type,
    sport: "football",
    league: "nfl",
  });
  const response = await fetch(`https://site.api.espn.com/apis/search/v2?${params.toString()}`, {
    headers: ESPN_HEADERS,
  });
  if (!response.ok) {
    throw Object.assign(new Error(`ESPN search returned ${response.status}`), { status: response.status });
  }
  return response.json();
}
