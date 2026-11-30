// Pure logic for automatic live score updates (issue #13): parse ESPN responses,
// match box-score players to drafted players and compute their fantasy points.
// No network or database access, so it can be replayed against saved ESPN
// responses (see scripts/replay-live-scores.ts).

import {
  SLEEPER_TO_ESPN_ABBR,
  normalizeName,
  collectAthleteSections,
  mapSkillPlayerStats,
  mapKickerStats,
} from "@/app/services/espnStatsService";
import { computeScore, statsToScoreForm, type RuleLookup } from "@/app/utils/scoring";
import type { ScoreForm } from "@/app/types";

export interface GameTeam {
  id: string;
  abbreviation: string;
  displayName: string;
}

export interface ScoreboardGame {
  eventId: string;
  /** ESPN status state: "pre" | "in" | "post" */
  state: string;
  /** e.g. "Final", "Q3 4:12", "Sun, January 11th at 4:30 PM EST" */
  detail: string;
  name: string;
  /** Kickoff time (ISO string) */
  startDate: string;
  teams: GameTeam[];
}

/** List one week's games from an ESPN scoreboard response (postseason unless seasonType says otherwise). */
export function parseScoreboard(scoreboard: any, week: number, seasonType: number = 3): ScoreboardGame[] {
  const games: ScoreboardGame[] = [];
  for (const event of scoreboard?.events || []) {
    // Guard against ESPN returning a different week/season than we asked for.
    if (event.season?.type !== undefined && event.season.type !== seasonType) continue;
    if (event.week?.number !== undefined && event.week.number !== week) continue;

    const competition = event.competitions?.[0];
    const status = competition?.status?.type || event.status?.type || {};
    games.push({
      eventId: String(event.id),
      state: status.state || "pre",
      detail: status.shortDetail || status.detail || status.description || "",
      name: event.name || "",
      startDate: competition?.date || event.date || "",
      teams: (competition?.competitors || []).map((c: any) => ({
        id: String(c.team?.id ?? ""),
        abbreviation: String(c.team?.abbreviation ?? "").toUpperCase(),
        displayName: String(c.team?.displayName ?? ""),
      })),
    });
  }
  return games;
}

/** True when a player's NFL team (Sleeper abbreviation or full name) is one of the game's teams. */
export function playerIsInGame(
  player: { team?: string | null; teamName?: string | null },
  game: ScoreboardGame
): boolean {
  const abbr = player.team ? (SLEEPER_TO_ESPN_ABBR[player.team.toUpperCase()] || player.team).toUpperCase() : undefined;
  const name = player.teamName?.toLowerCase().trim();
  return game.teams.some(
    (t) => (abbr && t.abbreviation === abbr) || (name && t.displayName.toLowerCase() === name)
  );
}

export interface ExistingScore {
  isDisabled: boolean;
  manualOverride: boolean;
  score: number;
  scoreData: ScoreForm | null;
  backupPlayerId: number | null;
  backupPlayerName: string | null;
}

export interface DraftedPlayer {
  playerId: number;
  name: string;
  position: string;
  team?: string | null;
  teamName?: string | null;
  espnId?: string | null;
  /** This round's saved score row, if any */
  existing?: ExistingScore | null;
  /** The backup QB filling in for this player this round, if one is set */
  backup?: { name: string; espnId?: string | null } | null;
}

export interface ScoreUpdate {
  playerId: number;
  playerName: string;
  /** Who the stats belong to: the player, or their backup QB */
  statsFor: string;
  score: number;
  previousScore: number | null;
  scoreData: ScoreForm;
}

export interface SkippedPlayer {
  playerName: string;
  reason: string;
}

export interface GameUpdates {
  updates: ScoreUpdate[];
  skipped: SkippedPlayer[];
  /** Players whose score is already up to date */
  unchanged: number;
}

function sameForm(a: ScoreForm | null | undefined, b: ScoreForm): boolean {
  if (!a) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof ScoreForm>;
  for (const key of keys) {
    if (JSON.stringify(a[key] ?? null) !== JSON.stringify(b[key] ?? null)) return false;
  }
  return true;
}

/**
 * Work out new scores for the drafted players in one game.
 * `players` should already be limited to players whose team is in this game.
 * Players marked disabled or manually overridden are never touched.
 */
export function computeGameUpdates(
  summary: any,
  game: ScoreboardGame,
  players: DraftedPlayer[],
  getRule: RuleLookup
): GameUpdates {
  const result: GameUpdates = { updates: [], skipped: [], unchanged: 0 };
  const teamBoxes: any[] = summary?.boxscore?.players || [];

  for (const player of players) {
    const existing = player.existing;
    if (existing?.isDisabled) {
      result.skipped.push({ playerName: player.name, reason: "marked not playing / eliminated" });
      continue;
    }
    if (existing?.manualOverride) {
      result.skipped.push({ playerName: player.name, reason: "score locked (manual override)" });
      continue;
    }
    if (!["QB", "RB", "WR", "TE", "K"].includes(player.position)) {
      result.skipped.push({ playerName: player.name, reason: `no auto-scoring for ${player.position}` });
      continue;
    }

    // A backup QB's stats replace the drafted QB's for this round.
    const target =
      player.position === "QB" && player.backup
        ? { name: player.backup.name, espnId: player.backup.espnId }
        : { name: player.name, espnId: player.espnId };
    const wantedName = normalizeName(target.name);

    let found: { sections: ReturnType<typeof collectAthleteSections>["sections"]; teamId: string } | null = null;
    const matchers: ((a: any) => boolean)[] = [];
    if (target.espnId) matchers.push((a) => String(a.id) === String(target.espnId));
    matchers.push((a) => normalizeName(a.displayName || "") === wantedName);

    for (const matches of matchers) {
      for (const teamBox of teamBoxes) {
        const { sections, athleteId } = collectAthleteSections(teamBox, matches);
        if (athleteId) {
          found = { sections, teamId: String(teamBox.team?.id ?? "") };
          break;
        }
      }
      if (found) break;
    }

    if (!found) {
      result.skipped.push({
        playerName: player.name,
        reason: `${target.name} not in the box score yet (inactive or hasn't recorded a stat)`,
      });
      continue;
    }

    const stats =
      player.position === "K"
        ? mapKickerStats(found.sections, summary, found.teamId, target.name)
        : mapSkillPlayerStats(found.sections, player.position);
    const scoreData = statsToScoreForm(player.position, stats, existing?.scoreData || undefined);
    const score = computeScore(player.position, scoreData, getRule);

    if (existing && existing.score === score && sameForm(existing.scoreData, scoreData)) {
      result.unchanged++;
      continue;
    }

    result.updates.push({
      playerId: player.playerId,
      playerName: player.name,
      statsFor: target.name,
      score,
      previousScore: existing ? existing.score : null,
      scoreData,
    });
  }

  return result;
}
