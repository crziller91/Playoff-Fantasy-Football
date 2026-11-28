// NFL team abbreviations (as used by Sleeper) mapped to full team names
// (as stored in Player.teamName).
export const NFL_TEAMS: Record<string, string> = {
  ARI: "Arizona Cardinals",
  ATL: "Atlanta Falcons",
  BAL: "Baltimore Ravens",
  BUF: "Buffalo Bills",
  CAR: "Carolina Panthers",
  CHI: "Chicago Bears",
  CIN: "Cincinnati Bengals",
  CLE: "Cleveland Browns",
  DAL: "Dallas Cowboys",
  DEN: "Denver Broncos",
  DET: "Detroit Lions",
  GB: "Green Bay Packers",
  HOU: "Houston Texans",
  IND: "Indianapolis Colts",
  JAX: "Jacksonville Jaguars",
  KC: "Kansas City Chiefs",
  LV: "Las Vegas Raiders",
  LAC: "Los Angeles Chargers",
  LAR: "Los Angeles Rams",
  MIA: "Miami Dolphins",
  MIN: "Minnesota Vikings",
  NE: "New England Patriots",
  NO: "New Orleans Saints",
  NYG: "New York Giants",
  NYJ: "New York Jets",
  PHI: "Philadelphia Eagles",
  PIT: "Pittsburgh Steelers",
  SF: "San Francisco 49ers",
  SEA: "Seattle Seahawks",
  TB: "Tampa Bay Buccaneers",
  TEN: "Tennessee Titans",
  WAS: "Washington Commanders",
};

const TEAM_ABBREVIATIONS: Record<string, string> = Object.fromEntries(
  Object.entries(NFL_TEAMS).map(([abbr, name]) => [name, abbr]),
);

export const getTeamAbbreviation = (teamName: string): string =>
  TEAM_ABBREVIATIONS[teamName] || teamName;

export const getTeamName = (abbreviation: string): string =>
  NFL_TEAMS[abbreviation] || abbreviation;

// Display name for a team defense, e.g. "Buffalo Bills D/ST"
export const defenseName = (abbreviation: string): string =>
  `${getTeamName(abbreviation)} D/ST`;
