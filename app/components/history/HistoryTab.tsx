"use client";

import { useState } from "react";
import { Badge, Card } from "flowbite-react";
import { HiChevronDown } from "react-icons/hi";
import { positionColors } from "../../data/positionColors";
import {
  HISTORY_ROUNDS,
  SEASONS,
  playerTotal,
  roundWinners,
  seasonSuperlatives,
  topPerformances,
  type HistoryRosterPlayer,
  type HistorySeason,
  type HistoryStanding,
} from "../../data/history";

const MEDALS = ["🥇", "🥈", "🥉"];

const ROUND_SHORT: Record<string, string> = {
  "Wild Card": "WC",
  Divisional: "Div",
  Conference: "Conf",
  Superbowl: "SB",
};

const placeLabel = (place: number) => MEDALS[place - 1] ?? `${place}`;

const positionColor = (pos: string) =>
  positionColors[pos as keyof typeof positionColors] ?? positionColors.default;

const STATUS_LABELS: Record<string, string> = {
  eliminated: "Out",
  notPlaying: "Bye",
  injured: "Inj",
};

function RoundCell({ player, round }: { player: HistoryRosterPlayer; round: string }) {
  const entry = player.rounds[round];
  if (!entry) return <span className="text-gray-300">—</span>;
  if (entry.isDisabled) {
    const reason = entry.statusReason ?? "";
    return (
      <span
        className={`text-xs ${reason === "eliminated" ? "text-gray-300 dark:text-gray-600" : "text-gray-400"}`}
        title={reason}
      >
        {STATUS_LABELS[reason] ?? "—"}
      </span>
    );
  }
  return (
    <span className="font-medium text-gray-900 dark:text-white" title={entry.backupPlayerName ? `${entry.backupPlayerName} played in` : undefined}>
      {entry.score}
      {entry.backupPlayerName && <span className="ml-0.5 text-xs text-amber-600">*</span>}
    </span>
  );
}

function RosterTable({ standing }: { standing: HistoryStanding }) {
  const backups = standing.roster.flatMap((p) =>
    HISTORY_ROUNDS.filter((r) => p.rounds[r]?.backupPlayerName).map(
      (r) => `${p.rounds[r].backupPlayerName} played in for ${p.player} (${r})`
    )
  );
  const spent = standing.roster.reduce((sum, p) => sum + p.cost, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-gray-500 dark:text-gray-400">
          <tr>
            <th className="py-2 pr-2">Player</th>
            <th className="p-2 text-right">Cost</th>
            {HISTORY_ROUNDS.map((r) => (
              <th key={r} className="p-2 text-center">{ROUND_SHORT[r]}</th>
            ))}
            <th className="py-2 pl-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
          {standing.roster.map((p) => (
            <tr key={p.pick}>
              <td className="py-2 pr-2">
                <div className="flex items-center gap-2">
                  <Badge color={positionColor(p.position)} size="xs" className="w-9 justify-center">
                    {p.position}
                  </Badge>
                  <div>
                    <div className="font-medium text-gray-900 dark:text-white">{p.player}</div>
                    <div className="text-xs text-gray-500">{p.nflTeam}</div>
                  </div>
                </div>
              </td>
              <td className="p-2 text-right text-gray-600 dark:text-gray-300">${p.cost}</td>
              {HISTORY_ROUNDS.map((r) => (
                <td key={r} className="p-2 text-center">
                  <RoundCell player={p} round={r} />
                </td>
              ))}
              <td className="py-2 pl-2 text-right font-semibold text-gray-900 dark:text-white">{playerTotal(p)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-gray-200 text-gray-900 dark:border-gray-600 dark:text-white">
            <td className="py-2 pr-2 font-semibold">Team total</td>
            <td className="p-2 text-right text-gray-600 dark:text-gray-300">${spent}</td>
            {HISTORY_ROUNDS.map((r) => (
              <td key={r} className="p-2 text-center font-semibold">{standing.roundTotals[r] ?? 0}</td>
            ))}
            <td className="py-2 pl-2 text-right font-bold">{standing.total}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-2 text-xs text-gray-400">
        Out = team eliminated · Bye = didn&apos;t play · Inj = injured
        {backups.length > 0 && <> · <span className="text-amber-600">*</span> {backups.join("; ")}</>}
      </p>
    </div>
  );
}

function PodiumCard({ standing }: { standing: HistoryStanding }) {
  const accents = [
    "border-yellow-300 bg-yellow-50 dark:border-yellow-600 dark:bg-yellow-900/20",
    "border-gray-300 bg-gray-50 dark:border-gray-500 dark:bg-gray-700/40",
    "border-orange-300 bg-orange-50 dark:border-orange-700 dark:bg-orange-900/20",
  ];
  const labels = ["Champion", "Runner-up", "Third place"];
  const i = standing.place - 1;
  return (
    <div className={`rounded-lg border-2 p-4 text-center ${accents[i]} ${i === 0 ? "md:-mt-4 md:pb-8" : ""}`}>
      <div className="text-4xl">{MEDALS[i]}</div>
      <div className="mt-1 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{labels[i]}</div>
      <div className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{standing.team}</div>
      <div className="text-lg font-semibold text-gray-700 dark:text-gray-300">{standing.total} pts</div>
    </div>
  );
}

function StatTile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <Card className="h-full">
      <div className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</div>
      <div className="text-lg font-bold text-gray-900 dark:text-white">{value}</div>
      <div className="text-sm text-gray-500 dark:text-gray-400">{detail}</div>
    </Card>
  );
}

function SeasonView({ season }: { season: HistorySeason }) {
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  const standings = [...season.standings].sort((a, b) => a.place - b.place);
  const winners = roundWinners(season);
  const top = topPerformances(season);
  const { mvp, bestValue, priciest, highestRound } = seasonSuperlatives(season);
  const maxTotal = Math.max(...standings.map((s) => s.total));
  const isRoundWinner = (team: string, round: string) =>
    winners.find((w) => w.round === round)?.teams.includes(team);

  // Podium order on wide screens: 2nd, 1st, 3rd
  const podium = [standings[1], standings[0], standings[2]].filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Podium */}
      <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-3">
        {podium.map((s) => (
          <div key={s.team} className={s.place === 1 ? "order-first md:order-none" : ""}>
            <PodiumCard standing={s} />
          </div>
        ))}
      </div>

      {/* Superlatives */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {mvp && <StatTile label="Season MVP" value={`${mvp.player}`} detail={`${playerTotal(mvp)} pts for ${mvp.team}`} />}
        {bestValue && (
          <StatTile
            label="Best value"
            value={bestValue.player}
            detail={`${bestValue.total} pts for $${bestValue.cost} (${bestValue.team})`}
          />
        )}
        {highestRound && (
          <StatTile label="Best single round" value={`${highestRound.team}: ${highestRound.points} pts`} detail={highestRound.round} />
        )}
        {priciest && (
          <StatTile label="Priciest pick" value={`${priciest.player}, $${priciest.cost}`} detail={`${priciest.total} pts for ${priciest.team}`} />
        )}
      </div>

      {/* Final standings */}
      <Card>
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">Final standings</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-gray-500 dark:text-gray-400">
              <tr>
                <th className="py-2 pr-2">#</th>
                <th className="p-2">Team</th>
                {HISTORY_ROUNDS.map((r) => (
                  <th key={r} className="p-2 text-center">{r}</th>
                ))}
                <th className="py-2 pl-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {standings.map((s) => (
                <tr key={s.team}>
                  <td className="py-2 pr-2 text-gray-500">{placeLabel(s.place)}</td>
                  <td className="p-2">
                    <div className="font-semibold text-gray-900 dark:text-white">{s.team}</div>
                    <div className="mt-1 h-1.5 w-full max-w-40 rounded-full bg-gray-100 dark:bg-gray-700">
                      <div className="h-1.5 rounded-full bg-cyan-600" style={{ width: `${(s.total / maxTotal) * 100}%` }} />
                    </div>
                  </td>
                  {HISTORY_ROUNDS.map((r) => (
                    <td key={r} className="p-2 text-center">
                      <span
                        className={
                          isRoundWinner(s.team, r)
                            ? "rounded bg-green-100 px-1.5 py-0.5 font-bold text-green-800 dark:bg-green-900 dark:text-green-200"
                            : "text-gray-700 dark:text-gray-300"
                        }
                        title={isRoundWinner(s.team, r) ? `Won the ${r} round` : undefined}
                      >
                        {s.roundTotals[r] ?? 0}
                      </span>
                    </td>
                  ))}
                  <td className="py-2 pl-2 text-right text-base font-bold text-gray-900 dark:text-white">{s.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-400">Highlighted = highest score that round.</p>
      </Card>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {/* Round winners */}
        <Card>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">Round winners</h3>
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {winners.map((w) => (
              <li key={w.round} className="flex items-center justify-between py-2">
                <span className="text-sm text-gray-500 dark:text-gray-400">{w.round}</span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {w.teams.join(" & ")} <span className="font-normal text-gray-500">· {w.points} pts</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>

        {/* Top performances */}
        <Card>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">Top single-round performances</h3>
          <ol className="divide-y divide-gray-100 dark:divide-gray-700">
            {top.map((t, i) => (
              <li key={`${t.player}-${t.round}`} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="w-5 text-right text-gray-400">{i + 1}</span>
                <Badge color={positionColor(t.position)} size="xs" className="w-9 justify-center">
                  {t.position}
                </Badge>
                <span className="flex-1">
                  <span className="font-medium text-gray-900 dark:text-white">{t.player}</span>
                  <span className="text-gray-500"> · {t.team}, {t.round}</span>
                </span>
                <span className="font-bold text-gray-900 dark:text-white">{t.points}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {/* Rosters */}
      <div>
        <h3 className="mb-2 text-lg font-bold text-gray-900 dark:text-white">Rosters</h3>
        <div className="space-y-2">
          {standings.map((s) => {
            const open = openTeam === s.team;
            return (
              <div key={s.team} className="rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
                <button
                  type="button"
                  onClick={() => setOpenTeam(open ? null : s.team)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
                  aria-expanded={open}
                >
                  <span className="flex items-center gap-3">
                    <span className="w-6 text-center text-gray-500">{placeLabel(s.place)}</span>
                    <span className="font-semibold text-gray-900 dark:text-white">{s.team}</span>
                    <span className="hidden text-sm text-gray-500 sm:inline">
                      {s.roster.map((p) => p.player.split(" ").slice(-1)[0]).join(", ")}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="font-bold text-gray-900 dark:text-white">{s.total} pts</span>
                    <HiChevronDown className={`size-5 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
                  </span>
                </button>
                {open && (
                  <div className="border-t border-gray-100 px-4 pb-4 pt-2 dark:border-gray-700">
                    <RosterTable standing={s} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function HistoryTab() {
  const [seasonIndex, setSeasonIndex] = useState(0);
  const season = SEASONS[seasonIndex];

  if (!season) {
    return <div className="flex h-32 items-center justify-center text-gray-500">No past seasons yet</div>;
  }

  return (
    <div className="mx-auto mt-4 max-w-6xl space-y-6">
      {/* Hall of champions */}
      <Card>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">League history</h2>
          <span className="text-sm text-gray-500">
            {SEASONS.length} season{SEASONS.length === 1 ? "" : "s"} on record
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-gray-500 dark:text-gray-400">
              <tr>
                <th className="py-2 pr-2">Season</th>
                <th className="p-2">🥇 Champion</th>
                <th className="p-2">🥈 Runner-up</th>
                <th className="py-2 pl-2">🥉 Third</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {SEASONS.map((s, i) => {
                const [first, second, third] = [...s.standings].sort((a, b) => a.place - b.place);
                return (
                  <tr
                    key={s.season}
                    onClick={() => setSeasonIndex(i)}
                    className={`cursor-pointer ${i === seasonIndex ? "bg-cyan-50 dark:bg-cyan-900/20" : "hover:bg-gray-50 dark:hover:bg-gray-700"}`}
                  >
                    <td className="py-2 pr-2 font-medium text-gray-900 dark:text-white">{s.season}</td>
                    <td className="p-2 font-semibold text-gray-900 dark:text-white">{first?.team} ({first?.total})</td>
                    <td className="p-2 text-gray-700 dark:text-gray-300">{second?.team} ({second?.total})</td>
                    <td className="py-2 pl-2 text-gray-700 dark:text-gray-300">{third?.team} ({third?.total})</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">{season.season} season</h2>
        {SEASONS.length > 1 && (
          <div className="flex gap-2">
            {SEASONS.map((s, i) => (
              <button
                key={s.season}
                type="button"
                onClick={() => setSeasonIndex(i)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  i === seasonIndex ? "bg-cyan-700 text-white" : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                }`}
              >
                {s.season}
              </button>
            ))}
          </div>
        )}
      </div>

      <SeasonView key={season.season} season={season} />
    </div>
  );
}
