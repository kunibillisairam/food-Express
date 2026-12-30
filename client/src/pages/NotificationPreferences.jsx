import React, { useContext, useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import { FiArrowLeft, FiCheck, FiChevronDown, FiBell } from 'react-icons/fi';
import { AuthContext } from '../context/AuthContext';
import API_BASE_URL from '../config';
import { registerForPush } from '../utils/notifications';
import { readDeviceCache, writeDeviceCache } from '../utils/deviceCache';
import './NotificationPreferences.css';

const CHANNELS = [
    { id: 'push', label: 'Push', subtitle: 'Get notifications from FoodExpress on this device' },
    { id: 'inApp', label: 'In-App', subtitle: 'Control alerts & popups shown inside the FoodExpress app' },
    { id: 'sms', label: 'SMS', subtitle: 'Text message alerts to your registered mobile number' },
    { id: 'email', label: 'Email', subtitle: 'Updates and promotional offers sent to your Gmail' },
    { id: 'whatsapp', label: 'WhatsApp', subtitle: 'Order tracking and offers via WhatsApp' },
];

const CATEGORIES = [
    {
        id: 'orders',
        title: 'My Orders',
        description: 'Latest updates on your orders',
        bullets: [
            'Order confirmation and preparation updates',
            'Out for delivery & live tracking alerts',
            'Delivered, cancelled, and refund confirmations',
        ],
    },
    {
        id: 'reminders',
        title: 'Reminders',
        description: 'Cart reminders, price drops, and back-in-stock dishes',
        bullets: [
            'Items left behind in your cart',
            'Dishes you favorited returning to availability',
            'Limited-time price drop reminders',
        ],
    },
    {
        id: 'recommendations',
        title: 'Recommendations by FoodExpress',
        description: 'Dishes, offers and curated content based on your taste',
        bullets: [
            'Personalized dish suggestions from your past orders',
            'Trending combos and chef specials near you',
        ],
    },
    {
        id: 'offers',
        title: 'New Offers',
        description: 'Top deals, coupons and exclusive discounts',
        bullets: [
            'New promo codes and festival discounts',
            'Free delivery and wallet cashback deals',
            'First-order and loyalty bonus coupons',
        ],
    },
    {
        id: 'community',
        title: 'FoodExpress Community',
        description: 'Profile updates, XP rewards, and newsletters',
        bullets: [
            'XP milestone unlocks and tier upgrades',
            'Referral reward credits and announcements',
            'Account & security updates',
        ],
    },
    {
        id: 'feedback',
        title: 'Feedback and Review',
        description: 'Rating and review reminders for your orders',
        bullets: [
            'Quick prompts to rate delivered dishes',
            'Updates on reviews you submitted',
        ],
    },
];

const buildDefaultPrefs = () => {
    const prefs = {};
    CHANNELS.forEach((ch) => {
        prefs[ch.id] = {};
        CATEGORIES.forEach((cat) => {
            prefs[ch.id][cat.id] = true;
        });
    });
    return prefs;
};

const NotificationPreferences = ({ setView }) => {
    const { user, syncLocalUser } = useContext(AuthContext);
    const [activeChannel, setActiveChannel] = useState('push');
    const [prefs, setPrefs] = useState(() => {
        const cached = readDeviceCache('notification_prefs', user);
        return cached && typeof cached === 'object' ? cached : buildDefaultPrefs();
    });
    const [expandedId, setExpandedId] = useState(null);
    const [loading, setLoading] = useState(() => {
        if (!user?.username) return false;
        return !readDeviceCache('notification_prefs', user);
    });
    const [saveState, setSaveState] = useState('idle'); // 'idle' | 'saving' | 'saved'
    const [enablingPush, setEnablingPush] = useState(false);
    const [browserPerm, setBrowserPerm] = useState(() =>
        typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
    );

    const loadPreferences = useCallback(async () => {
        if (!user?.username) {
            setLoading(false);
            return;
        }
        const cached = readDeviceCache('notification_prefs', user);
        if (cached && typeof cached === 'object') {
            setPrefs(cached);
            setLoading(false);
        } else {
            setLoading(true);
        }
        try {
            const res = await axios.get(
                `${API_BASE_URL}/api/users/${encodeURIComponent(user.username)}/notification-preferences`
            );
            if (res.data?.preferences) {
                setPrefs(res.data.preferences);
                writeDeviceCache('notification_prefs', user, res.data.preferences);
            }
        } catch (err) {
            console.error('Failed to load notification preferences:', err);
            if (!cached) {
                toast.error('Could not load saved notification preferences.');
            }
        } finally {
            setLoading(false);
        }
    }, [user?._id, user?.username]);

    useEffect(() => {
        loadPreferences();
    }, [loadPreferences]);

    const persistPreferences = async (nextPrefs, prevPrefs) => {
        if (!user?.username) return;
        setSaveState('saving');
        try {
            const res = await axios.put(
                `${API_BASE_URL}/api/users/${encodeURIComponent(user.username)}/notification-preferences`,
                { preferences: nextPrefs }
            );
            const saved = res.data?.preferences || nextPrefs;
            setPrefs(saved);
            writeDeviceCache('notification_prefs', user, saved);
            if (syncLocalUser) {
                syncLocalUser({ notificationPreferences: saved });
            }
            setSaveState('saved');
            setTimeout(() => setSaveState('idle'), 2000);
        } catch (err) {
            setPrefs(prevPrefs);
            setSaveState('idle');
            toast.error(err.response?.data?.message || 'Failed to save notification setting.');
        }
    };

    const handleToggle = (channelId, categoryId) => {
        const prevPrefs = prefs;
        const currentVal = prefs[channelId]?.[categoryId] !== false;
        const nextPrefs = {
            ...prefs,
            [channelId]: {
                ...prefs[channelId],
                [categoryId]: !currentVal,
            },
        };
        setPrefs(nextPrefs);
        persistPreferences(nextPrefs, prevPrefs);
    };

    const handleSetAllForChannel = (value) => {
        const prevPrefs = prefs;
        const updatedChannel = {};
        CATEGORIES.forEach((cat) => {
            updatedChannel[cat.id] = value;
        });
        const nextPrefs = {
            ...prefs,
            [activeChannel]: updatedChannel,
        };
        setPrefs(nextPrefs);
        persistPreferences(nextPrefs, prevPrefs);
    };

    const handleEnablePush = async () => {
        if (!user?.username) return;
        if (typeof window === 'undefined' || !('Notification' in window)) {
            toast.error('Your browser does not support push notifications.');
            return;
        }
        setEnablingPush(true);
        try {
            await registerForPush(user.username);
            const perm = Notification.permission;
            setBrowserPerm(perm);
            if (perm === 'granted') {
                toast.success('Push notifications enabled on this device!');
            } else if (perm === 'denied') {
                toast.error('Permission denied. Please enable notifications in browser/phone Settings.');
            }
        } catch (err) {
            console.error(err);
            toast.error('Could not enable push notifications.');
        } finally {
            setEnablingPush(false);
        }
    };

    if (!user) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <h2>Sign in to manage Notifications</h2>
                    <p>Choose which order updates, offers, and reminders you want to receive.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    const activeChannelMeta = CHANNELS.find((c) => c.id === activeChannel) || CHANNELS[0];
    const channelState = prefs[activeChannel] || {};
    const allEnabled = CATEGORIES.every((cat) => channelState[cat.id] !== false);
    const enabledCount = CATEGORIES.filter((cat) => channelState[cat.id] !== false).length;

    return (
        <div className="fe-page-wrap fe-notif-page">
            {/* Header */}
            <div className="fe-notif-header">
                <button
                    type="button"
                    className="fe-notif-back-btn"
                    aria-label="Back to Profile"
                    onClick={() => setView('profile')}
                >
                    <FiArrowLeft size={18} />
                </button>
                <div className="fe-notif-header-text">
                    <h1>Notification Preferences</h1>
                    <p>Choose what updates FoodExpress sends you</p>
                </div>
                {saveState !== 'idle' && (
                    <span className={`fe-notif-save-pill ${saveState === 'saving' ? 'saving' : ''}`}>
                        {saveState === 'saving' ? 'Saving...' : 'Saved ✓'}
                    </span>
                )}
            </div>

            {/* Channel Tabs + Preferences List */}
            <div className="fe-notif-tabs-card">
                <div className="fe-notif-tabs" role="tablist" aria-label="Notification channels">
                    {CHANNELS.map((ch) => (
                        <button
                            key={ch.id}
                            type="button"
                            role="tab"
                            aria-selected={activeChannel === ch.id}
                            className={`fe-notif-tab ${activeChannel === ch.id ? 'active' : ''}`}
                            onClick={() => {
                                setActiveChannel(ch.id);
                                setExpandedId(null);
                            }}
                        >
                            {ch.label}
                        </button>
                    ))}
                </div>

                {/* Push Permission Status Banner */}
                {activeChannel === 'push' && (
                    browserPerm === 'granted' ? (
                        <div className="fe-notif-perm-banner enabled">
                            <span>
                                <FiBell style={{ verticalAlign: '-2px', marginRight: '6px' }} />
                                Push notifications are <strong>ON</strong> for this device. Use the checkboxes below to pick which alerts you receive.
                            </span>
                        </div>
                    ) : browserPerm === 'unsupported' ? (
                        <div className="fe-notif-perm-banner">
                            <span>Push notifications are not supported on this browser. You can still configure In-App, Email, and SMS alerts.</span>
                        </div>
                    ) : (
                        <div className="fe-notif-perm-banner">
                            <span>
                                Oops! You are missing out on important order updates.{' '}
                                {browserPerm === 'denied'
                                    ? 'Please switch notifications ON from your browser or phone Settings.'
                                    : 'Enable push notifications on this device to receive real-time alerts.'}
                            </span>
                            {browserPerm !== 'denied' && (
                                <button
                                    type="button"
                                    className="fe-notif-perm-btn"
                                    disabled={enablingPush}
                                    onClick={handleEnablePush}
                                >
                                    {enablingPush ? 'Enabling...' : 'Turn On Push'}
                                </button>
                            )}
                        </div>
                    )
                )}

                {/* Channel Subtitle & Quick Toggle */}
                <div className="fe-notif-channel-strip">
                    <span className="fe-notif-channel-title">{activeChannelMeta.subtitle}</span>
                    <div className="fe-notif-channel-actions">
                        <span style={{ fontSize: '11.5px', color: '#777777' }}>
                            {enabledCount}/{CATEGORIES.length} enabled
                        </span>
                        <button
                            type="button"
                            className="fe-notif-text-btn"
                            disabled={loading || saveState === 'saving'}
                            onClick={() => handleSetAllForChannel(!allEnabled)}
                        >
                            {allEnabled ? 'Turn off all' : 'Enable all'}
                        </button>
                    </div>
                </div>

                {/* Categories List */}
                <div className="fe-notif-list">
                    {loading ? (
                        <div style={{ padding: '32px', textAlign: 'center', color: '#777777', fontSize: '13px' }}>
                            Loading your notification settings...
                        </div>
                    ) : (
                        CATEGORIES.map((cat) => {
                            const isChecked = channelState[cat.id] !== false;
                            const isExpanded = expandedId === cat.id;
                            return (
                                <div key={cat.id} className="fe-notif-row">
                                    <div className="fe-notif-row-main">
                                        <button
                                            type="button"
                                            role="checkbox"
                                            aria-checked={isChecked}
                                            aria-label={`${cat.title} notifications via ${activeChannelMeta.label}`}
                                            className={`fe-notif-checkbox ${isChecked ? 'checked' : ''}`}
                                            disabled={saveState === 'saving'}
                                            onClick={() => handleToggle(activeChannel, cat.id)}
                                        >
                                            {isChecked && <FiCheck size={14} strokeWidth={3} />}
                                        </button>

                                        <div
                                            className="fe-notif-row-copy"
                                            onClick={() => setExpandedId(isExpanded ? null : cat.id)}
                                        >
                                            <div className="fe-notif-row-title">{cat.title}</div>
                                            <div className="fe-notif-row-desc">{cat.description}</div>
                                        </div>

                                        <button
                                            type="button"
                                            className={`fe-notif-expand-btn ${isExpanded ? 'open' : ''}`}
                                            aria-label={`Show details for ${cat.title}`}
                                            aria-expanded={isExpanded}
                                            onClick={() => setExpandedId(isExpanded ? null : cat.id)}
                                        >
                                            <FiChevronDown size={18} />
                                        </button>
                                    </div>

                                    {isExpanded && (
                                        <div className="fe-notif-row-details">
                                            <strong>Includes:</strong>
                                            <ul>
                                                {cat.bullets.map((b, i) => (
                                                    <li key={i}>{b}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            <div className="fe-notif-footer-note">
                <span>
                    {activeChannel === 'email' && (user.email ? `Email: ${user.email}` : 'Add an email in Profile to receive email alerts')}
                    {activeChannel === 'sms' && (user.phone ? `Mobile: +91 ${user.phone}` : 'Add a phone number to receive SMS alerts')}
                    {activeChannel === 'whatsapp' && (user.phone ? `WhatsApp: +91 ${user.phone}` : 'Add a phone number for WhatsApp updates')}
                    {(activeChannel === 'push' || activeChannel === 'inApp') && 'Changes are saved automatically to your FoodExpress account.'}
                </span>
            </div>
        </div>
    );
};

export default NotificationPreferences;
