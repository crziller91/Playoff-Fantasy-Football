import { NextRequest, NextResponse } from 'next/server';
import { MAX_SEARCH_LENGTH, rejectCrossSite, searchEspn } from '@/lib/espnProxy';

// Force dynamic rendering for this route
export const dynamic = 'force-dynamic';

/**
 * GET /api/espn/search?query=...&type=player|team
 * Proxy endpoint to search for players on ESPN and avoid CORS issues
 */
export async function GET(request: NextRequest) {
  const forbidden = rejectCrossSite(request);
  if (forbidden) return forbidden;

  try {
    const searchParams = request.nextUrl.searchParams;
    const query = searchParams.get('query')?.trim();
    const typeParam = searchParams.get('type') || 'player'; // Default to player, but allow team searches

    if (!query || query.length > MAX_SEARCH_LENGTH) {
      return NextResponse.json(
        { error: `Query is required and must be at most ${MAX_SEARCH_LENGTH} characters` },
        { status: 400 }
      );
    }
    if (typeParam !== 'player' && typeParam !== 'team') {
      return NextResponse.json({ error: 'type must be "player" or "team"' }, { status: 400 });
    }

    const data = await searchEspn(query, typeParam);
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error searching ESPN:', error);
    const status = (error as { status?: number }).status;
    return NextResponse.json(
      { error: status ? `ESPN API returned ${status}` : 'Failed to search ESPN' },
      { status: status || 500 }
    );
  }
}
