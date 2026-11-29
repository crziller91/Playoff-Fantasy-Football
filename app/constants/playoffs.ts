import espnPlayoffWeeks from "./espnPlayoffWeeks.json";

// Define the playoff rounds in order
export const PLAYOFF_ROUNDS = ["Wild Card", "Divisional", "Conference", "Superbowl"];

// App round -> ESPN postseason week (seasontype=3). Week 4 is the Pro Bowl and is skipped.
// Kept in JSON so websocket-server.js can `require` the same map.
export const ESPN_POSTSEASON_WEEK: Record<string, number> = espnPlayoffWeeks;

// ESPN's season year is the year the season started: playoff games played in
// January/February belong to the previous calendar year's season.
export function getNflSeasonYear(date: Date = new Date()): number {
    return date.getMonth() <= 6 ? date.getFullYear() - 1 : date.getFullYear();
}

// Number of NFL teams that make the playoffs (7 per conference).
export const PLAYOFF_TEAM_COUNT = 14;
