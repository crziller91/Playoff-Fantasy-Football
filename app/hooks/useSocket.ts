import { useEffect, useState, useRef } from 'react';
import io, { Socket } from 'socket.io-client';
import { useSession } from 'next-auth/react';

// Create a variable outside the hook to track if we've initialized the socket
let socketInitialized = false;
let globalSocket: Socket | null = null;

// Get WebSocket server URL from environment variable
// Falls back to localhost for local development
const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:3001';

// Asks the app for a pass on every (re)connect. Admins and score editors get one
// that lets them send updates; everyone else connects as a viewer.
const fetchSocketAuth = (cb: (data: object) => void) => {
    fetch('/api/socket-token', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : { token: null }))
        .then((data) => cb({ token: data?.token ?? null }))
        .catch(() => cb({ token: null }));
};

// The user id the current connection was opened for, so we can reconnect
// with a new pass when someone signs in or out.
let connectedForUserId: string | null | undefined;

export const useSocket = () => {
    // Initialize state with existing socket if available
    const [socket, setSocket] = useState<Socket | null>(() =>
        socketInitialized && globalSocket ? globalSocket : null
    );
    const [isConnected, setIsConnected] = useState(() =>
        socketInitialized && globalSocket ? globalSocket.connected : false
    );
    const socketInitializer = useRef<Promise<void> | null>(null);

    useEffect(() => {
        // Only initialize the socket once
        if (!socketInitialized && !socketInitializer.current) {
            // Create a promise to handle initialization
            socketInitializer.current = (async () => {
                try {
                    // Create socket connection only if it doesn't exist
                    if (!globalSocket) {
                        console.log('Creating new socket connection to:', SOCKET_URL);
                        const socketConnection = io(SOCKET_URL, {
                            reconnectionAttempts: 5,
                            reconnectionDelay: 1000,
                            transports: ['websocket', 'polling'],
                            auth: fetchSocketAuth,
                        });

                        socketConnection.on('connect', () => {
                            console.log('Socket connected:', socketConnection.id);
                            setIsConnected(true);
                        });

                        socketConnection.on('disconnect', () => {
                            console.log('Socket disconnected');
                            setIsConnected(false);
                        });

                        socketConnection.on('connect_error', (error) => {
                            console.error('Socket connection error:', error);
                        });

                        globalSocket = socketConnection;
                        socketInitialized = true;
                    }

                    setSocket(globalSocket);
                } catch (error) {
                    console.error('Socket initialization error:', error);
                    socketInitialized = false;
                    globalSocket = null;
                }
            })();
        }

        // Cleanup function
        return () => {
            // We don't want to disconnect the socket on component unmount
            // as we're reusing it across components
            // Just clear the local reference
            setSocket(null);
        };
    }, []);

    // Only disconnect the socket when the application is closing
    useEffect(() => {
        const handleBeforeUnload = () => {
            if (globalSocket) {
                console.log('Application closing, disconnecting socket');
                globalSocket.disconnect();
                globalSocket = null;
                socketInitialized = false;
            }
        };

        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
        };
    }, []);

    return { socket, isConnected };
};

/**
 * Reconnects the shared socket with a fresh pass when the signed-in user changes
 * (sign in, sign out), so admins can send updates right after signing in.
 * Kept separate from useSocket so session changes don't re-render the whole store.
 */
export const useSocketSessionSync = () => {
    const { data: session, status } = useSession();
    const userId = session?.user?.id ?? null;
    useEffect(() => {
        if (status === 'loading') return;
        if (connectedForUserId === undefined) {
            connectedForUserId = userId;
            return;
        }
        if (globalSocket && connectedForUserId !== userId) {
            connectedForUserId = userId;
            globalSocket.disconnect().connect();
        }
    }, [userId, status]);
};
