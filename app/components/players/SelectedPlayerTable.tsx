"use client";

import { observer } from "mobx-react-lite";
import { Table, Button } from "flowbite-react";
import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { positionColors } from "../../data/positionColors";
import { useStore } from "../../stores/StoreContext";
import { Player } from "../../types";
import { usePermissions } from "../../hooks/usePermissions";
import AuctionPlayerModal from "../modals/AuctionPlayerModal";
import { DraftManager } from "../../domain/DraftManager";
import { usePlayerSearch } from "../../hooks/usePlayerSearch";
import PlayerSearchResults from "./PlayerSearchResults";

const SelectedPlayerTable = observer(() => {
    const { playersStore, teamsStore } = useStore();
    const { selectedPlayer, setSelectedPlayer, draftPicks, excludeDrafted } = playersStore;
    const { teams } = teamsStore;
    const { canEditScores, isAdmin } = usePermissions(); // Get permissions

    // User can edit if they have edit scores permission or admin rights
    const canEdit = isAdmin;

    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const buttonRef = useRef<HTMLButtonElement>(null);
    const [dropdownPosition, setDropdownPosition] = useState<{
        top: number;
        left: number;
    } | null>(null);
    const [isMounted, setIsMounted] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [budgetError, setBudgetError] = useState<string>("");
    const [playerForModal, setPlayerForModal] = useState<Player | null>(null);

    // Handle client-side rendering
    useEffect(() => {
        setIsMounted(true);
        return () => setIsMounted(false);
    }, []);

    // Calculate dropdown position
    useEffect(() => {
        if (isOpen && buttonRef.current) {
            const rect = buttonRef.current.getBoundingClientRect();
            const dropdownWidth = 256; // Matches w-64
            const viewportWidth = window.innerWidth;
            let left = rect.left + window.scrollX;

            if (left + dropdownWidth > viewportWidth) {
                left = viewportWidth - dropdownWidth;
            }
            if (left < 0) left = 0;

            setDropdownPosition({
                top: rect.bottom + window.scrollY + 2,
                left,
            });
        } else {
            setDropdownPosition(null);
        }
    }, [isOpen]);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const dropdownElement = document.querySelector("#dropdown-selected-player");
            if (
                buttonRef.current &&
                !buttonRef.current.contains(event.target as Node) &&
                dropdownElement &&
                !dropdownElement.contains(event.target as Node)
            ) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener("mousedown", handleClickOutside);
        }

        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [isOpen]);

    // Clear search term when dropdown closes
    useEffect(() => {
        if (!isOpen && searchTerm !== "") {
            setSearchTerm("");
        }
    }, [isOpen, searchTerm]);

    // Memoize handlePlayerSelect - now opens modal instead of just selecting
    const handlePlayerSelect = useCallback((player: Player) => {
        if (!canEdit) return; // Add permission check

        setPlayerForModal(player);
        setIsModalOpen(true);
        setIsOpen(false);
        setSearchTerm("");
        setBudgetError("");
    }, [canEdit]);

    // Memoize handleRemovePick
    const handleRemovePick = useCallback(() => {
        if (!canEdit) return; // Add permission check

        setSelectedPlayer(null);
        setIsOpen(false);
    }, [setSelectedPlayer, canEdit]);

    // Handle modal close
    const handleModalClose = useCallback(() => {
        setIsModalOpen(false);
        setPlayerForModal(null);
        setBudgetError("");
    }, []);

    // Handle modal confirmation - assign player to team
    const handleModalConfirm = useCallback(async (team: string, cost: number) => {
        if (!canEdit || !playerForModal) return;

        // Clear any previous errors immediately when user submits
        setBudgetError("");

        try {
            // Find the next available pick for the team
            const teamPicks = draftPicks[team] || {};
            let nextPick = -1;

            for (let pick = 1; pick <= 6; pick++) {
                if (!teamPicks[pick]) {
                    nextPick = pick;
                    break;
                }
            }

            if (nextPick === -1) {
                setBudgetError("This team has no available roster spots.");
                return;
            }

            // Check if team has enough budget - VALIDATE BEFORE CALLING selectPlayerForTeam
            const currentBudget = teamsStore.teamBudgets.get(team) || 0;
            if (cost > currentBudget) {
                setBudgetError(`Insufficient budget! ${team} only has $${currentBudget} remaining.`);
                return;
            }

            // Calculate remaining roster spots after this pick
            const remainingSpots = 6 - Object.values(teamPicks).filter(Boolean).length;
            const minReserve = remainingSpots - 1; // -1 because this pick will fill one spot
            const budgetAfterPick = currentBudget - cost;

            if (budgetAfterPick < minReserve) {
                setBudgetError(`Insufficient budget. Only $${currentBudget} remaining. Must keep at least $${minReserve} to fill remaining ${minReserve} roster spot${minReserve !== 1 ? 's' : ''}.`);
                return;
            }

            // Attempt to select the player for the team
            const success = await playersStore.selectPlayerForTeam(team, nextPick, playerForModal, cost);

            if (success) {
                // Success - close modal properly using the close handler
                handleModalClose();
                setSelectedPlayer(null); // Clear the auction player
            }
        } catch (err) {
            // Show error in the modal
            setBudgetError(err instanceof Error ? err.message : "Failed to save draft pick");
            console.error("Error saving draft pick:", err);
        }
    }, [canEdit, playerForModal, playersStore, draftPicks, teamsStore.teamBudgets, setSelectedPlayer, handleModalClose]);

    // Debounced server-side search, then keep players at least one team can still pick
    const search = usePlayerSearch(searchTerm, isOpen);
    const filteredPlayers = excludeDrafted(search.results).filter((player) =>
        teams.some((team) => DraftManager.filterPlayers([player], team, draftPicks, "").length > 0)
    );

    const dropdownContent = (
        <div
            id="dropdown-selected-player"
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
                    onClick={handleRemovePick}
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
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full rounded border px-2 py-1 text-sm"
                />
            </div>
            <div className="max-h-60 overflow-y-auto">
                <PlayerSearchResults search={search} players={filteredPlayers} onSelect={handlePlayerSelect} />
            </div>
        </div>
    );

    // Handle button click with permission check
    const handleButtonClick = () => {
        if (canEdit) {
            setIsOpen(!isOpen);
        }
    };

    return (
        <>
            <Table className="w-auto rounded-lg border-0 bg-white shadow-xl">
                <Table.Head>
                    <Table.HeadCell className="bg-gray-200 p-2 text-center text-sm">
                        Player For Auction
                    </Table.HeadCell>
                </Table.Head>
                <Table.Body>
                    <Table.Row>
                        <Table.Cell className="p-1">
                            <div className="relative">
                                <Button
                                    ref={buttonRef}
                                    onClick={handleButtonClick}
                                    color={
                                        selectedPlayer
                                            ? positionColors[selectedPlayer.position]
                                            : "gray"
                                    }
                                    className={`w-48 justify-start text-sm ${!canEdit ? 'disabled:cursor-not-allowed disabled:opacity-100' : ''}`}
                                    disabled={!canEdit} // Disable the button if the user doesn't have permission
                                >
                                    {selectedPlayer?.name || "Select Player"}
                                </Button>
                                {isOpen &&
                                    dropdownPosition &&
                                    isMounted &&
                                    canEdit && // Only render the dropdown if the user has permission
                                    createPortal(
                                        dropdownContent,
                                        document.body,
                                        "dropdown-portal-selected-player"
                                    )}
                            </div>
                        </Table.Cell>
                    </Table.Row>
                </Table.Body>
            </Table>

            {/* Auction Player Modal */}
            <AuctionPlayerModal
                key={playerForModal?.id || 'no-player'}
                isOpen={isModalOpen}
                onClose={handleModalClose}
                player={playerForModal}
                teams={teams}
                draftPicks={draftPicks}
                teamBudgets={teamsStore.teamBudgets}
                onConfirm={handleModalConfirm}
                budgetError={budgetError}
            />
        </>
    );
});

export default SelectedPlayerTable;