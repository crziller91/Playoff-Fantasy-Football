"use client";

import { observer } from "mobx-react-lite";
import { Flowbite, Spinner, Alert, Button } from "flowbite-react";
import DraftBoard from "./components/draft/DraftBoard";
import NavigationBar from "./components/layout/Navbar";
import { useStore } from "./stores/StoreContext";
import { useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { PermissionsProvider } from "./contexts/PermissionsContext";

const Page = observer(() => {
  const store = useStore();
  const { draftStore, teamsStore, playersStore, scoresStore } = store;
  const { status: authStatus } = useSession();

  // The initial load is now distributed across stores
  const loading = draftStore.loading || teamsStore.loading || playersStore.loading || authStatus === "loading";
  const error = draftStore.error || teamsStore.error || playersStore.error;

  // Create stable callbacks for store methods
  const loadScores = useCallback(() => {
    scoresStore.loadPlayerScores();
  }, [scoresStore]);

  // Load scores if draft is finished
  useEffect(() => {
    if (draftStore.isDraftFinished && !scoresStore.scoresLoaded) {
      loadScores();
    }
  }, [draftStore.isDraftFinished, scoresStore.scoresLoaded, loadScores]);

  if (loading) {
    return (
      // eslint-disable-next-line tailwindcss/migration-from-tailwind-2
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 backdrop-blur-sm">
        <div className="text-center">
          <Spinner color="info" aria-label="Loading draft board" size="xl" className="mb-4" />
          <div className="text-white">Loading draft data...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-screen flex-col items-center justify-center p-4">
        <div className="mb-6 text-xl text-red-600">Error loading data: {error}</div>
        <Button
          onClick={() => window.location.reload()}
          className="mb-4 rounded bg-blue-500 px-4 py-2 font-bold text-white hover:bg-blue-700"
        >
          Reload Page
        </Button>
        <Alert color="warning" className="max-w-lg">
          <div className="text-sm">
            If this error persists, try clearing your browser cache or using a private/incognito window.
          </div>
        </Alert>
      </div>
    );
  }

  return (
    <PermissionsProvider>
      <Flowbite>
        <NavigationBar />
        <DraftBoard />
      </Flowbite>
    </PermissionsProvider>
  );
});

export default Page;