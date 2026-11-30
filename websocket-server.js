const { createServer } = require("http");
const { Server } = require("socket.io");
const { createLiveScoreScheduler } = require("./live-score-scheduler");

// Get port from environment variable or default to 3001
const PORT = process.env.PORT || 3001;

// Get allowed origins from environment variable
// In production, this should be your Vercel app URL
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ["http://localhost:3000", "http://localhost:3001"];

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
});

// Socket.IO event handlers
io.on("connection", (socket) => {
  const clientCount = io.engine.clientsCount;
  console.log(
    `Client connected: ${socket.id} (total clients: ${clientCount})`
  );

  // Event for draft picks updates
  socket.on("draftPickUpdate", (data) => {
    console.log(`draftPickUpdate event from ${socket.id}`, data.action);
    // Broadcast the update to all other clients
    socket.broadcast.emit("draftPickUpdate", data);
  });

  // Event for player scores updates
  socket.on("playerScoreUpdate", (data) => {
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
    console.log(
      `draftStatusUpdate event from ${socket.id}`,
      data.isDraftFinished ? "finished" : "reset"
    );
    socket.broadcast.emit("draftStatusUpdate", data);
  });

  // Event for team updates
  socket.on("teamUpdate", (data) => {
    console.log(
      `teamUpdate event from ${socket.id}`,
      data.action,
      data.teamName ? `team: ${data.teamName}` : "all teams"
    );
    socket.broadcast.emit("teamUpdate", data);
  });

  // Live score results from an admin's "Update now" button (issue #13)
  socket.on("liveScoresUpdate", (data) => {
    console.log(`liveScoresUpdate event from ${socket.id}: ${data?.updated?.length || 0} updated`);
    socket.broadcast.emit("liveScoresUpdate", data);
  });

  // An admin switched auto-updates on or off: re-check right away
  socket.on("liveScoresSettingsUpdate", (data) => {
    console.log(`liveScoresSettingsUpdate event from ${socket.id}: enabled=${data?.enabled}`);
    if (liveScores) liveScores.poke();
  });

  // Event for selected player updates
  socket.on("selectedPlayerUpdate", (data) => {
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
