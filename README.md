# Playoff Fantasy Football

A fantasy football draft board application for the NFL playoffs.

**Live Application:** [https://playoff-fantasy-football.vercel.app/](https://playoff-fantasy-football.vercel.app/)

## How It Works

Playoff Fantasy Football is a unique fantasy football experience focused exclusively on the NFL playoffs. Here's how the application works:

### Draft Phase
- **Team Setup**: Multiple teams compete in a draft with a budget of $200 each
- **Snake Draft**: Teams take turns drafting NFL players in a snake draft format
- **Budget Management**: Each pick costs money, and teams must manage their budget wisely
- **Player Selection**: Search every active NFL player (QB, RB, WR, TE, K), synced daily from the Sleeper API
- **Real-time Updates**: Live draft board updates using WebSocket connections so all participants see picks as they happen

### Scoring Phase
- **Playoff Rounds**: Scores are tracked across all playoff rounds (Wild Card, Divisional, Conference Championship, Super Bowl)
- **Live Scoring**: During playoff games, drafted players' scores update from ESPN about once a minute, and every open browser refreshes on its own (see [Live score updates](#live-score-updates))
- **Auto-fill**: One click fills a player's stats for a round from ESPN
- **Scoring Rules**: Customizable scoring rules based on position and stat categories (passing yards, touchdowns, etc.)
- **Player Status Tracking**: Players are automatically disabled when their teams are eliminated from the playoffs
- **Manual Overrides**: Scores can always be entered or fixed by hand. A hand-entered score is locked (🔒) so live updates never overwrite it

### Features
- **Authentication**: Secure user authentication with NextAuth.js
- **Role-based Permissions**: Admin users can manage scores and permissions
- **Live Draft Board**: Visual representation of all team picks and remaining budget
- **Player Search**: Search for players using ESPN's database
- **Score Management**: Track and update player scores throughout the playoffs
- **Responsive Design**: Works on desktop and mobile devices

## Database Setup

This application uses PostgreSQL (configured for Neon). Update your `.env` with a `DATABASE_URL` for your Postgres database. Example values are included in `.env.example`.

Quick setup steps:

1. Install dependencies:

   ```bash
   npm install
   ```

2. Generate the Prisma client (this will also run automatically during build/postinstall):

   ```bash
   npm run prisma:generate
   ```

3. Apply migrations (for local dev):

   ```bash
   npx prisma migrate dev --name init
   ```

4. Seed the database:

   ```bash
   npm run prisma:seed
   ```

## Running the Application

### Development Mode

Start the development server:

```bash
npm run dev
```

For development with WebSocket support (for live draft updates):

```bash
npm run dev:all
```

This runs both the Next.js dev server and the WebSocket server concurrently. Both read `SOCKET_SECRET` from `.env.development.local` (see below).

### Real-time updates and `SOCKET_SECRET`

Anyone can open the app and receive live draft and score updates without an account. Only signed-in admins and score editors can **send** them: the app gives them a short-lived signed pass (`GET /api/socket-token`), and the WebSocket server ignores messages from anyone without a valid one.

Generate a secret (`openssl rand -hex 32`) and set the same `SOCKET_SECRET` on **both** Vercel and Render, and in `.env.development.local` for local development. Without it, viewers still get updates but nobody can send them.

Open [http://localhost:3000](http://localhost:3000) in your browser to see the application.

### Production Build

```bash
npm run build
npm start
```

## Live score updates

The WebSocket server (`websocket-server.js`, on Render) runs a scheduler (`live-score-scheduler.js`) that calls the app's `POST /api/live-scores/sync`. That route reads ESPN's free scoreboard and box scores, scores the drafted players and saves the results. The scheduler then tells every open browser to reload scores.

- It only runs from Jan 1 to Feb 20, and sleeps until the next kickoff when no game is live.
- It polls every 60 s while a game is in progress, does a final pass when a game ends, and does a stat-correction pass the next morning.
- It never changes a locked score, or a player marked not playing or eliminated.
- Admins can switch it off or run **Update now** from the admin dashboard.

Setup:

1. Generate a secret (`openssl rand -hex 32`) and set `LIVE_SCORES_SECRET` on **both** Vercel and Render.
2. On Render, set `LIVE_SCORES_APP_URL` to the Vercel app URL.
3. On GitHub, add a repository variable `SOCKET_SERVER_URL` (the Render URL). The `Live scores wake-up ping` workflow then keeps the free Render server awake on playoff game days.

**Rehearsing on a regular-season Sunday (test mode).** Run everything locally against the dev database, with regular-season week `N` standing in for the Wild Card round. Never set these on Vercel or Render.

```bash
LIVE_SCORES_SECRET=localtest LIVE_SCORES_TEST_WEEK=N npm run dev
```

```bash
LIVE_SCORES_SECRET=localtest LIVE_SCORES_APP_URL=http://localhost:3000 LIVE_SCORES_ALWAYS=1 ALLOWED_ORIGINS=http://localhost:3000 npm run socket
```

Draft a few players who are playing that day into the dev database, mark the draft finished, and leave the Scores tab open. It should update on its own while games are live.

To check the scoring against a finished game before the playoffs:

```bash
npx tsx scripts/replay-live-scores.ts --event 401772979
```

```bash
./scripts/dev-db.sh npx tsx scripts/replay-live-scores.ts --db --season 2025 --round "Wild Card"
```

## Tech Stack

- **Framework**: [Next.js 14](https://nextjs.org/) (App Router)
- **Database**: PostgreSQL with [Prisma ORM](https://www.prisma.io/)
- **Authentication**: [NextAuth.js](https://next-auth.js.org/)
- **Real-time Communication**: Socket.io
- **UI Components**: [Flowbite React](https://flowbite-react.com/)
- **Styling**: Tailwind CSS
- **State Management**: MobX
- **External API**: ESPN API for player data and statistics
- **Deployment**: Vercel

## Environment Variables

Create a `.env.local` file with the following variables:

```env
# Database
DATABASE_URL="postgresql://..."
DIRECT_DATABASE_URL="postgresql://..."

# NextAuth
NEXTAUTH_SECRET="your-secret-here"
NEXTAUTH_URL="http://localhost:3000"

# WebSocket (optional, for development)
NEXT_PUBLIC_SOCKET_URL="http://localhost:3001"
# Same value on the app and the WebSocket server
SOCKET_SECRET="generate-a-secret-here"
```

See `.env.example` for reference.

## Contributing

This is a personal project, but feel free to fork and adapt it for your own playoff fantasy football league!
