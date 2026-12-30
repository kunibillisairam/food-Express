import React, { useState, useRef, useEffect, useContext } from 'react';
import { FiBell, FiCheck, FiCheckCircle } from 'react-icons/fi';
import { useSocket } from '../hooks/useSocket';
import { AuthContext } from '../context/AuthContext';

const formatTimeAgo = (val) => {
    if (!val) return '';
    const diffMs = Date.now() - new Date(val).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return new Date(val).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const NotificationDropdown = ({ setView }) => {
    const { user } = useContext(AuthContext);
    const { isConnected, notifications, unreadCount, markAsRead, markAllAsRead } = useSocket();
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);

    useEffect(() => {
        if (!open) return;
        const onClickOutside = (e) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onClickOutside);
        return () => document.removeEventListener('mousedown', onClickOutside);
    }, [open]);

    const handleBellClick = () => {
        if (!user) {
            setView('login');
            return;
        }
        setOpen((v) => !v);
    };

    const handleItemClick = (n) => {
        if (!n.isRead) markAsRead(n._id);
        setOpen(false);
        if (n.route) setView(n.route);
    };

    return (
        <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
            <button
                type="button"
                className="fe-icon-btn"
                aria-label="Notifications"
                title={isConnected ? 'Notifications (Live)' : 'Notifications (Reconnecting...)'}
                onClick={handleBellClick}
                style={{ position: 'relative' }}
            >
                <FiBell />
                {user && unreadCount > 0 && (
                    <span
                        style={{
                            position: 'absolute',
                            top: -2,
                            right: -2,
                            minWidth: 16,
                            height: 16,
                            borderRadius: 999,
                            background: '#F47721',
                            color: '#FFFFFF',
                            fontSize: 10,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '0 4px',
                            border: '2px solid #FFFFFF',
                        }}
                    >
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
                {user && (
                    <span
                        style={{
                            position: 'absolute',
                            bottom: 2,
                            right: 2,
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: isConnected ? '#299B55' : '#D94B4B',
                            border: '1px solid #FFFFFF',
                        }}
                    />
                )}
            </button>

            {open && user && (
                <div
                    style={{
                        position: 'absolute',
                        top: 'calc(100% + 8px)',
                        right: 0,
                        width: 320,
                        maxWidth: '90vw',
                        background: '#FFFFFF',
                        border: '1px solid #EFE8DF',
                        borderRadius: 12,
                        boxShadow: '0 12px 32px rgba(30, 20, 10, 0.14)',
                        zIndex: 1500,
                        overflow: 'hidden',
                    }}
                >
                    <div
                        style={{
                            padding: '10px 14px',
                            borderBottom: '1px solid #EFE8DF',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: '#FFF9F2',
                        }}
                    >
                        <div style={{ fontWeight: 700, fontSize: 13.5, color: '#222222', display: 'flex', alignItems: 'center', gap: 6 }}>
                            Notifications
                            <span style={{ fontSize: 10.5, fontWeight: 600, color: isConnected ? '#299B55' : '#D94B4B' }}>
                                • {isConnected ? 'Live' : 'Offline'}
                            </span>
                        </div>
                        {unreadCount > 0 && (
                            <button
                                type="button"
                                onClick={markAllAsRead}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: '#E96612',
                                    fontSize: 11.5,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                }}
                            >
                                <FiCheck size={12} /> Mark all read
                            </button>
                        )}
                    </div>

                    <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                        {notifications.length === 0 ? (
                            <div style={{ padding: '24px 16px', textAlign: 'center', color: '#777777', fontSize: 12.5 }}>
                                No notifications yet. Live order &amp; support updates will appear here.
                            </div>
                        ) : (
                            notifications.map((n) => (
                                <button
                                    key={n._id}
                                    type="button"
                                    onClick={() => handleItemClick(n)}
                                    style={{
                                        width: '100%',
                                        textAlign: 'left',
                                        border: 'none',
                                        borderBottom: '1px solid #F5EFE7',
                                        padding: '10px 14px',
                                        background: n.isRead ? '#FFFFFF' : '#FFF7EF',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        gap: 9,
                                        alignItems: 'flex-start',
                                    }}
                                >
                                    <span style={{ marginTop: 2, color: n.isRead ? '#BBBBBB' : '#F47721', flexShrink: 0 }}>
                                        <FiCheckCircle size={14} />
                                    </span>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontSize: 12.5, fontWeight: n.isRead ? 600 : 700, color: '#222222' }}>
                                            {n.title}
                                        </div>
                                        <div style={{ fontSize: 11.5, color: '#666666', marginTop: 2, lineHeight: 1.4 }}>
                                            {n.message}
                                        </div>
                                        <div style={{ fontSize: 10.5, color: '#999999', marginTop: 4 }}>
                                            {formatTimeAgo(n.createdAt)}
                                        </div>
                                    </div>
                                </button>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default NotificationDropdown;
