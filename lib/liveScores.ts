// Automatic live score updates (issue #13): one sync pass.
//
// The WebSocket server's scheduler (websocket-server.js) calls
// POST /api/live-scores/sync, which runs runLiveScoreSync():
//   1. Find the current playoff round from ESPN's postseason scoreboards
//   2. Pick the games to process (in progress, just finished, or all finals)
//   3. Fetch each game's box score and work out drafted players' new scores
//   4. Save changed scores (never touching disabled or manually locked players)
//   5. Report what changed plus the next kickoff, so the scheduler knows when to wake

import prisma from "@/lib/prisma";
import { PLAYOFF_ROUNDS, ESPN_POSTSEASON_WEEK, getNflSeasonYear } from "@/app/constants/playoffs";
import { DEFAULT_SCORING_RULES } from "@/app/services/scoringRulesService";
import type { ScoreForm } from "@/app/types";
import {
  parseScoreboard,
  playerIsInGame,
  computeGameUpdates,
  type DraftedPlayer,
  type ScoreboardGame,
  type ScoreUpdate,
  type SkippedPlayer,
} from "@/lib/liveScoresCore";

const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";

export type JsonFetcher = (url: string) => Promise<any>;

async function fetchEspn(url: string): Promise<any> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`ESPN returned ${response.status} for ${url}`);
  return response.json();
}

export interface LiveSyncOptions {
  /** Round to check (skips the round scan). Usually passed while games are live. */
  round?: string;
  /** Events to process even if they're no longer "in progress" (games that just ended). */
  eventIds?: string[];
  /** Also process every finished game in the round (morning stat-correction pass, admin "Run now"). */
  includeFinal?: boolean;
  /** Override the season year (defaults to the season for today's date). */
  seasonYear?: number;
  /** Compute but don't save anything. */
  dryRun?: boolean;
  /** Run even when auto-updates are switched off (admin "Run now"). */
  ignoreDisabled?: boolean;
  /** Replace the ESPN fetcher (used by the replay script). */
  fetchJson?: JsonFetcher;
}

export interface LiveGameSummary {
  eventId: string;
  name: string;
  state: string;
  detail: string;
  startDate: string;
}

export interface LiveSyncResult {
  enabled: boolean;
  seasonYear: number;
  round: string | null;
  games: LiveGameSummary[];
  processedEventIds: string[];
  /** Event IDs currently in progress */
  liveEventIds: string[];
  updated: (ScoreUpdate & { round: string })[];
  skipped: (SkippedPlayer & { eventId: string })[];
  unchanged: number;
  errors: string[];
  /** Earliest upcoming kickoff in the round (ISO), or null */
  nextKickoff: string | null;
  /** Every game in the round is final */
  roundComplete: boolean;
  dryRun: boolean;
  ranAt: string;
}

/**
 * TEST MODE — never set in production. LIVE_SCORES_TEST_WEEK=<n> makes regular-season
 * week n stand in for the Wild Card round (other rounds have no games), so the whole
 * live pipeline can be rehearsed on a regular-season Sunday against the dev database.
 */
function testWeek(): number | null {
  const week = Number(process.env.LIVE_SCORES_TEST_WEEK);
  return Number.isInteger(week) && week > 0 ? week : null;
}

/** Loads one round's games. */
async function loadRound(round: string, seasonYear: number, fetchJson: JsonFetcher): Promise<ScoreboardGame[]> {
  const regularWeek = testWeek();
  if (regularWeek) {
    if (round !== PLAYOFF_ROUNDS[0]) return [];
    const scoreboard = await fetchJson(`${ESPN_BASE}/scoreboard?seasontype=2&week=${regularWeek}&dates=${seasonYear}`);
    return parseScoreboard(scoreboard, regularWeek, 2);
  }
  const week = ESPN_POSTSEASON_WEEK[round];
  const scoreboard = await fetchJson(`${ESPN_BASE}/scoreboard?seasontype=3&week=${week}&dates=${seasonYear}`);
  return parseScoreboard(scoreboard, week);
}

/**
 * The current round is the first one with a game that isn't final yet.
 * If every scheduled round is final, it's the last round that has games.
 */
async function findCurrentRound(
  seasonYear: number,
  fetchJson: JsonFetcher
): Promise<{ round: string | null; games: ScoreboardGame[] }> {
  let lastWithGames: { round: string; games: ScoreboardGame[] } | null = null;
  for (const round of PLAYOFF_ROUNDS) {
    const games = await loadRound(round, seasonYear, fetchJson);
    if (games.length === 0) continue;
    if (games.some((g) => g.state !== "post")) return { round, games };
    lastWithGames = { round, games };
  }
  return lastWithGames || { round: null, games: [] };
}

async function loadRules(): Promise<(position: string, category: string) => number> {
  const rules = await prisma.scoringRule.findMany();
  const map: Record<string, Record<string, number>> = {};
  for (const rule of rules) {
    (map[rule.position] ||= {})[rule.category] = rule.value;
  }
  return (position, category) =>
    map[position]?.[category] ?? DEFAULT_SCORING_RULES[position]?.[category] ?? 0;
}

/** Every drafted player, with this round's saved score row and backup QB. */
async function loadDraftedPlayers(round: string): Promise<DraftedPlayer[]> {
  const picks = await prisma.draftPick.findMany({
    where: { playerId: { not: null } },
    include: { player: true },
  });
  const players = picks.map((p) => p.player!).filter(Boolean);
  const ids = players.map((p) => p.id);

  const scores = await prisma.playerScore.findMany({ where: { round, playerId: { in: ids } } });
  const scoreByPlayer = new Map(scores.map((s) => [s.playerId, s]));

  const backupIds = scores.map((s) => s.backupPlayerId).filter((id): id is number => !!id);
  const backups = backupIds.length
    ? await prisma.player.findMany({ where: { id: { in: backupIds } } })
    : [];
  const backupById = new Map(backups.map((b) => [b.id, b]));

  return players.map((player) => {
    const row = scoreByPlayer.get(player.id);
    const backupRow = row?.backupPlayerId ? backupById.get(row.backupPlayerId) : undefined;
    let scoreData: ScoreForm | null = null;
    try {
      scoreData = row?.scoreData ? JSON.parse(row.scoreData) : null;
    } catch {
      scoreData = null;
    }
    return {
      playerId: player.id,
      name: player.name,
      position: player.position,
      team: player.team,
      teamName: player.teamName,
      espnId: player.espnId,
      existing: row
        ? {
            isDisabled: row.isDisabled,
            manualOverride: row.manualOverride,
            score: row.score,
            scoreData,
            backupPlayerId: row.backupPlayerId,
            backupPlayerName: row.backupPlayerName,
          }
        : null,
      backup:
        player.position === "QB" && row?.backupPlayerName
          ? { name: row.backupPlayerName, espnId: backupRow?.espnId }
          : null,
    };
  });
}

export async function getLiveScoreSettings() {
  return prisma.liveScoreSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}

export async function runLiveScoreSync(options: LiveSyncOptions = {}): Promise<LiveSyncResult> {
  const fetchJson = options.fetchJson || fetchEspn;
  const seasonYear = options.seasonYear ?? getNflSeasonYear();
  const dryRun = !!options.dryRun;
  const ranAt = new Date();

  const result: LiveSyncResult = {
    enabled: true,
    seasonYear,
    round: null,
    games: [],
    processedEventIds: [],
    liveEventIds: [],
    updated: [],
    skipped: [],
    unchanged: 0,
    errors: [],
    nextKickoff: null,
    roundComplete: false,
    dryRun,
    ranAt: ranAt.toISOString(),
  };

  const settings = await getLiveScoreSettings();
  if (!settings.enabled && !options.ignoreDisabled) {
    result.enabled = false;
    return result;
  }

  try {
    let round: string | null;
    let games: ScoreboardGame[];
    if (options.round && ESPN_POSTSEASON_WEEK[options.round]) {
      round = options.round;
      games = await loadRound(round, seasonYear, fetchJson);
    } else {
      ({ round, games } = await findCurrentRound(seasonYear, fetchJson));
    }

    result.round = round;
    result.games = games.map(({ eventId, name, state, detail, startDate }) => ({ eventId, name, state, detail, startDate }));
    result.liveEventIds = games.filter((g) => g.state === "in").map((g) => g.eventId);
    result.roundComplete = games.length > 0 && games.every((g) => g.state === "post");
    const upcoming = games
      .filter((g) => g.state === "pre" && g.startDate)
      .map((g) => g.startDate)
      .sort();
    result.nextKickoff = upcoming[0] || null;

    if (!round) return result;

    const forced = new Set(options.eventIds || []);
    const toProcess = games.filter(
      (g) =>
        g.state === "in" ||
        (g.state === "post" && (forced.has(g.eventId) || options.includeFinal))
    );
    if (toProcess.length === 0) return result;

    const [players, getRule] = await Promise.all([loadDraftedPlayers(round), loadRules()]);

    for (const game of toProcess) {
      try {
        // The drafted player's team decides the game (a backup QB plays for the same team).
        const inGame = players.filter((p) => playerIsInGame(p, game));
        if (inGame.length === 0) {
          result.processedEventIds.push(game.eventId);
          continue;
        }

        const summary = await fetchJson(`${ESPN_BASE}/summary?event=${game.eventId}`);
        const { updates, skipped, unchanged } = computeGameUpdates(summary, game, inGame, getRule);
        result.unchanged += unchanged;
        result.skipped.push(...skipped.map((s) => ({ ...s, eventId: game.eventId })));

        if (!dryRun && updates.length > 0) {
          const now = new Date();
          await prisma.$transaction(
            updates.map((u) =>
              prisma.playerScore.upsert({
                where: { playerId_round: { playerId: u.playerId, round } },
                // Only score fields: status, backup QB and the manual lock are left alone.
                update: { score: u.score, scoreData: JSON.stringify(u.scoreData), autoUpdatedAt: now },
                create: {
                  playerId: u.playerId,
                  round,
                  isDisabled: false,
                  statusReason: null,
                  score: u.score,
                  scoreData: JSON.stringify(u.scoreData),
                  autoUpdatedAt: now,
                },
              })
            )
          );
        }

        result.updated.push(...updates.map((u) => ({ ...u, round })));
        result.processedEventIds.push(game.eventId);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result.errors.push(`${game.name || game.eventId}: ${message}`);
      }
    }

    if (result.errors.length > 0 && result.processedEventIds.length === 0) {
      throw new Error(result.errors.join("; "));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!dryRun) {
      await prisma.liveScoreSettings.update({
        where: { id: 1 },
        data: { lastRunAt: ranAt, lastError: message.slice(0, 500) },
      });
    }
    throw error;
  }

  if (!dryRun) {
    await prisma.liveScoreSettings.update({
      where: { id: 1 },
      data: {
        lastRunAt: ranAt,
        lastError: result.errors.length ? result.errors.join("; ").slice(0, 500) : null,
        ...(result.updated.length > 0 ? { lastUpdateAt: ranAt } : {}),
      },
    });
  }

  return result;
}
