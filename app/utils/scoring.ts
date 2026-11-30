// Pure fantasy scoring helpers shared by the browser (score modal, auto-fill),
// the recalculate API route and the live score poller (issue #13).
// No network or database access here: callers pass in a rule lookup.

import type { ScoreForm } from "../types";
import type { PlayerStats } from "../services/espnStatsService";

/** Returns the point value (or divisor) for a scoring rule, e.g. ("QB", "passingTouchdown"). */
export type RuleLookup = (position: string, category: string) => number;

// Safely parse a whole number from a form field
export const parseNum = (val: string | number | undefined | null): number =>
    parseInt(String(val ?? "0"), 10) || 0;

// "1 point per N yards": a missing or zero divisor scores nothing instead of NaN/Infinity.
const per = (value: number, divisor: number, round: (n: number) => number): number =>
    divisor > 0 ? round(value / divisor) : 0;

/** Calculate a player's fantasy points for one round from their score form. */
export function computeScore(position: string, form: ScoreForm, getRule: RuleLookup): number {
    let score = 0;

    switch (position) {
        case "QB":
            score += parseNum(form.touchdowns) * getRule("QB", "passingTouchdown");
            score += per(parseNum(form.yards), getRule("QB", "passingYardDivisor"), Math.round);
            score += parseNum(form.interceptions) * getRule("QB", "interception");
            score += per(parseNum(form.completions), getRule("QB", "completionDivisor"), Math.round);
            score += parseNum(form.rushingTouchdowns) * getRule("QB", "rushingTouchdown");
            // No penalty for negative rushing yards
            score += Math.max(0, per(parseNum(form.rushingYards), getRule("QB", "rushingYardDivisor"), Math.floor));
            score += per(parseNum(form.rushingAttempts), getRule("QB", "rushingAttemptDivisor"), Math.floor);
            score += parseNum(form.twoPointConversions) * getRule("QB", "twoPtConversion");
            score += parseNum(form.fumblesLost) * getRule("QB", "fumbleLost");
            break;

        case "RB":
            score += parseNum(form.touchdowns) * getRule("RB", "rushingTouchdown");
            score += Math.max(0, per(parseNum(form.rushingYards), getRule("RB", "rushingYardDivisor"), Math.floor));
            score += per(parseNum(form.rushingAttempts), getRule("RB", "rushingAttemptDivisor"), Math.floor);
            score += parseNum(form.receivingTouchdowns) * getRule("RB", "receivingTouchdown");
            score += Math.max(0, per(parseNum(form.receivingYards), getRule("RB", "receivingYardDivisor"), Math.floor));
            score += parseNum(form.receptions) * getRule("RB", "reception");
            score += parseNum(form.fumblesLost) * getRule("RB", "fumbleLost");
            score += parseNum(form.passingTouchdowns) * getRule("RB", "passingTouchdown");
            score += parseNum(form.twoPointConversions) * getRule("RB", "twoPtConversion");
            break;

        case "WR":
        case "TE":
            score += parseNum(form.touchdowns) * getRule(position, "receivingTouchdown");
            score += Math.max(0, per(parseNum(form.receivingYards), getRule(position, "receivingYardDivisor"), Math.floor));
            score += parseNum(form.receptions) * getRule(position, "reception");
            score += parseNum(form.rushingTouchdowns) * getRule(position, "rushingTouchdown");
            score += Math.max(0, per(parseNum(form.rushingYards), getRule(position, "rushingYardDivisor"), Math.floor));
            score += per(parseNum(form.rushingAttempts), getRule(position, "rushingAttemptDivisor"), Math.floor);
            score += parseNum(form.fumblesLost) * getRule(position, "fumbleLost");
            score += parseNum(form.passingTouchdowns) * getRule(position, "passingTouchdown");
            score += parseNum(form.twoPointConversions) * getRule(position, "twoPtConversion");
            break;

        case "K":
            score += parseNum(form.pat) * getRule("K", "pat");
            score += parseNum(form.fgMisses) * getRule("K", "fgMiss");
            (form.fgYardages || []).forEach((yardage) => {
                const yards = parseNum(yardage);
                if (yards >= 60) score += getRule("K", "fg60plus");
                else if (yards >= 50) score += getRule("K", "fg50to59");
                else if (yards >= 40) score += getRule("K", "fg40to49");
                else if (yards >= 0) score += getRule("K", "fg0to39");
            });
            break;

        default:
            break;
    }

    return score;
}

/**
 * Turn ESPN box-score stats into the score form fields for a position.
 * Missing stats become "0". ESPN has no passing TDs for non-QBs or 2-pt conversions,
 * so those come from `keep` (a previously saved form) when given, else "0".
 */
export function statsToScoreForm(position: string, stats: PlayerStats, keep?: ScoreForm): ScoreForm {
    const s = (value: number | undefined) => (value ?? 0).toString();
    const kept = (field: keyof ScoreForm) => (keep?.[field] as string | undefined) || "0";

    switch (position) {
        case "QB":
            return {
                touchdowns: s(stats.touchdowns),
                yards: s(stats.yards),
                interceptions: s(stats.interceptions),
                completions: s(stats.completions),
                rushingTouchdowns: s(stats.rushingTouchdowns),
                rushingYards: s(stats.rushingYards),
                rushingAttempts: s(stats.rushingAttempts),
                twoPointConversions: kept("twoPointConversions"),
                fumblesLost: s(stats.fumblesLost),
            };
        case "RB":
            return {
                touchdowns: s(stats.touchdowns),
                rushingYards: s(stats.rushingYards),
                rushingAttempts: s(stats.rushingAttempts),
                receivingTouchdowns: s(stats.receivingTouchdowns),
                receivingYards: s(stats.receivingYards),
                receptions: s(stats.receptions),
                fumblesLost: s(stats.fumblesLost),
                passingTouchdowns: kept("passingTouchdowns"),
                twoPointConversions: kept("twoPointConversions"),
            };
        case "WR":
        case "TE":
            return {
                touchdowns: s(stats.touchdowns),
                receivingYards: s(stats.receivingYards),
                receptions: s(stats.receptions),
                rushingTouchdowns: s(stats.rushingTouchdowns),
                rushingYards: s(stats.rushingYards),
                rushingAttempts: s(stats.rushingAttempts),
                fumblesLost: s(stats.fumblesLost),
                passingTouchdowns: kept("passingTouchdowns"),
                twoPointConversions: kept("twoPointConversions"),
            };
        case "K":
            return {
                pat: s(stats.pat),
                fg: s(stats.fg),
                fgMisses: s(stats.fgMisses),
                fgYardages: (stats.fgYardages || []).map((y) => y.toString()),
            };
        default:
            return {};
    }
}
