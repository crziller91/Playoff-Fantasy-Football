import { observer } from "mobx-react-lite";
import { Alert, Button } from "flowbite-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HiExclamation } from "react-icons/hi";
import { PLAYOFF_TEAM_COUNT } from "../../constants/playoffs";
import { useStore } from "../../stores/StoreContext";
import DraftTable from "./DraftTable";
import PositionLegend from "./PositionLegend";
import AvailablePlayers from "./AvailablePlayers";
import SelectedPlayerTable from "../players/SelectedPlayerTable";
import { usePermissions } from "../../hooks/usePermissions"; // Import the permission hook
import { useSession } from "next-auth/react"; // Import useSession

interface DraftDashboardProps {
    isDraftComplete: boolean;
}

const DraftDashboard = observer(({ isDraftComplete }: DraftDashboardProps) => {
    const { draftStore } = useStore();
    const { canEditScores, isAdmin } = usePermissions(); // Get permissions
    const { status } = useSession(); // Get auth status

    // User can edit if they have edit scores permission or admin rights
    const canEdit = isAdmin;

    // Number of playoff teams an admin has picked (null until loaded).
    const [playoffTeamCount, setPlayoffTeamCount] = useState<number | null>(null);
    useEffect(() => {
        if (draftStore.isDraftFinished || !canEdit) return;
        let cancelled = false;
        fetch("/api/playoff-teams")
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (!cancelled && Array.isArray(data?.teams)) setPlayoffTeamCount(data.teams.length);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [draftStore.isDraftFinished, canEdit]);

    return (
        <>
            {canEdit && !draftStore.isDraftFinished && playoffTeamCount !== null &&
                playoffTeamCount !== PLAYOFF_TEAM_COUNT && (
                <Alert color="warning" icon={HiExclamation} className="mb-4">
                    {playoffTeamCount === 0
                        ? "No playoff teams are selected, so players from every NFL team can be drafted."
                        : `${playoffTeamCount} playoff team${playoffTeamCount === 1 ? " is" : "s are"} selected (expected ${PLAYOFF_TEAM_COUNT}). Only players on selected teams can be drafted.`}{" "}
                    <Link href="/admin/dashboard" className="font-medium underline">
                        Choose playoff teams
                    </Link>
                </Alert>
            )}
            <div className="mb-4">
                <DraftTable />
            </div>

            <div className="flex max-w-full flex-col gap-4 lg:flex-row">
                {/* Only show these components if not finished and user has edit permissions */}
                {!draftStore.isDraftFinished && (
                    <>
                        {/* Only show SelectedPlayerTable to admins */}
                        {canEdit && (
                            <div className="w-full min-w-[200px] lg:w-fit">
                                <SelectedPlayerTable />
                            </div>
                        )}
                        <div className="w-full min-w-0 lg:flex-1">
                            <AvailablePlayers />
                        </div>
                    </>
                )}
                <div className="shrink-0 lg:w-auto">
                    <PositionLegend />
                </div>
            </div>

            {/* Only show finish draft button to users with edit permissions */}
            {isDraftComplete && !draftStore.isDraftFinished && canEdit && (
                <div className="mt-4 flex justify-center">
                    <Button color="success" onClick={draftStore.finishDraft}>
                        Finish Draft
                    </Button>
                </div>
            )}
        </>
    );
});

export default DraftDashboard;