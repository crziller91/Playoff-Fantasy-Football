/**
 * ESPN Stats Service
 * Fetches a player's stats for one specific playoff round from ESPN's free API.
 *
 * Data Flow:
 * 1. searchPlayerStats() - entry point, called by the score auto-fill buttons
 * 2. getGameForRound() - maps the app round to ESPN's postseason week, loads that
 *    week's scoreboard and finds the game the player's team played in
 * 3. Fetches that game's box score (summary?event=<id>)
 * 4. Finds the player in their team's box score (by ESPN ID, else by name)
 * 5. Maps box-score stats to the PlayerStats fields the score form uses
 *
 * It never falls back to "most recent game": a bye, an eliminated team, or a game
 * that hasn't started yet produces a clear error instead of another game's stats.
 */

import { ESPN_POSTSEASON_WEEK, getNflSeasonYear } from '../constants/playoffs';

export interface PlayerStats {
  touchdowns?: number;
  yards?: number;
  interceptions?: number;
  completions?: number;
  rushingTouchdowns?: number;
  rushingYards?: number;
  rushingAttempts?: number;
  receivingTouchdowns?: number;
  receivingYards?: number;
  receptions?: number;
  fumblesLost?: number;
  pat?: number;
  fgMisses?: number;
  fg?: number;
  fgYardages?: number[];
}

export interface RoundGame {
  eventId: string;
  /** ESPN status state: "pre" | "in" | "post" */
  state: string;
  /** Human-readable status, e.g. "Final" or "Q3 4:12" */
  detail: string;
  name: string;
  espnTeamId: string;
  teamAbbr: string;
}

export interface PlayerStatsResult {
  stats: PlayerStats;
  game: RoundGame;
}

export interface SearchPlayerStatsParams {
  playerName: string;
  position: string;
  round: string;
  /** Full team name, e.g. "Buffalo Bills" */
  teamName?: string;
  /** Team abbreviation (Sleeper style), e.g. "BUF" */
  team?: string;
  /** Stored ESPN athlete ID from the Sleeper sync */
  espnId?: string | null;
  /** Override the ESPN season year (defaults to the season for today's date) */
  seasonYear?: number;
}

// Sleeper and ESPN disagree on a few abbreviations.
export const SLEEPER_TO_ESPN_ABBR: Record<string, string> = { WAS: 'WSH' };

const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.'’]/g, '')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter((part) => part && !NAME_SUFFIXES.has(part))
    .join(' ');
}

async function fetchJson(url: string): Promise<any | null> {
  const response = await fetch(url);
  if (!response.ok) {
    console.warn(`${url} returned status ${response.status}`);
    return null;
  }
  return response.json();
}

/**
 * Find the game a team played in a given playoff round.
 */
export async function getGameForRound(
  round: string,
  teamName: string | undefined,
  teamAbbr: string | undefined,
  seasonYear: number = getNflSeasonYear()
): Promise<RoundGame> {
  const week = ESPN_POSTSEASON_WEEK[round];
  if (!week) {
    throw new Error(`Unknown playoff round "${round}".`);
  }

  const label = teamAbbr || teamName || 'this team';
  const scoreboard = await fetchJson(
    `/api/espn/scoreboard?seasontype=3&week=${week}&dates=${seasonYear}`
  );
  if (!scoreboard) {
    throw new Error(`Could not load the ${round} schedule from ESPN. Please try again or enter scores manually.`);
  }

  const wantedName = teamName?.toLowerCase().trim();
  const wantedAbbr = teamAbbr
    ? (SLEEPER_TO_ESPN_ABBR[teamAbbr.toUpperCase()] || teamAbbr).toUpperCase()
    : undefined;

  for (const event of scoreboard.events || []) {
    // Only real postseason games for the requested week (guards against ESPN
    // returning a different week/season than we asked for).
    if (event.season?.type !== undefined && event.season.type !== 3) continue;
    if (event.week?.number !== undefined && event.week.number !== week) continue;

    const competition = event.competitions?.[0];
    const competitor = (competition?.competitors || []).find((c: any) => {
      const t = c.team || {};
      return (
        (wantedName && t.displayName?.toLowerCase() === wantedName) ||
        (wantedAbbr && t.abbreviation?.toUpperCase() === wantedAbbr)
      );
    });
    if (!competitor) continue;

    const status = competition?.status?.type || event.status?.type || {};
    return {
      eventId: String(event.id),
      state: status.state || 'pre',
      detail: status.shortDetail || status.detail || status.description || '',
      name: event.name || '',
      espnTeamId: String(competitor.team.id),
      teamAbbr: competitor.team.abbreviation || label,
    };
  }

  throw new Error(
    `No ${round} game for ${label}. They may have had a bye or been eliminated. Please enter scores manually or mark the player.`
  );
}

/**
 * Search ESPN for a player by name and return their athlete ID.
 * Only used when the player has no stored espnId and isn't found by name in the box score.
 */
async function findEspnIdByName(playerName: string, teamName?: string): Promise<string | null> {
  try {
    const data = await fetchJson(`/api/espn/search?query=${encodeURIComponent(playerName)}`);
    const contents: any[] =
      data?.results?.find((r: any) => r.type === 'player')?.contents || [];
    const nfl = contents.filter((r) => r.description?.toLowerCase() === 'nfl');
    const wanted = normalizeName(playerName);
    const team = teamName?.toLowerCase().trim();

    const match =
      nfl.find((r) => normalizeName(r.displayName || '') === wanted && (!team || r.subtitle?.toLowerCase().includes(team))) ||
      nfl.find((r) => normalizeName(r.displayName || '') === wanted);

    return match?.uid?.split('~a:')[1]?.split('~')[0] || null;
  } catch (error) {
    console.error('Error searching ESPN for player:', error);
    return null;
  }
}

/** Box-score sections for one athlete: { passing: { passingYards: "273", ... }, ... } */
export type AthleteSections = Record<string, Record<string, string>>;

export function collectAthleteSections(
  teamBox: any,
  matches: (athlete: any) => boolean
): { sections: AthleteSections; athleteId?: string } {
  const sections: AthleteSections = {};
  let athleteId: string | undefined;

  for (const section of teamBox?.statistics || []) {
    const keys: string[] = section.keys || [];
    const entry = (section.athletes || []).find((a: any) => matches(a.athlete || {}));
    if (!entry) continue;
    athleteId = athleteId || String(entry.athlete.id);
    const values: Record<string, string> = {};
    keys.forEach((key, i) => {
      values[key] = entry.stats?.[i];
    });
    sections[section.name] = values;
  }

  return { sections, athleteId };
}

function num(value: string | undefined): number {
  const parsed = parseFloat(value ?? '');
  return isNaN(parsed) ? 0 : parsed;
}

/** Parse "made/attempts" strings such as "28/35". */
function madeAttempts(value: string | undefined): [number, number] {
  const [made, attempts] = String(value ?? '').split('/');
  return [num(made), num(attempts)];
}

export function mapSkillPlayerStats(sections: AthleteSections, position: string): PlayerStats {
  const passing = sections.passing || {};
  const rushing = sections.rushing || {};
  const receiving = sections.receiving || {};
  const fumbles = sections.fumbles || {};

  const rushingStats = {
    rushingTouchdowns: num(rushing.rushingTouchdowns),
    rushingYards: num(rushing.rushingYards),
    rushingAttempts: num(rushing.rushingAttempts),
  };
  const fumblesLost = num(fumbles.fumblesLost);

  switch (position) {
    case 'QB':
      return {
        touchdowns: num(passing.passingTouchdowns),
        yards: num(passing.passingYards),
        // The "interceptions" section is defensive INTs; thrown INTs live under passing.
        interceptions: num(passing.interceptions),
        completions: madeAttempts(passing['completions/passingAttempts'])[0],
        ...rushingStats,
        fumblesLost,
      };
    case 'RB':
      return {
        touchdowns: rushingStats.rushingTouchdowns,
        rushingYards: rushingStats.rushingYards,
        rushingAttempts: rushingStats.rushingAttempts,
        receivingTouchdowns: num(receiving.receivingTouchdowns),
        receivingYards: num(receiving.receivingYards),
        receptions: num(receiving.receptions),
        fumblesLost,
      };
    case 'WR':
    case 'TE':
      return {
        touchdowns: num(receiving.receivingTouchdowns),
        receivingYards: num(receiving.receivingYards),
        receptions: num(receiving.receptions),
        ...rushingStats,
        fumblesLost,
      };
    default:
      return {};
  }
}

export function mapKickerStats(
  sections: AthleteSections,
  summary: any,
  espnTeamId: string,
  playerName: string
): PlayerStats {
  const kicking = sections.kicking || {};
  const [fg, fgAttempts] = madeAttempts(kicking['fieldGoalsMade/fieldGoalAttempts']);
  const [pat, patAttempts] = madeAttempts(kicking['extraPointsMade/extraPointAttempts']);

  // Individual FG distances come from the scoring plays, e.g. "C.Boswell 56 yard field goal is GOOD".
  const lastName = normalizeName(playerName).split(' ').pop() || '';
  const fgYardages: number[] = [];
  for (const play of summary?.scoringPlays || []) {
    if (play.team?.id !== undefined && String(play.team.id) !== espnTeamId) continue;
    const text: string = play.text || '';
    if (!lastName || !normalizeName(text).includes(lastName)) continue;
    const match = text.match(/(\d+)\s*(?:yard|yd)s?\s+field\s+goal/i);
    if (match) fgYardages.push(parseInt(match[1], 10));
  }

  if (fgYardages.length !== fg) {
    console.warn(`FG count mismatch for ${playerName}: box score says ${fg}, found ${fgYardages.length} yardages`);
  }

  return {
    fg,
    pat,
    fgMisses: (fgAttempts - fg) + (patAttempts - pat),
    fgYardages,
  };
}

/**
 * Main function: fetch a player's stats for one playoff round.
 * Called when the user clicks "Auto-fill" for a score.
 */
export async function searchPlayerStats({
  playerName,
  position,
  round,
  teamName,
  team,
  espnId,
  seasonYear,
}: SearchPlayerStatsParams): Promise<PlayerStatsResult> {
  if (!['QB', 'RB', 'WR', 'TE', 'K'].includes(position)) {
    throw new Error(`Auto-fill isn't available for ${position}. Please enter scores manually.`);
  }

  const game = await getGameForRound(round, teamName, team, seasonYear);

  if (game.state === 'pre') {
    throw new Error(
      `Game not started: ${game.teamAbbr}'s ${round} game (${game.name}) hasn't kicked off yet${game.detail ? ` (${game.detail})` : ''}.`
    );
  }

  const summary = await fetchJson(`/api/espn/game/${game.eventId}/summary`);
  const teamBox = (summary?.boxscore?.players || []).find(
    (t: any) => String(t.team?.id) === game.espnTeamId
  );
  if (!teamBox) {
    throw new Error(`ESPN has no box score yet for ${game.teamAbbr}'s ${round} game. Please try again later.`);
  }

  const wantedName = normalizeName(playerName);
  let { sections, athleteId } = collectAthleteSections(teamBox, (a) =>
    espnId ? String(a.id) === String(espnId) : normalizeName(a.displayName || '') === wantedName
  );

  // Stored ID didn't match (or there was none and the name didn't match): try by name, then ESPN search.
  if (!athleteId && espnId) {
    ({ sections, athleteId } = collectAthleteSections(
      teamBox,
      (a) => normalizeName(a.displayName || '') === wantedName
    ));
  }
  if (!athleteId) {
    const searchedId = await findEspnIdByName(playerName, teamName);
    if (searchedId) {
      ({ sections, athleteId } = collectAthleteSections(teamBox, (a) => String(a.id) === searchedId));
    }
  }

  if (!athleteId) {
    throw new Error(
      `${playerName} has no stats in ${game.teamAbbr}'s ${round} game (${game.name}). They may have been inactive. Please enter scores manually.`
    );
  }

  const stats =
    position === 'K'
      ? mapKickerStats(sections, summary, game.espnTeamId, playerName)
      : mapSkillPlayerStats(sections, position);

  console.log(`${round} stats for ${playerName} from event ${game.eventId} (${game.detail}):`, stats);
  return { stats, game };
}
