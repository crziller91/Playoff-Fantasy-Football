import { PLAYOFF_ROUNDS } from "@/app/constants/playoffs";

// Basic shape checks for the /api/player-scores routes, so a bad request gets a
// clear 400 instead of saving junk the scores screen can't display.

const STATUS_REASONS = ["eliminated", "notPlaying", "injured"];
const MAX_SCORE_DATA_BYTES = 20_000;
const MAX_NAME_LENGTH = 100;

export const MAX_BULK_SCORES = 2000;

const isPositiveInt = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
const isOptional = (value: unknown) => value === undefined || value === null;

/** Checks the fields that identify a score row. Returns an error message or null. */
export function checkScoreKey(data: { playerId?: unknown; round?: unknown }): string | null {
  if (!isPositiveInt(data.playerId)) return "playerId must be a player's id";
  if (typeof data.round !== "string" || !PLAYOFF_ROUNDS.includes(data.round)) {
    return `round must be one of: ${PLAYOFF_ROUNDS.join(", ")}`;
  }
  return null;
}

/** Checks one score to save. Returns an error message or null. */
export function checkScoreInput(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return "Each score must be an object";
  const score = data as Record<string, unknown>;

  const keyError = checkScoreKey(score);
  if (keyError) return keyError;

  if (score.isDisabled !== undefined && typeof score.isDisabled !== "boolean") {
    return "isDisabled must be true or false";
  }
  if (!isOptional(score.statusReason) && !STATUS_REASONS.includes(score.statusReason as string)) {
    return `statusReason must be one of: ${STATUS_REASONS.join(", ")}`;
  }
  if (score.score !== undefined && !Number.isInteger(score.score)) {
    return "score must be a whole number";
  }
  if (!isOptional(score.scoreData)) {
    if (typeof score.scoreData !== "object" || Array.isArray(score.scoreData)) {
      return "scoreData must be an object";
    }
    if (JSON.stringify(score.scoreData).length > MAX_SCORE_DATA_BYTES) return "scoreData is too large";
  }
  if (!isOptional(score.backupPlayerId) && !isPositiveInt(score.backupPlayerId)) {
    return "backupPlayerId must be a player's id";
  }
  if (
    !isOptional(score.backupPlayerName) &&
    (typeof score.backupPlayerName !== "string" || score.backupPlayerName.length > MAX_NAME_LENGTH)
  ) {
    return `backupPlayerName must be text of at most ${MAX_NAME_LENGTH} characters`;
  }
  if (score.manualOverride !== undefined && typeof score.manualOverride !== "boolean") {
    return "manualOverride must be true or false";
  }
  return null;
}
