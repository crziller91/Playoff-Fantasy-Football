"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Spinner, ToggleSwitch } from "flowbite-react";
import { HiRefresh } from "react-icons/hi";
import { useStore } from "@/app/stores/StoreContext";

type LiveStatus = {
  enabled: boolean;
  lastRunAt: string | null;
  lastUpdateAt: string | null;
  lastError: string | null;
};

type SyncResult = {
  round: string | null;
  games: { eventId: string; name: string; state: string; detail: string }[];
  updated: { playerName: string; statsFor: string; score: number; previousScore: number | null }[];
  skipped: { playerName: string; reason: string }[];
  unchanged: number;
  errors: string[];
  ranAt: string;
};

const formatTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never";

// Admin controls for automatic live score updates (issue #13).
export default function LiveScoresPanel() {
  const { socket } = useStore();
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = async (): Promise<LiveStatus | null> => {
    const response = await fetch("/api/live-scores/settings");
    return response.ok ? response.json() : null;
  };

  const loadStatus = async () => {
    const data = await fetchStatus();
    if (data) setStatus(data);
  };

  // Load once on mount; state is only set when the request finishes
  useEffect(() => {
    let cancelled = false;
    fetchStatus().then((data) => {
      if (!cancelled && data) setStatus(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = async (enabled: boolean) => {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/live-scores/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Save failed (${response.status})`);
      setStatus(data);
      // Lets the WebSocket server's scheduler start (or stop) right away
      socket?.emit("liveScoresSettingsUpdate", { enabled });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    setError(null);
    try {
      const response = await fetch("/api/live-scores/sync", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.details || data.error || `Update failed (${response.status})`);
      setResult(data);
      if (data.updated.length > 0) socket?.emit("liveScoresUpdate", data);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card className="mb-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="text-xl font-semibold">Live Score Updates</h2>
          <p className="text-sm text-gray-500">
            During playoff games, drafted players&apos; scores update from ESPN about once a minute. Locked
            scores (saved by hand) and players marked not playing are never changed.
          </p>
          {status && (
            <p className="mt-1 text-xs text-gray-500">
              Last check: {formatTime(status.lastRunAt)} · Last score change: {formatTime(status.lastUpdateAt)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <ToggleSwitch
            checked={!!status?.enabled}
            label={status?.enabled ? "Auto-updates on" : "Auto-updates off"}
            disabled={!status || saving}
            onChange={handleToggle}
          />
          <Button color="info" size="sm" onClick={handleRunNow} disabled={running}>
            {running ? <Spinner size="sm" className="mr-2" /> : <HiRefresh className="mr-2 size-4" />}
            {running ? "Updating…" : "Update now"}
          </Button>
        </div>
      </div>

      {status?.lastError && !error && <Alert color="warning">Last update had a problem: {status.lastError}</Alert>}
      {error && <Alert color="failure">{error}</Alert>}

      {result && (
        <Alert color="success">
          <div className="text-sm">
            <div className="font-medium">
              {result.round ? `${result.round}: ` : ""}
              {result.updated.length} updated · {result.unchanged} already current · {result.skipped.length} skipped
            </div>
            {result.games.length === 0 && <div>No playoff games found for this season yet.</div>}
            {result.updated.map((u) => (
              <div key={u.playerName}>
                {u.playerName}
                {u.statsFor !== u.playerName ? ` (via ${u.statsFor})` : ""}: {u.previousScore ?? "—"} → {u.score}
              </div>
            ))}
            {result.skipped.length > 0 && (
              <div className="mt-1 text-gray-600">
                Skipped: {result.skipped.map((s) => `${s.playerName} (${s.reason})`).join("; ")}
              </div>
            )}
            {result.errors.length > 0 && <div className="mt-1 text-red-600">{result.errors.join("; ")}</div>}
          </div>
        </Alert>
      )}
    </Card>
  );
}
