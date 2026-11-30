const { createServer } = require("http");
const { Server } = require("socket.io");
const { createHmac, timingSafeEqual } = require("crypto");
const { createLiveScoreScheduler } = require("./live-score-scheduler");

// Local development: pick up SOCKET_SECRET (and friends) from the same file the
// Next.js dev server uses. The file isn't deployed, so this does nothing on Render.
try {
  process.loadEnvFile(".env.development.local");
} catch {
  // No file (or an older Node without loadEnvFile): use the real environment
}

// Get port from environment variable or default to 3001
const PORT = process.env.PORT || 3001;

// Get allowed origins from environment variable
// In production, this should be your Vercel app URL
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ["http://localhost:3000", "http://localhost:3001"];

// Secret shared with the Next.js app (also set SOCKET_SECRET there). It signs the
// passes from GET /api/socket-token that let admins and score editors send updates.
const SOCKET_SECRET = process.env.SOCKET_SECRET;

/**
 * Checks a pass from /api/socket-token (see lib/socketToken.ts for the format).
 * Returns "admin", "editor" or null.
 */
function verifySocketToken(token) {
  if (!SOCKET_SECRET || typeof token !== "string") return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  const expected = Buffer.from(createHmac("sha256", SOCKET_SECRET).update(payload).digest("base64url"));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.exp !== "number" || data.exp < Date.now() / 1000) return null;
    return data.role === "admin" || data.role === "editor" ? data.role : null;
  } catch {
    return null;
  }
}

const canSend = (role, required) => role === "admin" || (required === "editor" && role === "editor");

// Create HTTP server
const server = createServer((req, res) => {
  // Health check endpoint for deployment platforms
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('WebSocket server is running');
    return;
  }

  res.writeHead(404);
  res.end();
});

// Initialize Socket.IO with CORS configuration
const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ["GET", "POST"],
    credentials: true
  },
  // Configure transports and other options
  transports: ['websocket', 'polling'],
  pingTimeout: 60000,
  pingInterval: 25000,
  // Updates are small JSON messages; refuse anything large
  maxHttpBufferSize: 100_000,
});

// Anyone may connect and receive updates (viewers don't need an account), but only
// sockets with a valid pass from an admin or score editor may send them.
io.use((socket, next) => {
  socket.data.role = verifySocketToken(socket.handshake.auth?.token);
  next();
});

// Socket.IO event handlers
io.on("connection", (socket) => {
  const clientCount = io.engine.clientsCount;
  console.log(
    `Client connected: ${socket.id} (total clients: ${clientCount}, role: ${socket.data.role || "viewer"})`
  );

  // Event for draft picks updates
  socket.on("draftPickUpdate", (data) => {
    if (!canSend(socket.data.role, "admin")) return;
    if (!data || typeof data !== "object") return;
    console.log(`draftPickUpdate event from ${socket.id}`, data.action);
    // Broadcast the update to all other clients
    socket.broadcast.emit("draftPickUpdate", data);
  });

  // Event for player scores updates
  socket.on("playerScoreUpdate", (data) => {
    if (!canSend(socket.data.role, "editor")) return;
    if (!data || typeof data !== "object") return;
    let eventType = "update";
    if (data.isDeleted) {
      eventType = "delete";
    } else if (data.scoreData && data.scoreData.isDisabled === false) {
      eventType = "reactivate";
    }
    console.log(
      `playerScoreUpdate event from ${socket.id}: ${eventType} for ${data.playerName} in ${data.round}`
    );
    socket.broadcast.emit("playerScoreUpdate", data);
  });

  // Event for draft status updates
  socket.on("draftStatusUpdate", (data) => {
    if (!canSend(socket.data.role, "admin")) return;
    if (!data || typeof data !== "object") return;
    console.log(
      `draftStatusUpdate event from ${socket.id}`,
      data.isDraftFinished ? "finished" : "reset"
    );
    socket.broadcast.emit("draftStatusUpdate", data);
  });

  // Event for team updates
  socket.on("teamUpdate", (data) => {
    if (!canSend(socket.data.role, "admin")) return;
    if (!data || typeof data !== "object") return;
    console.log(
      `teamUpdate event from ${socket.id}`,
      data.action,
      data.teamName ? `team: ${data.teamName}` : "all teams"
    );
    socket.broadcast.emit("teamUpdate", data);
  });

  // Live score results from an admin's "Update now" button (issue #13)
  socket.on("liveScoresUpdate", (data) => {
    if (!canSend(socket.data.role, "admin")) return;
    if (!data || typeof data !== "object") return;
    console.log(`liveScoresUpdate event from ${socket.id}: ${data?.updated?.length || 0} updated`);
    socket.broadcast.emit("liveScoresUpdate", data);
  });

  // An admin switched auto-updates on or off: re-check right away
  socket.on("liveScoresSettingsUpdate", (data) => {
    if (!canSend(socket.data.role, "admin")) return;
    if (!data || typeof data !== "object") return;
    console.log(`liveScoresSettingsUpdate event from ${socket.id}: enabled=${data?.enabled}`);
    if (liveScores) liveScores.poke();
  });

  // Event for selected player updates
  socket.on("selectedPlayerUpdate", (data) => {
    if (!canSend(socket.data.role, "admin")) return;
    if (!data || typeof data !== "object") return;
    console.log(
      `selectedPlayerUpdate event from ${socket.id}`,
      data.player ? `player: ${data.player.name}` : "cleared selection"
    );
    socket.broadcast.emit("selectedPlayerUpdate", data);
  });

  // Disconnect event
  socket.on("disconnect", () => {
    const clientCount = io.engine.clientsCount;
    console.log(
      `Client disconnected: ${socket.id} (remaining clients: ${clientCount})`
    );
  });
});

// Automatic live score updates (issue #13). Needs LIVE_SCORES_APP_URL and LIVE_SCORES_SECRET.
const liveScores =
  process.env.LIVE_SCORES_APP_URL && process.env.LIVE_SCORES_SECRET
    ? createLiveScoreScheduler({
        appUrl: process.env.LIVE_SCORES_APP_URL,
        secret: process.env.LIVE_SCORES_SECRET,
        always: process.env.LIVE_SCORES_ALWAYS === "1",
        // Tell every open browser to reload scores
        onUpdate: (result) =>
          io.emit("liveScoresUpdate", {
            round: result.round,
            ranAt: result.ranAt,
            updated: result.updated.map((u) => ({ playerName: u.playerName, round: u.round, score: u.score })),
          }),
      })
    : null;

// Start server
server.listen(PORT, () => {
  console.log(`> WebSocket server ready on port ${PORT}`);
  console.log(`> Allowed origins: ${ALLOWED_ORIGINS.join(', ')}`);
  if (!SOCKET_SECRET) {
    console.warn("> SOCKET_SECRET is not set: clients can connect, but nobody can send real-time updates");
  }
  if (liveScores) {
    liveScores.start();
  } else {
    console.log("> Live score updates off (set LIVE_SCORES_APP_URL and LIVE_SCORES_SECRET to enable)");
  }
});

// Graceful shutdown
let isShuttingDown = false;

const shutdown = (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`${signal} signal received: closing WebSocket server`);
  if (liveScores) liveScores.stop();
  server.close(() => {
    console.log('WebSocket server closed');
    process.exit(0);
  });

  // Force exit after 2 seconds if graceful shutdown fails
  setTimeout(() => {
    console.log('Forcing exit...');
    process.exit(1);
  }, 2000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
