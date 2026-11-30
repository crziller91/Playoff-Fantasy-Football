"use client";

import { useState } from "react";
import { Alert, Button, Card, Spinner } from "flowbite-react";
import { HiRefresh } from "react-icons/hi";

type SyncResult = {
  eligible: number;
  byPosition: Record<string, number>;
  created: number;
  updated: number;
  newlyLinked: number;
  deactivated: number;
  unmatchedExisting: { id: number; name: string; position: string; teamName: string | null }[];
  durationMs: number;
};

// Admin control to run the Sleeper player sync on demand (e.g. on draft day).
// It also runs automatically once a day via Vercel Cron.
export default function PlayerSyncPanel() {
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      const response = await fetch("/api/players/sync", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.details || data.error || `Sync failed (${response.status})`);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Card className="mb-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">NFL Players</h2>
          <p className="text-sm text-gray-500">
            Players sync from Sleeper automatically once a day. Team defenses are excluded. Sync now to pick up
            trades, signings or injuries right before the draft.
          </p>
        </div>
        <Button color="info" onClick={handleSync} disabled={syncing}>
          {syncing ? <Spinner size="sm" className="mr-2" /> : <HiRefresh className="mr-2 size-5" />}
          {syncing ? "Syncing…" : "Sync players now"}
        </Button>
      </div>

      {error && <Alert color="failure">{error}</Alert>}

      {result && (
        <Alert color="success">
          <div className="text-sm">
            <div className="font-medium">
              Synced {result.eligible} active players in {(result.durationMs / 1000).toFixed(1)}s
            </div>
            <div>
              {Object.entries(result.byPosition)
                .map(([pos, count]) => `${pos} ${count}`)
                .join(" · ")}
            </div>
            <div>
              {result.created} added · {result.updated} updated · {result.deactivated} marked inactive
            </div>
            {result.unmatchedExisting.length > 0 && (
              <div className="mt-1">
                Not found in Sleeper (now inactive):{" "}
                {result.unmatchedExisting.map((p) => `${p.name} (${p.position})`).join(", ")}
              </div>
            )}
          </div>
        </Alert>
      )}
    </Card>
  );
}
