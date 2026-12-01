"use client";

import { observer } from "mobx-react-lite";
import { Button, Tooltip } from "flowbite-react";
import { Player, Team } from "../../types";
import { positionColors } from "../../data/positionColors";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "../../stores/StoreContext";
import { getTeamAbbreviation } from "../../constants/nflTeams";
import { usePlayerSearch } from "../../hooks/usePlayerSearch";
import PlayerSearchResults from "./PlayerSearchResults";

interface PlayerDropdownProps {
  team: Team;
  pick: number;
  selectedPlayer: Player | null;
  searchTerm: string;
  isOpen: boolean;
  // Applies draft rules (drafted players, roster caps) to server search results
  filterPlayers: (players: Player[]) => Player[];
  onToggle: (key: string | null) => void;
  onSearchChange: (value: string) => void;
  onPlayerSelect: (player: Player) => void;
  onRemovePick: () => void;
  onPickCellClick?: () => void; // New prop for handling auction player clicks
  isDraftFinished: boolean;
  canEdit?: boolean; // Add permission prop
}

const PlayerDropdown = observer(({
  team,
  pick,
  selectedPlayer,
  searchTerm,
  isOpen,
  filterPlayers,
  onToggle,
  onSearchChange,
  onPlayerSelect,
  onRemovePick,
  onPickCellClick,
  isDraftFinished,
  canEdit = false, // Default to false for security
}: PlayerDropdownProps) => {
  const { playersStore } = useStore();
  const { selectedPlayer: auctionPlayer } = playersStore;
  const dropdownKey = `${team}-${pick}`.replace(/[^a-zA-Z0-9-]/g, "-");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [dropdownPosition, setDropdownPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  // Only show the full-name tooltip when the name is actually cut off with "…"
  const [isNameTruncated, setIsNameTruncated] = useState(false);
  const nameRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setIsMounted(true);
    return () => setIsMounted(false);
  }, []);

  // Debounced server-side search; only runs while this dropdown is open
  const search = usePlayerSearch(searchTerm, isOpen);
  const filteredPlayers = filterPlayers(search.results);

  const calculatePosition = useCallback(() => {
    if (isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const dropdownWidth = 256;
      const viewportWidth = window.innerWidth;
      let left = rect.left + window.scrollX;

      if (left + dropdownWidth > viewportWidth) {
        left = viewportWidth - dropdownWidth;
      }
      if (left < 0) left = 0;

      return {
        top: rect.bottom + window.scrollY + 2,
        left,
      };
    }
    return null;
  }, [isOpen]);

  useEffect(() => {
    setDropdownPosition(calculatePosition());
  }, [isOpen, calculatePosition]);

  useEffect(() => {
    if (!isOpen && searchTerm !== "") {
      onSearchChange("");
    }
  }, [isOpen, searchTerm, onSearchChange]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const dropdownElement = document.querySelector(
        `#dropdown-${dropdownKey}`,
      );
      if (
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node) &&
        dropdownElement &&
        !dropdownElement.contains(event.target as Node)
      ) {
        onToggle(null);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onToggle, dropdownKey]);

  const handleButtonClick = () => {
    if (!isDraftFinished && canEdit) {
      // If there's no player selected in this cell yet and there's an auction player,
      // trigger the auction flow instead of opening the dropdown
      if (!selectedPlayer && auctionPlayer && onPickCellClick) {
        onPickCellClick();
      } else {
        // Otherwise, toggle the dropdown as normal
        onToggle(isOpen ? null : dropdownKey);
      }
    }
  };

  const renderDropdownContent = (
    <div
      id={`dropdown-${dropdownKey}`}
      className="w-64 rounded border border-gray-300 bg-white shadow-lg"
      style={{
        position: "absolute",
        zIndex: 1000,
        top: dropdownPosition?.top ?? 0,
        left: dropdownPosition?.left ?? 0,
      }}
    >
      {selectedPlayer && (
        <div
          onClick={onRemovePick}
          className="cursor-pointer px-4 py-2 text-red-600 hover:bg-gray-100"
        >
          Remove Pick
        </div>
      )}
      <div className="sticky top-0 bg-white p-2">
        <input
          autoFocus={isOpen}
          type="text"
          placeholder="Search players or teams..."
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-full rounded border px-2 py-1 text-sm"
        />
      </div>
      <div className="max-h-60 overflow-y-auto">
        <PlayerSearchResults search={search} players={filteredPlayers} onSelect={onPlayerSelect} />
      </div>
    </div>
  );

  return (
    <div
      className="relative"
      onMouseEnter={() => {
        const el = nameRef.current;
        setIsNameTruncated(!!el && el.scrollWidth > el.clientWidth);
      }}
    >
      <Tooltip
        content={
          selectedPlayer
            ? [selectedPlayer.name, selectedPlayer.teamName && getTeamAbbreviation(selectedPlayer.teamName)]
                .filter(Boolean)
                .join(" ")
            : ""
        }
        theme={{ target: "w-full" }}
        className={selectedPlayer && isNameTruncated ? undefined : "hidden"}
      >
        <Button
          theme={{
            disabled: 'opacity-100',
          }}
          ref={buttonRef}
          onClick={handleButtonClick}
          color={
            selectedPlayer ? positionColors[selectedPlayer.position] : "gray"
          }
          className="relative w-full justify-start text-sm [&>span]:w-full [&>span]:min-w-0 [&>span]:items-center"
          disabled={isDraftFinished || !canEdit}
        >
          <span ref={nameRef} className="min-w-0 flex-1 truncate text-left">
            {selectedPlayer ? (
              <>
                {selectedPlayer.name}
                {selectedPlayer.teamName && (
                  <span className="ml-1 text-xs opacity-70">
                    {getTeamAbbreviation(selectedPlayer.teamName)}
                  </span>
                )}
              </>
            ) : (
              `Pick ${team} P${pick}`
            )}
          </span>
          {selectedPlayer?.cost !== undefined && selectedPlayer.cost !== null && (
            <span className="ml-2 shrink-0 text-xs font-bold">
              ${selectedPlayer.cost}
            </span>
          )}
        </Button>
      </Tooltip>
      {isOpen &&
        dropdownPosition &&
        isMounted &&
        !isDraftFinished &&
        canEdit &&
        createPortal(
          renderDropdownContent,
          document.body,
          `dropdown-portal-${dropdownKey}`
        )}
    </div>
  );
});

export default PlayerDropdown;