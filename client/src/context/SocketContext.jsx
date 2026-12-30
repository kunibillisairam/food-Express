import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import API_BASE_URL from '../config';
import { AuthContext } from './AuthContext';
import { getRealtimeSocket, disconnectRealtimeSocket } from '../services/socket';

export const SocketContext = createContext({
    socket: null,
    isConnected: false,
    notifications: [],
    unreadCount: 0,
    refreshNotifications: () => {},
    markAsRead: () => {},
    markAllAsRead: () => {},
});

export const SocketProvider = ({ children }) => {
    const { user, updateUser } = useContext(AuthContext);
    const [socket, setSocket] = useState(null);
    const [isConnected, setIsConnected] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const hadConnectedOnceRef = useRef(false);

    const token = user?.authToken || (typeof window !== 'undefined' ? localStorage.getItem('authToken') : '');

    const refreshNotifications = useCallback(async () => {
        const activeToken = token || localStorage.getItem('authToken') || '';
        if (!activeToken || !user) return;
        try {
            const res = await axios.get(`${API_BASE_URL}/api/notifications?limit=40`, {
                headers: { Authorization: `Bearer ${activeToken}` },
            });
            if (Array.isArray(res.data?.notifications)) {
                setNotifications(res.data.notifications);
                setUnreadCount(Number(res.data.unreadCount || 0));
            }
        } catch {
            // Silently ignore if offline or unauthenticated
        }
    }, [token, user]);

    const markAsRead = useCallback(async (id) => {
        const activeToken = token || localStorage.getItem('authToken') || '';
        if (!activeToken || !id) return;
        setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
        setUnreadCount((c) => Math.max(0, c - 1));
        try {
            const res = await axios.patch(
                `${API_BASE_URL}/api/notifications/${encodeURIComponent(id)}/read`,
                {},
                { headers: { Authorization: `Bearer ${activeToken}` } }
            );
            if (typeof res.data?.unreadCount === 'number') {
                setUnreadCount(res.data.unreadCount);
            }
        } catch {
            refreshNotifications();
        }
    }, [token, refreshNotifications]);

    const markAllAsRead = useCallback(async () => {
        const activeToken = token || localStorage.getItem('authToken') || '';
        if (!activeToken) return;
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
        try {
            await axios.patch(
                `${API_BASE_URL}/api/notifications/read-all`,
                {},
                { headers: { Authorization: `Bearer ${activeToken}` } }
            );
        } catch {
            refreshNotifications();
        }
    }, [token, refreshNotifications]);

    useEffect(() => {
        if (!user || !token) {
            disconnectRealtimeSocket();
            setSocket(null);
            setIsConnected(false);
            setNotifications([]);
            setUnreadCount(0);
            hadConnectedOnceRef.current = false;
            return;
        }

        const sock = getRealtimeSocket(token);
        setSocket(sock);

        // Initial load from MongoDB (REST is the source of truth)
        refreshNotifications();

        const onConnect = () => {
            setIsConnected(true);
            if (hadConnectedOnceRef.current) {
                // Automatically re-sync after any disconnect/reconnect
                refreshNotifications();
                window.dispatchEvent(new CustomEvent('fe-realtime-reconnected'));
            }
            hadConnectedOnceRef.current = true;
        };

        const onDisconnect = () => {
            setIsConnected(false);
        };

        const onNewNotification = (notif) => {
            if (!notif?._id) return;
            setNotifications((prev) => {
                if (prev.some((n) => n._id === notif._id)) return prev;
                return [notif, ...prev].slice(0, 50);
            });
            if (notif.title) {
                toast(notif.title, { icon: '🔔' });
            }
        };

        const onCountUpdated = (data) => {
            if (typeof data?.unreadCount === 'number') {
                setUnreadCount(data.unreadCount);
            }
        };

        const onNotificationRead = (data) => {
            if (!data?.id) return;
            setNotifications((prev) => prev.map((n) => (n._id === data.id ? { ...n, isRead: true } : n)));
        };

        const onWalletUpdated = (data) => {
            if (typeof data?.walletBalance === 'number') {
                updateUser({ walletBalance: data.walletBalance });
            }
        };

        sock.on('connect', onConnect);
        sock.on('disconnect', onDisconnect);
        sock.on('notification:new', onNewNotification);
        sock.on('notification:countUpdated', onCountUpdated);
        sock.on('notification:read', onNotificationRead);
        sock.on('wallet:updated', onWalletUpdated);

        if (sock.connected) {
            setIsConnected(true);
            hadConnectedOnceRef.current = true;
        }

        return () => {
            sock.off('connect', onConnect);
            sock.off('disconnect', onDisconnect);
            sock.off('notification:new', onNewNotification);
            sock.off('notification:countUpdated', onCountUpdated);
            sock.off('notification:read', onNotificationRead);
            sock.off('wallet:updated', onWalletUpdated);
        };
    }, [user?._id, token, refreshNotifications, updateUser]);

    return (
        <SocketContext.Provider
            value={{
                socket,
                isConnected,
                notifications,
                unreadCount,
                refreshNotifications,
                markAsRead,
                markAllAsRead,
            }}
        >
            {children}
        </SocketContext.Provider>
    );
};
