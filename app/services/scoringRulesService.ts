// Service for fetching and caching scoring rules

// Store scoring rules by position and category for fast lookup
type ScoringRulesMap = {
    [position: string]: {
        [category: string]: number;
    };
};

// Default values in case the database is unavailable
export const DEFAULT_SCORING_RULES: ScoringRulesMap = {
    QB: {
        passingTouchdown: 4,
        passingYardDivisor: 25,
        twoPtConversion: 2,
        interception: -2,
        completionDivisor: 10
    },
    RB: {
        rushingTouchdown: 6,
        rushingYardDivisor: 10,
        rushingAttemptDivisor: 5,
        passingTouchdown: 4,
        twoPtConversion: 2
    },
    WR: {
        receivingTouchdown: 6,
        receivingYardDivisor: 10,
        reception: 1,
        passingTouchdown: 4,
        twoPtConversion: 2
    },
    TE: {
        receivingTouchdown: 6,
        receivingYardDivisor: 10,
        reception: 1,
        passingTouchdown: 4,
        twoPtConversion: 2
    },
    K: {
        pat: 1,
        fgMiss: -1,
        fg0to39: 3,
        fg40to49: 4,
        fg50to59: 5,
        fg60plus: 6
    }
};

// Internal cache of scoring rules - will be populated from the database
let scoringRulesCache: ScoringRulesMap | null = null;
let lastFetchTime: number = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes in milliseconds

// Function to fetch scoring rules from the API
export const fetchScoringRules = async (): Promise<ScoringRulesMap> => {
    try {
        // Determine if we're in a server or client environment
        const isServer = typeof window === 'undefined';
        // Use absolute URL in server environment
        const baseUrl = isServer
            ? process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'
            : '';

        // Add timestamp to avoid cache
        const timestamp = Date.now();
        // Fetch fresh rules from the API with proper URL and cache busting
        console.log(`Fetching scoring rules at ${timestamp}`);
        const response = await fetch(`${baseUrl}/api/scoring-rules?nocache=${timestamp}`);

        if (!response.ok) {
            console.error(`Failed to fetch scoring rules: ${response.status}`);
            throw new Error(`Failed to fetch scoring rules: ${response.status}`);
        }

        const rulesArray = await response.json();
        console.log(`Received ${rulesArray.length} scoring rules`);

        // Convert the array to our map format
        const rulesMap: ScoringRulesMap = {};

        rulesArray.forEach((rule: any) => {
            if (!rulesMap[rule.position]) {
                rulesMap[rule.position] = {};
            }
            rulesMap[rule.position][rule.category] = rule.value;
            console.log(`Rule: ${rule.position}.${rule.category} = ${rule.value}`);
        });

        // Clear cache
        scoringRulesCache = null;
        lastFetchTime = 0;

        // Update cache with fresh data
        scoringRulesCache = rulesMap;
        lastFetchTime = Date.now();

        return rulesMap;
    } catch (error) {
        console.error('Error fetching scoring rules:', error);
        // Return default values as fallback
        return DEFAULT_SCORING_RULES;
    }
};

// Function to get a specific rule value - always get fresh rules
export const getScoringRule = async (position: string, category: string): Promise<number> => {
    // Always fetch fresh rules instead of using cache
    const rules = await fetchScoringRules();

    if (rules[position] && rules[position][category] !== undefined) {
        return rules[position][category];
    }

    // Fallback to default
    return DEFAULT_SCORING_RULES[position]?.[category] ?? 0;
};

// Function to get all rules for a position
export const getPositionScoringRules = async (position: string): Promise<{ [category: string]: number } | null> => {
    const rules = await fetchScoringRules();
    return rules[position] || DEFAULT_SCORING_RULES[position] || null;
};

// Direct database query version for server-side use (avoids HTTP calls)
// Import prisma at the top of files that need this
export const getScoringRuleFromDB = async (prisma: any, position: string, category: string): Promise<number> => {
    try {
        const rule = await prisma.scoringRule.findUnique({
            where: {
                position_category: {
                    position,
                    category,
                },
            },
        });

        if (rule) {
            return rule.value;
        }

        // Fallback to default
        return DEFAULT_SCORING_RULES[position]?.[category] ?? 0;
    } catch (error) {
        console.error(`Error fetching scoring rule from DB for ${position}.${category}:`, error);
        return DEFAULT_SCORING_RULES[position]?.[category] ?? 0;
    }
};