"use client";

import { useEffect, useState } from "react";
import { MIN_PLAYER_SEARCH_LENGTH, Player } from "../types";
import { searchPlayers } from "../services/draftService";

const DEBOUNCE_MS = 250;

export type PlayerSearchState = {
  results: Player[];
  loading: boolean;
  error: string | null;
  // True while fewer than MIN_PLAYER_SEARCH_LENGTH characters are typed
  tooShort: boolean;
};

type SearchResult = { query: string; players: Player[]; error: string | null };

// Debounced server-side player search. Does nothing until `enabled` is true
// and the query has at least MIN_PLAYER_SEARCH_LENGTH characters.
export function usePlayerSearch(query: string, enabled = true): PlayerSearchState {
  const trimmed = query.trim();
  const tooShort = trimmed.length < MIN_PLAYER_SEARCH_LENGTH;
  const active = enabled && !tooShort;
  const [result, setResult] = useState<SearchResult | null>(null);

  useEffect(() => {
    if (!active) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const players = await searchPlayers({ q: trimmed, available: true }, controller.signal);
        setResult({ query: trimmed, players, error: null });
      } catch (err) {
        if (controller.signal.aborted) return;
        setResult({ query: trimmed, players: [], error: err instanceof Error ? err.message : "Search failed" });
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, active]);

  // Only show results that belong to the current query
  const current = active && result?.query === trimmed ? result : null;
  return {
    results: current?.players ?? [],
    loading: active && !current,
    error: current?.error ?? null,
    tooShort,
  };
}
