// Live score scheduler (issue #13), run inside websocket-server.js.
//
// It never talks to ESPN or the database itself: each pass is one call to the
// Next.js app's POST /api/live-scores/sync, which does the work and reports back
// which games are live and when the next kickoff is. From that it decides when
// to wake up next:
//
//   - outside the playoff window (Jan 1 – Feb 20): do nothing, check again daily
//   - no game live: sleep until the next kickoff (re-checking at least every 6 h)
//   - any game live: poll every 60 s
//   - a game just ended: one final pass for it right away
//   - next morning (14:00 UTC, ~9 am ET) after a game day: one pass over every
//     finished game in that round to pick up NFL stat corrections
//   - errors: back off to every 5 min and log
//
// Env vars:
//   LIVE_SCORES_APP_URL  the Next.js app, e.g. https://playoff-fantasy-football.vercel.app
//   LIVE_SCORES_SECRET   shared secret, also set on the Next.js app
//   LIVE_SCORES_ALWAYS=1 ignore the playoff window (for testing)

const POLL_MS = 60 * 1000;
const BACKOFF_MS = 5 * 60 * 1000;
const IDLE_MS = 6 * 60 * 60 * 1000;
const OUTSIDE_WINDOW_MS = 24 * 60 * 60 * 1000;
const MIN_SLEEP_MS = 60 * 1000;
const FINALIZE_DELAY_MS = 5 * 1000;
const REQUEST_TIMEOUT_MS = 55 * 1000;
const CORRECTION_HOUR_UTC = 14;
const OVERDUE_KICKOFF_MS = 20 * 60 * 1000;

function inPlayoffWindow(date) {
  const month = date.getMonth(); // 0 = January
  return month === 0 || (month === 1 && date.getDate() <= 20);
}

function nextCorrectionTime(now) {
  const t = new Date(now);
  t.setUTCHours(CORRECTION_HOUR_UTC, 0, 0, 0);
  if (t <= now) t.setUTCDate(t.getUTCDate() + 1);
  return t;
}

function createLiveScoreScheduler({ appUrl, secret, onUpdate, log = console.log, always = false }) {
  const syncUrl = `${appUrl.replace(/\/$/, "")}/api/live-scores/sync`;

  let timer = null;
  let running = false;
  let stopped = false;
  let round = null; // round being polled while games are live
  let liveIds = new Set(); // games in progress on the last pass
  const pendingFinal = new Set(); // games that ended and still need their final pass
  let correction = null; // { round, due: Date }

  function schedule(ms, why) {
    clearTimeout(timer);
    if (stopped) return;
    const delay = Math.max(0, Math.min(ms, OUTSIDE_WINDOW_MS));
    timer = setTimeout(tick, delay);
    if (delay >= MIN_SLEEP_MS) {
      log(`[live-scores] next check ${new Date(Date.now() + delay).toISOString()} (${why})`);
    }
  }

  async function callSync(body) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(syncUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.details || data.error || `HTTP ${response.status}`);
      return data;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function tick() {
    if (running || stopped) return;
    const now = new Date();

    if (!always && !inPlayoffWindow(now)) {
      round = null;
      liveIds = new Set();
      pendingFinal.clear();
      correction = null;
      schedule(OUTSIDE_WINDOW_MS, "outside the playoff window");
      return;
    }

    const isCorrection = correction && now >= correction.due && liveIds.size === 0 && pendingFinal.size === 0;
    const body = {};
    if (isCorrection) {
      body.round = correction.round;
      body.includeFinal = true;
    } else {
      if (round && (liveIds.size > 0 || pendingFinal.size > 0)) body.round = round;
      if (pendingFinal.size > 0) body.eventIds = [...pendingFinal];
    }

    running = true;
    let result;
    try {
      result = await callSync(body);
    } catch (error) {
      running = false;
      log(`[live-scores] sync failed: ${error.message}; retrying in 5 min`);
      schedule(BACKOFF_MS, "backing off after an error");
      return;
    }
    running = false;

    if (!result.enabled) {
      round = null;
      liveIds = new Set();
      pendingFinal.clear();
      correction = null;
      schedule(IDLE_MS, "auto-updates are switched off");
      return;
    }

    if (result.updated && result.updated.length > 0) {
      log(`[live-scores] ${result.round}: updated ${result.updated.length} player(s)`);
      try {
        onUpdate(result);
      } catch (error) {
        log(`[live-scores] onUpdate failed: ${error.message}`);
      }
    }
    if (result.errors && result.errors.length > 0) {
      log(`[live-scores] partial errors: ${result.errors.join("; ")}`);
    }

    if (isCorrection) {
      log(`[live-scores] stat-correction pass done for ${correction.round}`);
      correction = null;
    }

    // Games that were live last time and aren't now have just ended.
    const nowLive = new Set(result.liveEventIds || []);
    const ended = [...liveIds].filter((id) => !nowLive.has(id));
    for (const id of result.processedEventIds || []) pendingFinal.delete(id);
    for (const id of ended) pendingFinal.add(id);
    if (ended.length > 0 && result.round) {
      correction = { round: result.round, due: nextCorrectionTime(now) };
    }
    liveIds = nowLive;
    round = result.round || null;

    if (pendingFinal.size > 0) return schedule(FINALIZE_DELAY_MS, "final pass for games that just ended");
    if (liveIds.size > 0) return schedule(POLL_MS, `${liveIds.size} game(s) live`);

    const options = [{ at: Date.now() + IDLE_MS, why: "routine schedule check" }];
    if (result.nextKickoff) options.push({ at: new Date(result.nextKickoff).getTime(), why: "next kickoff" });
    if (correction) options.push({ at: correction.due.getTime(), why: "morning stat corrections" });
    const next = options.reduce((a, b) => (b.at < a.at ? b : a));
    // A kickoff in the past means ESPN hasn't flipped the game to live yet. Check
    // every minute around kickoff, then every 5 min (delays, or placeholder times
    // ESPN lists before the schedule is set).
    if (next.at <= Date.now()) {
      const overdue = Date.now() - next.at > OVERDUE_KICKOFF_MS;
      return schedule(overdue ? BACKOFF_MS : MIN_SLEEP_MS, overdue ? "kickoff overdue" : "waiting for kickoff");
    }
    schedule(Math.max(next.at - Date.now(), MIN_SLEEP_MS), next.why);
  }

  return {
    start() {
      stopped = false;
      log(`[live-scores] scheduler started (${syncUrl})`);
      schedule(5 * 1000, "startup");
    },
    /** Run a pass now, e.g. after an admin switches auto-updates on. */
    poke() {
      schedule(0, "poked");
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

module.exports = { createLiveScoreScheduler, inPlayoffWindow, nextCorrectionTime };
