import React, { useContext, useState, useEffect, useRef } from 'react';
import { AuthContext } from '../context/AuthContext';
import { CartContext } from '../context/CartContext';
import {
    FiHome, FiShoppingBag, FiHeart, FiTag, FiCreditCard,
    FiUser, FiHeadphones, FiLogOut, FiGift, FiSearch,
    FiBell, FiMapPin, FiShoppingCart, FiMenu, FiX, FiShield, FiAward,
    FiCheck, FiPlus, FiChevronDown, FiBriefcase
} from 'react-icons/fi';
import { toast } from 'react-hot-toast';
const LocationPickerModal = React.lazy(() => import('./LocationPickerModal'));
import {
    fetchSavedAddresses,
    setDefaultSavedAddress,
    readCachedAddresses,
    writeCachedAddresses,
} from '../services/addressApi';
import './CustomerShell.css';

const cleanAddrText = (text) =>
    String(text || '').replace(/\bNear\s+Near\s+/gi, 'Near ').trim();

const CustomerShell = ({
    view,
    setView,
    searchTerm = '',
    setSearchTerm,
    children
}) => {
    const { user, logout, syncLocalUser } = useContext(AuthContext);
    const { cart } = useContext(CartContext);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [showLocationPicker, setShowLocationPicker] = useState(false);
    const [showAddrDropdown, setShowAddrDropdown] = useState(false);
    const [guestAddress, setGuestAddress] = useState(() => localStorage.getItem('selectedDeliveryAddress') || '');
    const [savedAddresses, setSavedAddresses] = useState(() => readCachedAddresses(user) || []);
    const [loadingAddresses, setLoadingAddresses] = useState(false);
    const [switchingAddrId, setSwitchingAddrId] = useState(null);
    const addrDropdownRef = useRef(null);

    const defaultAddr = savedAddresses.find((a) => a.isDefault) || savedAddresses[0] || null;
    const displayAddress = cleanAddrText(
        user?.address || defaultAddr?.formattedAddress || guestAddress || 'Select address'
    );

    const syncAddressesFromBackend = React.useCallback(async (retryCount = 0) => {
        if (!user) {
            setSavedAddresses([]);
            return;
        }
        const cached = readCachedAddresses(user);
        if (cached) {
            setSavedAddresses(cached);
        } else {
            setLoadingAddresses(true);
        }
        try {
            const list = await fetchSavedAddresses();
            setSavedAddresses(list);
            writeCachedAddresses(user, list);
        } catch (err) {
            if (err.response?.status === 401 && retryCount < 1 && localStorage.getItem('authToken')) {
                setTimeout(() => syncAddressesFromBackend(retryCount + 1), 350);
            }
        } finally {
            setLoadingAddresses(false);
        }
    }, [user]);

    // Sync real MongoDB addresses whenever user logs in / changes
    useEffect(() => {
        if (!user) {
            setSavedAddresses([]);
            return;
        }
        syncAddressesFromBackend();
    }, [user?._id, user?.username, user?.authToken]);

    // Live-sync when SavedAddressesManager (Profile / Checkout) adds, edits, deletes, or sets default
    useEffect(() => {
        const handleExternalUpdate = (e) => {
            if (Array.isArray(e.detail)) {
                setSavedAddresses(e.detail);
            }
        };
        window.addEventListener('fe-addresses-updated', handleExternalUpdate);
        return () => window.removeEventListener('fe-addresses-updated', handleExternalUpdate);
    }, []);

    // Close address dropdown on outside click or Escape key
    useEffect(() => {
        if (!showAddrDropdown) return;
        const onClickOutside = (e) => {
            if (addrDropdownRef.current && !addrDropdownRef.current.contains(e.target)) {
                setShowAddrDropdown(false);
            }
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setShowAddrDropdown(false);
        };
        document.addEventListener('mousedown', onClickOutside);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onClickOutside);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [showAddrDropdown]);

    const handleToggleAddrDropdown = () => {
        const nextOpen = !showAddrDropdown;
        setShowAddrDropdown(nextOpen);
        if (nextOpen && user) {
            syncAddressesFromBackend();
        }
    };

    const handleQuickSelectAddress = async (addr) => {
        const addrId = addr._id;
        const formatted = cleanAddrText(addr.formattedAddress);
        if (!addrId) return;

        setSwitchingAddrId(addrId);
        try {
            const res = await setDefaultSavedAddress(addrId);
            const updatedList = Array.isArray(res.addresses) ? res.addresses : [];
            setSavedAddresses(updatedList);
            writeCachedAddresses(user, updatedList);
            localStorage.setItem('selectedDeliveryAddress', formatted);
            setGuestAddress(formatted);
            if (syncLocalUser) {
                syncLocalUser({ address: formatted });
            }
            setShowAddrDropdown(false);
            toast.success(`Delivering to ${addr.addressType || 'selected address'}`);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to switch address.');
        } finally {
            setSwitchingAddrId(null);
        }
    };

    const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);

    const navItems = [
        { id: 'home', label: 'Home', icon: FiHome },
        { id: 'my-orders', label: 'Orders', icon: FiShoppingBag },
        { id: 'favorites', label: 'Favorites', icon: FiHeart },
        { id: 'offers', label: 'Offers', icon: FiTag },
        { id: 'wallet', label: 'Wallet', icon: FiCreditCard },
        { id: 'xp', label: 'XP & Rewards', icon: FiAward },
        { id: 'profile', label: 'Profile', icon: FiUser },
        { id: 'support', label: 'Support', icon: FiHeadphones },
    ];

    const bottomNavItems = [
        { id: 'home', label: 'Home', icon: FiHome },
        { id: 'my-orders', label: 'Orders', icon: FiShoppingBag },
        { id: 'offers', label: 'Offers', icon: FiTag },
        { id: 'favorites', label: 'Favorites', icon: FiHeart },
        { id: 'profile', label: 'Profile', icon: FiUser },
    ];

    const handleNav = (id) => {
        setMobileOpen(false);
        const protectedViews = ['my-orders', 'favorites', 'wallet', 'xp', 'profile'];
        if (protectedViews.includes(id) && !user) {
            toast('Please login or create an account to continue', { icon: '🔒' });
            setView('login');
            return;
        }
        setView(id);
    };

    const handleInvite = () => {
        if (!user) {
            setView('login');
            return;
        }
        if (user.referralCode && navigator.clipboard) {
            navigator.clipboard.writeText(user.referralCode);
            toast.success(`Referral code copied: ${user.referralCode}`);
        } else {
            setView('xp');
        }
    };

    const handleLogout = () => {
        if (window.confirm('Are you sure you want to logout?')) {
            logout();
            setView('home');
        }
    };

    return (
        <div className="fe-shell">
            {/* Mobile backdrop */}
            {mobileOpen && (
                <div className="fe-sidebar-backdrop" onClick={() => setMobileOpen(false)} />
            )}

            {/* Left Sidebar */}
            <aside className={`fe-sidebar ${mobileOpen ? 'open' : ''}`}>
                <div className="fe-sidebar-logo" onClick={() => { setView('home'); setMobileOpen(false); }}>
                    <img src="/logo.png" alt="FoodExpress" width="32" height="32" />
                    <div className="fe-logo-text-wrap">
                        <span className="fe-logo-title">Food<span>Express</span></span>
                        <span className="fe-logo-sub">Delicious, delivered</span>
                    </div>
                    <button
                        className="fe-mobile-close"
                        aria-label="Close menu"
                        onClick={(e) => { e.stopPropagation(); setMobileOpen(false); }}
                    >
                        <FiX />
                    </button>
                </div>

                <nav className="fe-sidebar-nav" aria-label="Primary navigation">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = view === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                className={`fe-nav-item ${isActive ? 'active' : ''}`}
                                onClick={() => handleNav(item.id)}
                            >
                                <Icon className="fe-nav-icon" />
                                <span>{item.label}</span>
                            </button>
                        );
                    })}

                    {user?.role === 'admin' && (
                        <>
                            <div className="fe-nav-divider" />
                            <button
                                type="button"
                                className={`fe-nav-item ${view === 'admin-orders' ? 'active' : ''}`}
                                onClick={() => { setView('admin-orders'); setMobileOpen(false); }}
                            >
                                <FiShield className="fe-nav-icon" />
                                <span>Admin Panel</span>
                            </button>
                            <button
                                type="button"
                                className={`fe-nav-item ${view === 'campaign-manager' ? 'active' : ''}`}
                                onClick={() => { setView('campaign-manager'); setMobileOpen(false); }}
                            >
                                <FiTag className="fe-nav-icon" />
                                <span>Campaigns</span>
                            </button>
                        </>
                    )}
                </nav>

                {/* Invite Friends Promo Card */}
                <div className="fe-invite-card">
                    <div className="fe-invite-icon">
                        <FiGift />
                    </div>
                    <div className="fe-invite-title">Invite friends</div>
                    <div className="fe-invite-desc">Get ₹50 off on your next order</div>
                    <button type="button" className="fe-invite-btn" onClick={handleInvite}>
                        Invite now
                    </button>
                </div>

                {/* Logout / Login */}
                {user ? (
                    <button type="button" className="fe-logout-btn" onClick={handleLogout}>
                        <FiLogOut className="fe-nav-icon" />
                        <span>Logout</span>
                    </button>
                ) : (
                    <button type="button" className="fe-logout-btn" onClick={() => setView('login')}>
                        <FiUser className="fe-nav-icon" />
                        <span>Login</span>
                    </button>
                )}
            </aside>

            {/* Right Workspace */}
            <div className="fe-workspace">
                {/* Top Header */}
                <header className="fe-topbar">
                    <div className="fe-topbar-left">
                        <button
                            type="button"
                            className="fe-hamburger"
                            aria-label="Open menu"
                            onClick={() => setMobileOpen(true)}
                        >
                            <FiMenu />
                        </button>
                        <div className="fe-location-dropdown-wrap" ref={addrDropdownRef}>
                            <button
                                type="button"
                                className="fe-location"
                                aria-expanded={showAddrDropdown}
                                aria-haspopup="listbox"
                                onClick={handleToggleAddrDropdown}
                            >
                                <FiMapPin className="fe-location-icon" />
                                <div>
                                    <div className="fe-location-label">Delivery to</div>
                                    <div className="fe-location-val">
                                        {displayAddress.slice(0, 28)}
                                        <FiChevronDown className={`fe-location-chevron ${showAddrDropdown ? 'open' : ''}`} />
                                    </div>
                                </div>
                            </button>

                            {showAddrDropdown && (
                                <div className="fe-addr-dropdown" role="listbox" aria-label="Saved delivery addresses">
                                    <div className="fe-addr-dropdown-header">Choose delivery address</div>
                                    {loadingAddresses && savedAddresses.length === 0 ? (
                                        <div className="fe-addr-dropdown-empty">
                                            Loading saved addresses...
                                        </div>
                                    ) : savedAddresses.length > 0 ? (
                                        <div className="fe-addr-dropdown-list">
                                            {savedAddresses.map((addr) => {
                                                const addrId = addr._id;
                                                const addrType = addr.addressType || 'Home';
                                                const addrLine = cleanAddrText(addr.formattedAddress);
                                                const isActive = Boolean(addr.isDefault);
                                                const TypeIcon = addrType === 'Work' ? FiBriefcase : addrType === 'Home' ? FiHome : FiMapPin;
                                                return (
                                                    <button
                                                        key={addrId || addrLine}
                                                        type="button"
                                                        role="option"
                                                        aria-selected={isActive}
                                                        disabled={switchingAddrId === addrId}
                                                        className={`fe-addr-dropdown-item ${isActive ? 'active' : ''}`}
                                                        onClick={() => handleQuickSelectAddress(addr)}
                                                    >
                                                        <span className="fe-addr-dropdown-icon">
                                                            <TypeIcon size={15} />
                                                        </span>
                                                        <span className="fe-addr-dropdown-text">
                                                            <span className="fe-addr-dropdown-type">
                                                                {addrType}
                                                                {addr.fullName ? ` • ${addr.fullName}` : ''}
                                                            </span>
                                                            <span className="fe-addr-dropdown-line">
                                                                {addrLine}
                                                            </span>
                                                        </span>
                                                        {isActive && <FiCheck className="fe-addr-dropdown-check" size={16} />}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="fe-addr-dropdown-empty">
                                            No saved addresses yet. Add one below to switch instantly.
                                        </div>
                                    )}
                                    <div className="fe-addr-dropdown-footer">
                                        <button
                                            type="button"
                                            className="fe-addr-dropdown-add"
                                            onClick={() => {
                                                setShowAddrDropdown(false);
                                                setShowLocationPicker(true);
                                            }}
                                        >
                                            <FiPlus size={15} />
                                            <span>Add / Pick New Address</span>
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="fe-search-wrap">
                        <FiSearch className="fe-search-icon" />
                        <input
                            type="text"
                            aria-label="Search dishes and categories"
                            placeholder="Search dishes, categories"
                            value={searchTerm}
                            onChange={(e) => {
                                if (setSearchTerm) setSearchTerm(e.target.value);
                                if (view !== 'home') setView('home');
                            }}
                        />
                    </div>

                    <div className="fe-topbar-right">
                        {user && (
                            <button
                                type="button"
                                className="fe-xp-pill"
                                onClick={() => setView('xp')}
                                title="View XP & convert to wallet cash"
                            >
                                <FiAward size={14} />
                                <span>{user.xp || 0} XP</span>
                            </button>
                        )}
                        <button
                            type="button"
                            className="fe-icon-btn"
                            aria-label="Notifications"
                            onClick={() => setView(user ? 'my-orders' : 'login')}
                        >
                            <FiBell />
                        </button>
                        <button
                            type="button"
                            className="fe-icon-btn fe-cart-btn"
                            aria-label="Open cart"
                            onClick={() => setView('cart')}
                        >
                            <FiShoppingCart />
                            {totalItems > 0 && <span className="fe-cart-count">{totalItems}</span>}
                        </button>
                        <button
                            type="button"
                            className="fe-user-chip"
                            onClick={() => setView(user ? 'profile' : 'login')}
                        >
                            <span className="fe-user-avatar">
                                {(user?.username || 'G').charAt(0).toUpperCase()}
                            </span>
                            <span className="fe-user-name">
                                {user ? user.username : 'Sign in'}
                            </span>
                        </button>
                    </div>
                </header>

                {/* Page Content */}
                <main className="fe-main-content">
                    {children}
                </main>
            </div>

            {/* Mobile Bottom Navigation Bar */}
            <nav className="fe-bottom-nav" aria-label="Mobile navigation">
                {bottomNavItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = view === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            className={`fe-bottom-nav-item ${isActive ? 'active' : ''}`}
                            onClick={() => handleNav(item.id)}
                        >
                            <span className="fe-bottom-nav-pill">
                                <Icon className="fe-bottom-nav-icon" />
                            </span>
                            <span className="fe-bottom-nav-label">{item.label}</span>
                        </button>
                    );
                })}
            </nav>

            {showLocationPicker && (
                <React.Suspense fallback={null}>
                    <LocationPickerModal
                        isOpen={showLocationPicker}
                        onClose={() => setShowLocationPicker(false)}
                        onAddressSaved={(addr) => {
                            setGuestAddress(addr);
                            if (user) syncAddressesFromBackend();
                        }}
                    />
                </React.Suspense>
            )}
        </div>
    );
};

export default CustomerShell;
