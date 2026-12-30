import { io } from 'socket.io-client';
import API_BASE_URL from '../config';

let sharedSocket = null;
let currentToken = null;

/**
 * Returns the single managed Socket.IO connection for the /realtime namespace.
 * Reuses the existing connection when token is unchanged.
 */
export const getRealtimeSocket = (token) => {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) {
        disconnectRealtimeSocket();
        return null;
    }

    if (sharedSocket && currentToken === cleanToken) {
        if (!sharedSocket.connected && !sharedSocket.active) {
            sharedSocket.connect();
        }
        return sharedSocket;
    }

    if (sharedSocket) {
        sharedSocket.disconnect();
        sharedSocket = null;
    }

    currentToken = cleanToken;
    sharedSocket = io(`${API_BASE_URL}/realtime`, {
        auth: { token: cleanToken },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10000,
        timeout: 15000,
        withCredentials: true,
    });

    return sharedSocket;
};

export const disconnectRealtimeSocket = () => {
    if (sharedSocket) {
        sharedSocket.removeAllListeners();
        sharedSocket.disconnect();
        sharedSocket = null;
    }
    currentToken = null;
};
