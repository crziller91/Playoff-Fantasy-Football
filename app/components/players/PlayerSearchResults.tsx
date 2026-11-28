"use client";

import { MIN_PLAYER_SEARCH_LENGTH, Player } from "../../types";
import { getTeamAbbreviation } from "../../constants/nflTeams";
import type { PlayerSearchState } from "../../hooks/usePlayerSearch";

interface PlayerSearchResultsProps {
  search: PlayerSearchState;
  // Results after draft rules (drafted players, roster caps) are applied
  players: Player[];
  onSelect: (player: Player) => void;
}

const teamLabel = (player: Player) =>
  player.team || (player.teamName ? getTeamAbbreviation(player.teamName) : "");

// Shared result list for the server-side player search dropdowns.
export default function PlayerSearchResults({ search, players, onSelect }: PlayerSearchResultsProps) {
  const message = (text: string) => <div className="px-4 py-2 text-sm text-gray-500">{text}</div>;

  if (search.tooShort) return message(`Type at least ${MIN_PLAYER_SEARCH_LENGTH} letters…`);
  if (search.loading) return message("Searching…");
  if (search.error) return message("Search failed, try again");
  if (players.length === 0) {
    return message(search.results.length > 0 ? "No available players for this selection" : "No players found");
  }

  return (
    <>
      {players.map((player) => (
        <div
          key={player.id}
          onClick={() => onSelect(player)}
          className="flex cursor-pointer items-center justify-between gap-2 px-4 py-2 text-sm hover:bg-gray-100"
        >
          <span className="truncate">
            {player.name}
            {player.injuryStatus && (
              <span className="ml-1 text-xs text-red-600" title={player.injuryStatus}>
                {player.injuryStatus === "Questionable" ? "Q" : player.injuryStatus}
              </span>
            )}
          </span>
          <span className="shrink-0 text-xs text-gray-500">
            {player.position}
            {player.position !== "DEF" && teamLabel(player) && ` · ${teamLabel(player)}`}
          </span>
        </div>
      ))}
    </>
  );
}
