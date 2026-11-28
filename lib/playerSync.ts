import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { defenseName, getTeamAbbreviation, getTeamName } from "../app/constants/nflTeams";

// Server-only: syncs the Player table with Sleeper's NFL player list.
// The Sleeper response is ~15 MB, so this must never run in the browser.

export const SLEEPER_PLAYERS_URL = "https://api.sleeper.app/v1/players/nfl";
export const SYNC_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DEF"] as const;

// If Sleeper ever returns far fewer players than expected (outage, API change),
// abort instead of marking most of the table inactive.
const MIN_EXPECTED_PLAYERS = 500;
const UPDATE_CONCURRENCY = 10;

type SleeperPlayer = {
  player_id: string;
  full_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  position?: string | null;
  team?: string | null;
  active?: boolean;
  status?: string | null;
  injury_status?: string | null;
  espn_id?: number | string | null;
  search_rank?: number | null;
};

type SyncedFields = {
  externalId: string;
  name: string;
  position: string;
  team: string;
  teamName: string;
  espnId: string | null;
  status: string | null;
  injuryStatus: string | null;
  searchRank: number | null;
};

export type PlayerSyncResult = {
  eligible: number;
  byPosition: Record<string, number>;
  created: number;
  updated: number;
  newlyLinked: number;
  deactivated: number;
  unmatchedExisting: { id: number; name: string; position: string; teamName: string | null }[];
  durationMs: number;
};

// Normalize a player name for matching: lower-case, no punctuation, no suffixes.
export const normalizeName = (name: string): string =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.'’]/g, "")
    .replace(/-/g, " ")
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

const toSyncedFields = (p: SleeperPlayer): SyncedFields => {
  const team = p.team as string;
  const isDef = p.position === "DEF";
  return {
    externalId: p.player_id,
    name: isDef
      ? defenseName(team)
      : p.full_name || `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim(),
    position: p.position as string,
    team,
    teamName: getTeamName(team),
    espnId: p.espn_id != null ? String(p.espn_id) : null,
    status: p.status ?? null,
    injuryStatus: p.injury_status ?? null,
    searchRank: typeof p.search_rank === "number" ? p.search_rank : null,
  };
};

export async function fetchSleeperPlayers(): Promise<SyncedFields[]> {
  const response = await fetch(SLEEPER_PLAYERS_URL, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Sleeper API returned status ${response.status}`);
  }
  const data = (await response.json()) as Record<string, SleeperPlayer>;

  return Object.values(data)
    .filter(
      (p) =>
        p.active === true &&
        !!p.team &&
        !!p.position &&
        (SYNC_POSITIONS as readonly string[]).includes(p.position),
    )
    .map(toSyncedFields)
    .filter((p) => p.name.length > 0);
}

// Run async tasks with a small concurrency limit.
async function runLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<unknown>) {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

export async function syncPlayers(): Promise<PlayerSyncResult> {
  const startedAt = Date.now();
  const sleeperPlayers = await fetchSleeperPlayers();

  if (sleeperPlayers.length < MIN_EXPECTED_PLAYERS) {
    throw new Error(
      `Sleeper returned only ${sleeperPlayers.length} eligible players (expected at least ${MIN_EXPECTED_PLAYERS}); aborting sync`,
    );
  }

  const existing = await prisma.player.findMany({
    select: {
      id: true,
      name: true,
      position: true,
      team: true,
      teamName: true,
      externalId: true,
      espnId: true,
      status: true,
      injuryStatus: true,
      searchRank: true,
      isActive: true,
      _count: { select: { draftPicks: true, playerScores: true } },
    },
  });

  // ---- 1. Link existing rows to Sleeper ids -------------------------------
  const sleeperById = new Map(sleeperPlayers.map((p) => [p.externalId, p]));
  const linkedIds = new Set(existing.map((p) => p.externalId).filter((id): id is string => !!id));

  const byNamePos = new Map<string, SyncedFields[]>();
  for (const p of sleeperPlayers) {
    if (linkedIds.has(p.externalId)) continue;
    const key = `${normalizeName(p.name)}|${p.position}`;
    byNamePos.set(key, [...(byNamePos.get(key) ?? []), p]);
  }

  const newLinks = new Map<number, string>(); // Player.id -> Sleeper id
  const claimed = new Set<string>();

  const pickUnclaimed = (candidates: SyncedFields[]) =>
    candidates.filter((c) => !claimed.has(c.externalId));

  for (const row of existing) {
    if (row.externalId) continue;
    const rowTeam = row.team ?? (row.teamName ? getTeamAbbreviation(row.teamName) : null);
    const candidates = pickUnclaimed(byNamePos.get(`${normalizeName(row.name)}|${row.position}`) ?? []);

    // a) Same name + position + team
    let match = candidates.filter((c) => c.team === rowTeam);
    // b) Same name + position, only one such player (e.g. traded)
    if (match.length !== 1 && candidates.length === 1) match = candidates;
    // c) Nickname, e.g. "Kenneth" vs "Kenny": same position + last name and
    //    the first names share 3 letters. Prefer the same team, else a unique match.
    if (match.length !== 1) {
      const [first, ...rest] = normalizeName(row.name).split(" ");
      const last = rest.join(" ");
      const nicknames = pickUnclaimed(
        sleeperPlayers.filter((c) => {
          if (c.position !== row.position || linkedIds.has(c.externalId)) return false;
          const [cFirst, ...cRest] = normalizeName(c.name).split(" ");
          return cRest.join(" ") === last && cFirst.slice(0, 3) === first.slice(0, 3);
        }),
      );
      const sameTeam = nicknames.filter((c) => c.team === rowTeam);
      match = sameTeam.length === 1 ? sameTeam : nicknames;
    }

    if (match.length === 1) {
      newLinks.set(row.id, match[0].externalId);
      claimed.add(match[0].externalId);
    }
  }

  // ---- 2. Update linked rows, create new ones -----------------------------
  const now = new Date();
  const updates: { id: number; data: Prisma.PlayerUpdateInput }[] = [];
  const seenRowIds: number[] = [];
  const unmatchedExisting: PlayerSyncResult["unmatchedExisting"] = [];

  for (const row of existing) {
    const externalId = row.externalId ?? newLinks.get(row.id);
    const sp = externalId ? sleeperById.get(externalId) : undefined;
    if (!sp) {
      if (!row.externalId && row.isActive) {
        unmatchedExisting.push({ id: row.id, name: row.name, position: row.position, teamName: row.teamName });
      }
      continue;
    }
    seenRowIds.push(row.id);

    // Rows used by past draft picks or scores keep their name and position so
    // historical rosters and score lookups (keyed by name) stay the same.
    const isReferenced = row._count.draftPicks > 0 || row._count.playerScores > 0;
    const data: Prisma.PlayerUpdateInput = {};
    if (!row.externalId) data.externalId = sp.externalId;
    if (!isReferenced && row.name !== sp.name) data.name = sp.name;
    if (!isReferenced && row.position !== sp.position) data.position = sp.position;
    if (row.team !== sp.team) data.team = sp.team;
    if (row.teamName !== sp.teamName) data.teamName = sp.teamName;
    if (row.espnId !== sp.espnId) data.espnId = sp.espnId;
    if (row.status !== sp.status) data.status = sp.status;
    if (row.injuryStatus !== sp.injuryStatus) data.injuryStatus = sp.injuryStatus;
    if (row.searchRank !== sp.searchRank) data.searchRank = sp.searchRank;
    if (Object.keys(data).length > 0) updates.push({ id: row.id, data });
  }

  const existingExternalIds = new Set([...linkedIds, ...newLinks.values()]);
  const toCreate = sleeperPlayers
    .filter((p) => !existingExternalIds.has(p.externalId))
    .map((p) => ({ ...p, isActive: true, lastSyncedAt: now }));

  await runLimited(updates, UPDATE_CONCURRENCY, ({ id, data }) =>
    prisma.player.update({ where: { id }, data }),
  );

  if (toCreate.length > 0) {
    await prisma.player.createMany({ data: toCreate, skipDuplicates: true });
  }

  // Everything Sleeper still lists is active; stamp the sync time in one query.
  await prisma.player.updateMany({
    where: { id: { in: seenRowIds } },
    data: { isActive: true, lastSyncedAt: now },
  });

  // ---- 3. Deactivate players Sleeper no longer lists (never delete) --------
  const deactivated = await prisma.player.updateMany({
    where: {
      isActive: true,
      OR: [{ externalId: null }, { externalId: { notIn: sleeperPlayers.map((p) => p.externalId) } }],
    },
    data: { isActive: false },
  });

  const byPosition: Record<string, number> = {};
  for (const p of sleeperPlayers) byPosition[p.position] = (byPosition[p.position] ?? 0) + 1;

  return {
    eligible: sleeperPlayers.length,
    byPosition,
    created: toCreate.length,
    updated: updates.length,
    newlyLinked: newLinks.size,
    deactivated: deactivated.count,
    unmatchedExisting,
    durationMs: Date.now() - startedAt,
  };
}
