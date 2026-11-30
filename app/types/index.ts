export const PLAYER_POSITIONS = ["QB", "RB", "WR", "TE", "K"] as const;
export type PlayerPosition = (typeof PLAYER_POSITIONS)[number];

// Server-side player search returns nothing until this many characters are typed.
export const MIN_PLAYER_SEARCH_LENGTH = 3;

export type Player = {
  id: number;
  name: string;
  position: PlayerPosition;
  teamName?: string; // Full NFL team name, e.g. "Buffalo Bills"
  team?: string; // NFL team abbreviation, e.g. "BUF"
  espnId?: string | null; // ESPN athlete ID from the Sleeper sync
  injuryStatus?: string;
  cost?: number;
};

export interface TeamWithBudget {
  id: number;
  name: string;
  budget: number;
  originalBudget: number;
}

export type Team = string;

export type DraftPicks = {
  [team: string]: {
    [pick: number]: Player | null;
  };
};

export type DraftPickWithRelations = {
  id: number;
  teamId: number;
  team: { id: number; name: string; budget: number };
  playerId: number | null;
  player: Player | null;
  round: number;
  cost: number | null;
};

export type DraftPickRequest = {
  teamName: string;
  round: number;
  playerId: number | null;
  cost?: number | null;
};

// Additional interfaces for the budget modal
export interface BudgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: Player | null;
  team: string;
  onConfirm: (cost: number) => void;
  budgetError?: string; // Added budgetError property
}

// Rest of the file remains the same
export interface ExtendedPlayer extends Player {
  score?: number;
  scoreData?: ScoreForm;
  isDisabled?: boolean; // Track disabled status
  statusReason?: "eliminated" | "notPlaying" | "injured" | null; // Track the reason player is disabled
  currentRound?: string; // Track which playoff round this score is for
  backupPlayerId?: number; // ID of backup QB (only for QB position)
  backupPlayerName?: string; // Name of backup QB for display
  manualOverride?: boolean; // Score is locked: live auto-updates won't change it
  autoUpdatedAt?: string; // When live auto-updates last changed this score (ISO)
}

export interface ScoreForm {
  touchdowns?: string;
  yards?: string;
  interceptions?: string;
  completions?: string;
  rushingTouchdowns?: string;
  rushingYards?: string;
  rushingAttempts?: string;
  receivingTouchdowns?: string;
  receivingYards?: string;
  receptions?: string;
  fumblesLost?: string;
  passingTouchdowns?: string;
  twoPointConversions?: string;
  pat?: string;
  fgMisses?: string;
  fg?: string;
  fgYardages?: string[];
}

// New type to store player scores by playoff round
export interface PlayerScoresByRound {
  [round: string]: { [playerName: string]: ExtendedPlayer };
}

// Interface for form validation errors
export interface FormErrors {
  [key: string]: boolean;
}

// Props interfaces for components
export interface TeamsViewProps {
  teams: Team[];
  draftPicks: DraftPicks;
  isDraftFinished: boolean;
  playerScores?: PlayerScoresByRound;
  setPlayerScores?: React.Dispatch<React.SetStateAction<PlayerScoresByRound>>;
  initialActiveRound?: string;  // For initial active round
  onRoundChange?: (round: string) => void;  // For round change callback
}

export interface TeamCardProps {
  team: Team;
  draftPicks: DraftPicks;
  playerScores: { [key: string]: ExtendedPlayer };
  onEditScore: (player: ExtendedPlayer) => void;
  onTogglePlayerDisabled: (player: ExtendedPlayer, isClearScores?: boolean) => void;
  round?: string; // Optional property to indicate which playoff round is being displayed
  ranking?: number; // Optional property to indicate team ranking for medal display
}

export interface ScoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: ExtendedPlayer | null;
  scoreForm: ScoreForm;
  formErrors: FormErrors;
  submitAttempted: boolean;
  fgCount: number;
  onInputChange: (field: keyof ScoreForm, value: string) => void;
  onFgCountChange: (value: string) => void;
  onFgYardageChange: (index: number, value: string) => void;
  onSubmit: () => Promise<void>;
  lockScore: boolean;
  onLockScoreChange: (locked: boolean) => void;
  /** Called after the modal's ESPN auto-fill fills the form */
  onAutoFilled: () => void;
}

// Props for the Scores tab
export interface ScoresTabProps {
  teams: Team[];
  draftPicks: DraftPicks;
  playerScores: PlayerScoresByRound;
}

export interface PlayerScoreRequest {
  playerId: number;
  round: string;
  isDisabled: boolean;
  statusReason: "eliminated" | "notPlaying" | "injured" | null;
  score: number;
  scoreData?: any;
  backupPlayerId?: number;
  backupPlayerName?: string;
}

export interface BulkPlayerScoreRequest {
  playerScores: PlayerScoreRequest[];
}

export interface PlayerScoreResponse {
  id: number;
  playerId: number;
  round: string;
  isDisabled: boolean;
  statusReason: string | null;
  score: number;
  scoreData: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerScoresByRoundResponse {
  [round: string]: {
    [playerName: string]: ExtendedPlayer;
  };
}