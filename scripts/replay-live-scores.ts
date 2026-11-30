/**
 * Replay a finished playoff game through the live score poller (issue #13).
 *
 * Offline (no database): score every player in a game's box score with the
 * default scoring rules, to check the ESPN matching and point math.
 *
 *   npx tsx scripts/replay-live-scores.ts --event 401772979
 *   npx tsx scripts/replay-live-scores.ts --summary ./summary.json --players "Matthew Stafford:QB:LAR,Bryce Young:QB:CAR"
 *
 * Against the dev database (drafted players, saved scores, real scoring rules).
 * Dry run unless --write is given:
 *
 *   ./scripts/dev-db.sh npx tsx scripts/replay-live-scores.ts --db --season 2025 --round "Wild Card"
 *   ./scripts/dev-db.sh npx tsx scripts/replay-live-scores.ts --db --season 2025 --round "Wild Card" --write
 *
 * In --db mode every finished game in the round is processed, exactly like the
 * morning stat-correction pass.
 */

import { readFileSync } from "fs";
import { parseScoreboard, computeGameUpdates, type DraftedPlayer } from "../lib/liveScoresCore";
import { DEFAULT_SCORING_RULES } from "../app/services/scoringRulesService";
import { ESPN_POSTSEASON_WEEK } from "../app/constants/playoffs";

const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function getJson(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

async function replayWithDatabase() {
  // Imported lazily so offline mode doesn't need DATABASE_URL.
  const { runLiveScoreSync } = await import("../lib/liveScores");
  const round = arg("round");
  const seasonYear = arg("season") ? Number(arg("season")) : undefined;
  const result = await runLiveScoreSync({
    round,
    seasonYear,
    includeFinal: true,
    dryRun: !flag("write"),
    ignoreDisabled: true,
  });

  console.log(`${result.dryRun ? "DRY RUN" : "WROTE"} · ${result.round} ${result.seasonYear}`);
  for (const g of result.games) console.log(`  ${g.eventId} ${g.name} [${g.state}] ${g.detail}`);
  for (const u of result.updated) {
    console.log(`  ✓ ${u.playerName}${u.statsFor !== u.playerName ? ` (via ${u.statsFor})` : ""}: ${u.previousScore ?? "—"} → ${u.score}`);
  }
  for (const s of result.skipped) console.log(`  · ${s.playerName}: ${s.reason}`);
  console.log(`${result.updated.length} updated, ${result.unchanged} unchanged, ${result.skipped.length} skipped`);
  if (result.errors.length) console.log("Errors:", result.errors);
  process.exit(0);
}

async function replayOffline() {
  const eventId = arg("event");
  const summaryPath = arg("summary");
  if (!eventId && !summaryPath) {
    console.error("Pass --event <espnEventId> or --summary <file.json> (or --db). See the header of this file.");
    process.exit(1);
  }
  const summary = summaryPath ? JSON.parse(readFileSync(summaryPath, "utf8")) : await getJson(`${ESPN_BASE}/summary?event=${eventId}`);

  const competitors = summary?.header?.competitions?.[0]?.competitors || [];
  const week = summary?.header?.week ?? ESPN_POSTSEASON_WEEK["Wild Card"];
  const [game] = parseScoreboard(
    {
      events: [
        {
          id: summary?.header?.id ?? eventId,
          name: competitors.map((c: any) => c.team?.displayName).join(" vs "),
          season: { type: 3 },
          week: { number: week },
          competitions: [{ status: summary?.header?.competitions?.[0]?.status, competitors }],
        },
      ],
    },
    week
  );

  let players: DraftedPlayer[];
  const list = arg("players");
  if (list) {
    players = list.split(",").map((entry, i) => {
      const [name, position, team] = entry.split(":").map((s) => s.trim());
      return { playerId: i + 1, name, position, team };
    });
  } else {
    // Everyone with a stat line, at the position their stats suggest.
    const seen = new Map<string, DraftedPlayer>();
    for (const teamBox of summary?.boxscore?.players || []) {
      for (const section of teamBox.statistics || []) {
        const position = { passing: "QB", rushing: "RB", receiving: "WR", kicking: "K" }[section.name as string];
        if (!position) continue;
        for (const a of section.athletes || []) {
          const id = String(a.athlete?.id);
          if (seen.has(id)) continue;
          seen.set(id, {
            playerId: seen.size + 1,
            name: a.athlete?.displayName,
            position,
            team: teamBox.team?.abbreviation,
            espnId: id,
          });
        }
      }
    }
    players = [...seen.values()];
  }

  const getRule = (position: string, category: string) => DEFAULT_SCORING_RULES[position]?.[category] ?? 0;
  const { updates, skipped } = computeGameUpdates(summary, game, players, getRule);

  console.log(`${game.name} [${game.state}] ${game.detail} (default scoring rules)`);
  for (const u of updates.sort((a, b) => b.score - a.score)) {
    console.log(`  ${String(u.score).padStart(3)}  ${u.playerName}  ${JSON.stringify(u.scoreData)}`);
  }
  for (const s of skipped) console.log(`  ·  ${s.playerName}: ${s.reason}`);
}

(flag("db") ? replayWithDatabase() : replayOffline()).catch((error) => {
  console.error(error);
  process.exit(1);
});
