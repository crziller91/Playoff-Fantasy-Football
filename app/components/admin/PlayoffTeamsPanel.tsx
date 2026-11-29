"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Checkbox, Label, Spinner } from "flowbite-react";
import { HiCheckCircle } from "react-icons/hi";
import { NFL_TEAMS } from "@/app/constants/nflTeams";
import { PLAYOFF_TEAM_COUNT } from "@/app/constants/playoffs";

const TEAMS = Object.entries(NFL_TEAMS).sort(([, a], [, b]) => a.localeCompare(b));

// Admin checklist of the NFL teams in this season's playoffs. Once saved,
// Available Players and player search only show players on these teams.
export default function PlayoffTeamsPanel() {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch("/api/playoff-teams");
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Failed to load playoff teams (${response.status})`);
        const teams = new Set<string>(data.teams);
        setSelected(teams);
        setSaved(teams);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load playoff teams");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const toggle = (abbr: string) => {
    setSuccess(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(abbr)) next.delete(abbr);
      else next.add(abbr);
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/playoff-teams", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teams: Array.from(selected) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Failed to save playoff teams (${response.status})`);
      const teams = new Set<string>(data.teams);
      setSelected(teams);
      setSaved(teams);
      setSuccess(
        teams.size === 0
          ? "Playoff teams cleared. All players are draftable."
          : `Saved ${teams.size} playoff team${teams.size === 1 ? "" : "s"}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save playoff teams");
    } finally {
      setSaving(false);
    }
  };

  const dirty = selected.size !== saved.size || Array.from(selected).some((t) => !saved.has(t));

  return (
    <Card className="mb-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Playoff Teams</h2>
          <p className="text-sm text-gray-500">
            Check the {PLAYOFF_TEAM_COUNT} playoff teams once the bracket is set. Only their players can
            be drafted. With no teams saved, every player is shown.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`text-sm font-medium ${
              selected.size === PLAYOFF_TEAM_COUNT ? "text-green-600" : "text-gray-500"
            }`}
          >
            {selected.size} / {PLAYOFF_TEAM_COUNT} selected
          </span>
          <Button
            color="light"
            onClick={() => {
              setSuccess(null);
              setSelected(new Set());
            }}
            disabled={loading || saving || selected.size === 0}
          >
            Clear all
          </Button>
          <Button color="info" onClick={handleSave} disabled={loading || saving || !dirty}>
            {saving && <Spinner size="sm" className="mr-2" />}
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      {error && <Alert color="failure">{error}</Alert>}
      {success && (
        <Alert color="success" icon={HiCheckCircle}>
          {success}
        </Alert>
      )}

      {loading ? (
        <div className="flex justify-center p-4">
          <Spinner />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {TEAMS.map(([abbr, name]) => (
            <div key={abbr} className="flex items-center gap-2">
              <Checkbox
                id={`playoff-team-${abbr}`}
                checked={selected.has(abbr)}
                onChange={() => toggle(abbr)}
                disabled={saving}
              />
              <Label htmlFor={`playoff-team-${abbr}`} className="cursor-pointer">
                {name} <span className="text-gray-400">({abbr})</span>
              </Label>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
