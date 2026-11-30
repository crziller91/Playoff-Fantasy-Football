import { ExtendedPlayer, ScoreForm, FormErrors } from "../types/index";
import { fetchScoringRules, DEFAULT_SCORING_RULES } from "../services/scoringRulesService";
import { computeScore, parseNum } from "./scoring";

export { parseNum };

// Calculate score based on player position, using the current scoring rules
export const calculatePlayerScore = async (player: ExtendedPlayer, form: ScoreForm): Promise<number> => {
    const rules = await fetchScoringRules();
    return computeScore(
        player.position,
        form,
        (position, category) =>
            rules[position]?.[category] ?? DEFAULT_SCORING_RULES[position]?.[category] ?? 0
    );
};

// Rest of the file remains the same

// Get team picks in a specific order by position
export const getOrderedTeamPicks = (team: string, draftPicks: any) => {
    const positionOrder = ["QB", "RB", "WR", "TE", "K"];
    const teamPicks = Object.entries(draftPicks[team] || {})
        .filter(([_, player]) => player !== null)
        .map(([pick, player]) => ({ pick: Number(pick), player: player as ExtendedPlayer }));

    return teamPicks.sort((a, b) => {
        const posA = positionOrder.indexOf(a.player.position);
        const posB = positionOrder.indexOf(b.player.position);
        if (posA !== posB) return posA - posB;
        return a.pick - b.pick;
    });
};

// Calculate total team score
export const getTeamScore = (team: string, draftPicks: any, playerScores: { [key: string]: ExtendedPlayer }): number => {
    return getOrderedTeamPicks(team, draftPicks).reduce((total, { player }) => {
        // Skip disabled players when calculating team score
        if (playerScores[player.name]?.isDisabled) {
            return total;
        }
        return total + (playerScores[player.name]?.score || 0);
    }, 0);
};

// Validate if input is a valid whole number (including negative numbers)
export const isValidWholeNumber = (value: string | undefined): boolean => {
    if (value === undefined || value === "") return false;
    return /^-?\d+$/.test(value);
};

// Validate form fields based on player position
export const validateForm = (selectedPlayer: ExtendedPlayer | null, scoreForm: ScoreForm, fgCount: number): FormErrors => {
    if (!selectedPlayer) return {};

    const errors: FormErrors = {};

    const validateField = (field: keyof ScoreForm) => {
        // Skip array fields which should be handled separately
        if (field === "fgYardages") return;

        const value = scoreForm[field];
        if (!isValidWholeNumber(value as string | undefined)) {
            errors[field] = true;
        }
    };

    // Validate fields based on player position
    switch (selectedPlayer.position) {
        case "QB":
            validateField("touchdowns");
            validateField("yards");
            validateField("interceptions");
            validateField("completions");
            validateField("rushingTouchdowns");
            validateField("rushingYards");
            validateField("rushingAttempts");
            validateField("twoPointConversions");
            validateField("fumblesLost");
            break;
        case "RB":
            validateField("touchdowns");
            validateField("rushingYards");
            validateField("rushingAttempts");
            validateField("receivingTouchdowns");
            validateField("receivingYards");
            validateField("receptions");
            validateField("fumblesLost");
            validateField("passingTouchdowns");
            validateField("twoPointConversions");
            break;
        case "WR":
        case "TE":
            validateField("touchdowns");
            validateField("receivingYards");
            validateField("receptions");
            validateField("rushingTouchdowns");
            validateField("rushingYards");
            validateField("rushingAttempts");
            validateField("fumblesLost");
            validateField("passingTouchdowns");
            validateField("twoPointConversions");
            break;
        case "K":
            validateField("pat");
            validateField("fgMisses");
            validateField("fg");
            // Validate each field goal yardage if there are any
            if (fgCount > 0) {
                if (!scoreForm.fgYardages || scoreForm.fgYardages.length !== fgCount) {
                    errors["fgYardages"] = true;
                } else {
                    scoreForm.fgYardages.forEach((yardage, index) => {
                        if (!isValidWholeNumber(yardage)) {
                            errors[`fgYardage${index}`] = true;
                        }
                    });
                }
            }
            break;
        default:
            break;
    }

    return errors;
};