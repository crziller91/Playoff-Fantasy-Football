// League history, read from the season exports in /history/seasons.
// To add a season: drop its <season>.json next to the others and add it to SEASONS below.
import season2025 from "../../history/seasons/2025-26.json";

export type HistoryRoundEntry = {
  score: number;
  isDisabled: boolean;
  statusReason?: string | null;
  backupPlayerName?: string | null;
  scoreData?: Record<string, string>;
};

export type HistoryRosterPlayer = {
  pick: number;
  player: string;
  position: string;
  nflTeam: string;
  cost: number;
  rounds: Record<string, HistoryRoundEntry>;
};

export type HistoryStanding = {
  team: string;
  place: number;
  budget: number;
  total: number;
  roundTotals: Record<string, number>;
  roster: HistoryRosterPlayer[];
};

export type HistorySeason = {
  season: string;
  note?: string;
  standings: HistoryStanding[];
};

// Newest season first
export const SEASONS: HistorySeason[] = [season2025 as HistorySeason];

export const HISTORY_ROUNDS = ["Wild Card", "Divisional", "Conference", "Superbowl"] as const;

/** Points a player actually counted for in a round (disabled players count 0). */
export function countedScore(entry?: HistoryRoundEntry): number {
  if (!entry || entry.isDisabled) return 0;
  return entry.score || 0;
}

export function playerTotal(player: HistoryRosterPlayer): number {
  return HISTORY_ROUNDS.reduce((sum, round) => sum + countedScore(player.rounds[round]), 0);
}

export function roundWinners(season: HistorySeason) {
  return HISTORY_ROUNDS.map((round) => {
    const best = Math.max(...season.standings.map((s) => s.roundTotals[round] ?? 0));
    const teams = season.standings.filter((s) => (s.roundTotals[round] ?? 0) === best).map((s) => s.team);
    return { round, teams, points: best };
  });
}

export function topPerformances(season: HistorySeason, limit = 10) {
  const rows: { points: number; player: string; position: string; team: string; round: string }[] = [];
  season.standings.forEach((s) =>
    s.roster.forEach((p) =>
      HISTORY_ROUNDS.forEach((round) => {
        const entry = p.rounds[round];
        if (entry && !entry.isDisabled) {
          rows.push({ points: entry.score, player: p.player, position: p.position, team: s.team, round });
        }
      })
    )
  );
  return rows.sort((a, b) => b.points - a.points).slice(0, limit);
}

export function seasonSuperlatives(season: HistorySeason) {
  const players = season.standings.flatMap((s) =>
    s.roster.map((p) => ({ ...p, team: s.team, total: playerTotal(p) }))
  );
  const mvp = [...players].sort((a, b) => b.total - a.total)[0];
  const bestValue = [...players]
    .filter((p) => p.total > 0)
    .sort((a, b) => b.total / Math.max(b.cost, 1) - a.total / Math.max(a.cost, 1))[0];
  const priciest = [...players].sort((a, b) => b.cost - a.cost)[0];
  const highestRound = [...season.standings]
    .flatMap((s) => HISTORY_ROUNDS.map((round) => ({ team: s.team, round, points: s.roundTotals[round] ?? 0 })))
    .sort((a, b) => b.points - a.points)[0];
  return { mvp, bestValue, priciest, highestRound };
}
