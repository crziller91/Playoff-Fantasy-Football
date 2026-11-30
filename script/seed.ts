import prisma from '../lib/prisma'
import { syncPlayers } from '../lib/playerSync'

// Players are no longer hard-coded: they come from the Sleeper API via
// lib/playerSync.ts (the same code behind POST /api/players/sync).

const teamNames = [
    "Alan",
    "Peter",
    "JT",
    "Christian",
    "Connor",
    "Joe",
    "Victor",
    "Rohan",
    "Chris",
    "Vince",
    "Luis",
    "Hunter & Julie",
    "Victoria"
]

async function seedDatabase() {
    console.log("Start seeding...");

    try {
        // Clean existing data
        console.log("Cleaning existing data...");
        await prisma.draftPick.deleteMany();
        await prisma.player.deleteMany();
        await prisma.team.deleteMany();
        await prisma.draftStatus.deleteMany();

        // Seed active non-defense players from Sleeper
        console.log("Syncing players from Sleeper...");
        const result = await syncPlayers();
        console.log(`Synced ${result.eligible} players`, result.byPosition);

        // Seed teams with budget
        console.log(`Creating ${teamNames.length} teams...`);
        await prisma.team.createMany({
            data: teamNames.map((name) => ({
                name,
                budget: 100 // Initialize each team with a budget of $100
            })),
        });
        console.log(`Created ${teamNames.length} teams with $100 budget each`);

        // Initialize draft status
        console.log("Initializing draft status...");
        await prisma.draftStatus.create({
            data: {
                isDraftFinished: false
            }
        });
        console.log("Draft status initialized");

        console.log("Seeding finished.");
    } catch (error) {
        console.error("Error during seeding:", error);
        throw error;
    } finally {
        await prisma.$disconnect();
    }
}

seedDatabase().catch(async (e) => {
    console.error("Seeding failed:", e);
    await prisma.$disconnect();
    process.exit(1);
});
