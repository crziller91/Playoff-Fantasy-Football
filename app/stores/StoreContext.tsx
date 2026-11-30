"use client";

import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { RootStore } from './RootStore';
import { useSocket, useSocketSessionSync } from '../hooks/useSocket';

// Create the context
const StoreContext = createContext<RootStore | null>(null);

// One RootStore per page load in the browser.
//
// The stores start fetching in their constructors, so a new store must not be
// created per render attempt (as `useMemo(() => new RootStore())` did). React may throw
// away a render that hasn't committed and run it again (StrictMode, concurrent
// hydration, or a restart when a MobX observer's snapshot changes
// mid-render). Each retry used to build a new RootStore, whose fetches changed
// observables and triggered yet another retry: hundreds of stores and
// thousands of requests in a few hundred ms (issue #21).
let browserRootStore: RootStore | null = null;

const getRootStore = (): RootStore => {
  // On the server, use a fresh store per render so requests never share state.
  if (typeof window === 'undefined') return new RootStore();
  if (!browserRootStore) browserRootStore = new RootStore();
  return browserRootStore;
};

// Renders nothing; keeps the socket's pass in step with who is signed in
const SocketSessionSync = () => {
  useSocketSessionSync();
  return null;
};

// Create a provider component
export const StoreProvider = ({ children }: { children: ReactNode }) => {
  const [rootStore] = useState(getRootStore);
  const { socket, isConnected } = useSocket();

  // Set socket on the store when it connects
  useEffect(() => {
    rootStore.setSocket(socket);
  }, [socket, rootStore]);

  return (
    <StoreContext.Provider value={rootStore}>
      <SocketSessionSync />
      {children}
    </StoreContext.Provider>
  );
};

// Hook for using the store
export const useStore = () => {
  const context = useContext(StoreContext);
  if (context === null) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};