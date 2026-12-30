import { useEffect, useRef } from 'react';
import { useSocket } from './useSocket';

/**
 * Subscribe cleanly to one or more Socket.IO real-time events with automatic cleanup
 * and optional callback on reconnection.
 *
 * @param {Record<string, Function>} handlers - Map of eventName -> callback
 * @param {Function} [onReconnect] - Optional REST resync callback invoked on reconnect
 */
export const useRealtimeUpdates = (handlers = {}, onReconnect = null) => {
    const { socket } = useSocket();
    const handlersRef = useRef(handlers);
    const reconnectRef = useRef(onReconnect);

    useEffect(() => {
        handlersRef.current = handlers;
    });

    useEffect(() => {
        reconnectRef.current = onReconnect;
    });

    useEffect(() => {
        if (!socket) return;
        const eventNames = Object.keys(handlersRef.current || {});
        const bound = eventNames.map((name) => {
            const fn = (payload) => {
                const latest = handlersRef.current?.[name];
                if (typeof latest === 'function') latest(payload);
            };
            socket.on(name, fn);
            return [name, fn];
        });

        const handleReconnect = () => {
            if (typeof reconnectRef.current === 'function') {
                reconnectRef.current();
            }
        };
        window.addEventListener('fe-realtime-reconnected', handleReconnect);

        return () => {
            bound.forEach(([name, fn]) => socket.off(name, fn));
            window.removeEventListener('fe-realtime-reconnected', handleReconnect);
        };
    }, [socket]);
};
