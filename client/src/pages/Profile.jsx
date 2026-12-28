import React, { useContext, useState } from 'react';
import { AuthContext } from '../context/AuthContext';
import {
    FiMapPin, FiCreditCard, FiShoppingBag, FiAward,
    FiHeart, FiHeadphones, FiGift, FiCopy, FiLogOut, FiCrosshair, FiChevronRight
} from 'react-icons/fi';
import { FaRocket } from 'react-icons/fa';
import { toast } from 'react-hot-toast';
import LocationPickerModal from '../components/LocationPickerModal';
import MobileNotificationDebug from '../components/MobileNotificationDebug';
import './CustomerPages.css';

const Profile = ({ setView }) => {
    const { user, logout, updateUser } = useContext(AuthContext);
    const [showLocationPicker, setShowLocationPicker] = useState(false);

    if (!user) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <h2>Sign in to view Profile</h2>
                    <p>Manage your delivery address, wallet, XP rewards, and orders in one place.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    const handleCopyReferral = () => {
        if (!user.referralCode) {
            toast.error('Referral code is not available yet.');
            return;
        }
        if (navigator.clipboard) {
            navigator.clipboard.writeText(user.referralCode);
        }
        toast.success(`Referral code copied: ${user.referralCode}`);
    };

    const handleLogout = () => {
        if (window.confirm('Are you sure you want to logout?')) {
            logout();
            setView('login');
        }
    };

    const quickLinks = [
        {
            id: 'wallet',
            title: 'Wallet',
            subtitle: `Balance: ₹${user.walletBalance || 0}`,
            icon: FiCreditCard,
            color: '#4f46e5',
            bg: '#eef2ff',
        },
        {
            id: 'xp',
            title: 'XP & Rewards',
            subtitle: `${user.xp || 0} XP • Convert (min 30 XP)`,
            icon: FiAward,
            color: '#0284c7',
            bg: '#e0f2fe',
        },
        {
            id: 'my-orders',
            title: 'My Orders',
            subtitle: 'Track live & past orders',
            icon: FiShoppingBag,
            color: '#e11d48',
            bg: '#fff1f2',
        },
        {
            id: 'favorites',
            title: 'Favorites',
            subtitle: `${Array.isArray(user.favorites) ? user.favorites.length : 0} saved dishes`,
            icon: FiHeart,
            color: '#F47721',
            bg: '#FFF2E5',
        },
        {
            id: 'support',
            title: 'Help & Support',
            subtitle: 'FAQs & contact FoodExpress',
            icon: FiHeadphones,
            color: '#16a34a',
            bg: '#f0fdf4',
        },
    ];

    const savedAddresses = Array.isArray(user.savedAddresses) ? user.savedAddresses : [];

    return (
        <div className="fe-page-wrap">
            {/* Profile Header */}
            <div
                style={{
                    background: '#FFFFFF',
                    border: '1px solid #EFE8DF',
                    borderRadius: '16px',
                    padding: '20px 24px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '16px',
                    marginBottom: '20px',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <div
                        style={{
                            width: '56px',
                            height: '56px',
                            borderRadius: '50%',
                            background: 'linear-gradient(135deg, #F47721 0%, #fb923c 100%)',
                            color: '#FFFFFF',
                            fontSize: '22px',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                        }}
                    >
                        {(user.username || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div>
                        <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: '#222222' }}>
                            {user.username}
                        </h1>
                        <div style={{ fontSize: '13px', color: '#64748b', marginTop: '2px', display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
                            {user.phone && <span style={{ whiteSpace: 'nowrap' }}>+91 {user.phone}</span>}
                            {user.email && <span style={{ wordBreak: 'break-all' }}>{user.email}</span>}
                        </div>
                    </div>
                </div>

                {/* Clickable XP Badge (visible on BOTH desktop & mobile) */}
                <button
                    type="button"
                    onClick={() => setView('xp')}
                    title="View XP earned & convert to Wallet money"
                    style={{
                        background: 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)',
                        color: '#00f2fe',
                        border: 'none',
                        padding: '10px 18px',
                        borderRadius: '999px',
                        fontSize: '14px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '10px',
                        cursor: 'pointer',
                        boxShadow: '0 4px 14px rgba(48, 43, 99, 0.25)',
                    }}
                >
                    <FaRocket />
                    <span>{user.rank || 'Cadet'}</span>
                    <span style={{ opacity: 0.75, borderLeft: '1px solid rgba(255,255,255,0.25)', paddingLeft: '10px' }}>
                        {user.xp || 0} XP
                    </span>
                </button>
            </div>

            {/* Delivery Address Card (opens interactive LocationPickerModal with map) */}
            <div
                style={{
                    background: '#FFFFFF',
                    border: '1px solid #EFE8DF',
                    borderRadius: '16px',
                    padding: '20px 24px',
                    marginBottom: '20px',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: '#FFF2E5', color: '#F47721', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <FiMapPin size={18} />
                        </div>
                        <div>
                            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#222222' }}>Delivery Address</h2>
                            <div style={{ fontSize: '12px', color: '#777777' }}>Pick your exact location on the map</div>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="fe-primary-btn"
                        onClick={() => setShowLocationPicker(true)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                    >
                        <FiCrosshair size={15} />
                        <span>Use Current Location / Map</span>
                    </button>
                </div>

                <div
                    style={{
                        padding: '14px 16px',
                        borderRadius: '10px',
                        background: '#FFF9F2',
                        border: '1px dashed #E6D8C8',
                        fontSize: '13.5px',
                        color: user.address ? '#222222' : '#777777',
                        lineHeight: 1.5,
                    }}
                >
                    {user.address || 'No delivery address saved yet. Click "Use Current Location / Map" to pin your location and add an address.'}
                </div>

                {savedAddresses.length > 0 && (
                    <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        {savedAddresses.slice(0, 3).map((addr) => (
                            <span
                                key={addr.id}
                                style={{
                                    fontSize: '12px',
                                    padding: '4px 10px',
                                    borderRadius: '999px',
                                    background: addr.isDefault ? '#FFF2E5' : '#f1f5f9',
                                    color: addr.isDefault ? '#F47721' : '#475569',
                                    fontWeight: 600,
                                }}
                            >
                                {addr.type}{addr.isDefault ? ' (Default)' : ''}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {/* Unique Navigation Cards (NO duplicate inline modals/tabs) */}
            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                    gap: '14px',
                    marginBottom: '20px',
                }}
            >
                {quickLinks.map((item) => {
                    const Icon = item.icon;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setView(item.id)}
                            style={{
                                background: '#FFFFFF',
                                border: '1px solid #EFE8DF',
                                borderRadius: '14px',
                                padding: '16px 18px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '12px',
                                textAlign: 'left',
                                cursor: 'pointer',
                                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                            }}
                        >
                            <div
                                style={{
                                    width: '40px',
                                    height: '40px',
                                    borderRadius: '10px',
                                    background: item.bg,
                                    color: item.color,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                }}
                            >
                                <Icon size={18} />
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: '14px', fontWeight: 700, color: '#222222' }}>{item.title}</div>
                                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>{item.subtitle}</div>
                            </div>
                            <FiChevronRight size={16} color="#94a3b8" />
                        </button>
                    );
                })}
            </div>

            {/* Refer & Earn */}
            <div
                style={{
                    background: '#FFFFFF',
                    border: '1px solid #EFE8DF',
                    borderRadius: '14px',
                    padding: '18px 22px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '12px',
                    marginBottom: '20px',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#fff7ed', color: '#ea580c', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <FiGift size={18} />
                    </div>
                    <div>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: '#222222' }}>Refer &amp; Earn ₹50</div>
                        <div style={{ fontSize: '12.5px', color: '#64748b' }}>
                            Share your code: <strong style={{ color: '#222222' }}>{user.referralCode || 'LOADING...'}</strong>
                        </div>
                    </div>
                </div>
                <button
                    type="button"
                    className="fe-secondary-btn"
                    onClick={handleCopyReferral}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                    <FiCopy size={14} /> Copy Code
                </button>
            </div>

            {/* Notification Helper (single unified section) */}
            <div style={{ marginBottom: '20px' }}>
                <MobileNotificationDebug user={user} updateUser={updateUser} />
            </div>

            {/* Logout */}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                    type="button"
                    onClick={handleLogout}
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '10px 18px',
                        borderRadius: '10px',
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        color: '#dc2626',
                        fontSize: '13.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                    }}
                >
                    <FiLogOut size={15} /> Log Out
                </button>
            </div>

            {/* Interactive Map Location Picker Modal */}
            <LocationPickerModal
                isOpen={showLocationPicker}
                onClose={() => setShowLocationPicker(false)}
            />
        </div>
    );
};

export default Profile;
