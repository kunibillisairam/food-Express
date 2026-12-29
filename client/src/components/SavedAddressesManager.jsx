import React, { useContext, useEffect, useState, useCallback } from 'react';
import { AuthContext } from '../context/AuthContext';
import {
    FiHome, FiBriefcase, FiMapPin, FiPlus, FiEdit2,
    FiTrash2, FiCheck, FiStar, FiX, FiChevronDown
} from 'react-icons/fi';
import { toast } from 'react-hot-toast';
import {
    fetchSavedAddresses,
    createSavedAddress,
    updateSavedAddress,
    setDefaultSavedAddress,
    deleteSavedAddress,
    readCachedAddresses,
    writeCachedAddresses,
    shouldShowLocalCacheNotice,
    markLocalCacheNoticeShown,
} from '../services/addressApi';
import AddressFormModal from './AddressFormModal';
import './SavedAddresses.css';

const getTypeIcon = (type) => {
    if (type === 'Work') return FiBriefcase;
    if (type === 'Other') return FiMapPin;
    return FiHome;
};

const cleanFormattedAddress = (text) =>
    String(text || '').replace(/\bNear\s+Near\s+/gi, 'Near ').trim();

const SavedAddressesManager = ({
    mode = 'profile', // 'profile' | 'checkout'
    selectedAddressId = null,
    onSelectAddress = null,
    onAddressesLoaded = null,
    heading = 'Saved Addresses',
    subtitle = 'Manage your delivery locations for faster checkout',
}) => {
    const { user, syncLocalUser } = useContext(AuthContext);
    const [addresses, setAddresses] = useState(() => readCachedAddresses(user) || []);
    const [loading, setLoading] = useState(() => {
        if (!user) return false;
        return readCachedAddresses(user) === null;
    });
    const [error, setError] = useState('');
    const [expandedId, setExpandedId] = useState(null);
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingAddress, setEditingAddress] = useState(null);
    const [saving, setSaving] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const loadAddresses = useCallback(async (retryCount = 0) => {
        if (!user) {
            setAddresses([]);
            setLoading(false);
            return;
        }

        // 1. Instant display from local device cache (zero loading wait)
        const cached = readCachedAddresses(user);
        if (cached) {
            setAddresses(cached);
            setLoading(false);
            if (onAddressesLoaded) onAddressesLoaded(cached);
            if (mode === 'checkout' && onSelectAddress && cached.length > 0 && !selectedAddressId) {
                const def = cached.find((a) => a.isDefault) || cached[0];
                onSelectAddress(def);
            }
        } else {
            setLoading(true);
        }

        // 2. Silently sync latest from MongoDB in the background
        setError('');
        try {
            const list = await fetchSavedAddresses();
            const hadLocalCache = cached !== null && cached.length > 0;

            setAddresses(list);
            writeCachedAddresses(user, list);
            if (onAddressesLoaded) onAddressesLoaded(list);
            if (mode === 'checkout' && onSelectAddress && list.length > 0 && !selectedAddressId) {
                const def = list.find((a) => a.isDefault) || list[0];
                onSelectAddress(def);
            }

            // One-time popup when DB addresses are saved onto the user's device for instant loading
            if (!hadLocalCache && list.length > 0 && shouldShowLocalCacheNotice(user)) {
                markLocalCacheNoticeShown(user);
                toast.success('Saved addresses synced to your device for instant loading!', {
                    id: 'fe-addr-local-sync',
                    duration: 4000,
                });
            }
        } catch (err) {
            // Auto-retry once if authToken arrived shortly after initial page load
            if (err.response?.status === 401 && retryCount < 1 && localStorage.getItem('authToken')) {
                setTimeout(() => loadAddresses(retryCount + 1), 350);
                return;
            }
            // Only show error banner if we have nothing cached to show
            if (!cached) {
                const msg = err.response?.data?.message || 'Could not load saved addresses. Please try again.';
                setError(msg);
            }
        } finally {
            setLoading(false);
        }
    }, [user, mode, onAddressesLoaded, onSelectAddress, selectedAddressId]);

    useEffect(() => {
        loadAddresses();
    }, [user?._id, user?.username, user?.authToken]);

    // Keep Profile/Checkout list live-synced when default changes from top navbar dropdown
    useEffect(() => {
        const handleExternalUpdate = (e) => {
            if (Array.isArray(e.detail)) {
                setAddresses(e.detail);
            }
        };
        window.addEventListener('fe-addresses-updated', handleExternalUpdate);
        return () => window.removeEventListener('fe-addresses-updated', handleExternalUpdate);
    }, []);

    const syncUserDefaultAddress = (list) => {
        const def = list.find((a) => a.isDefault) || list[0] || null;
        if (syncLocalUser) {
            syncLocalUser({ address: def ? (def.formattedAddress || '') : '' });
        }
    };

    const handleSaveAddress = async (payload) => {
        setSaving(true);
        try {
            let res;
            if (editingAddress?._id) {
                res = await updateSavedAddress(editingAddress._id, payload);
                toast.success('Address updated!');
            } else {
                res = await createSavedAddress(payload);
                toast.success('Address saved!');
            }
            const updatedList = Array.isArray(res.addresses) ? res.addresses : [];
            setAddresses(updatedList);
            writeCachedAddresses(user, updatedList);
            syncUserDefaultAddress(updatedList);
            if (onAddressesLoaded) onAddressesLoaded(updatedList);
            if (mode === 'checkout' && onSelectAddress && res.address) {
                onSelectAddress(res.address);
            }
            setShowFormModal(false);
            setEditingAddress(null);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to save address.');
        } finally {
            setSaving(false);
        }
    };

    const handleSetDefault = async (addr) => {
        try {
            const res = await setDefaultSavedAddress(addr._id);
            const updatedList = Array.isArray(res.addresses) ? res.addresses : [];
            setAddresses(updatedList);
            writeCachedAddresses(user, updatedList);
            syncUserDefaultAddress(updatedList);
            if (onAddressesLoaded) onAddressesLoaded(updatedList);
            toast.success(`${addr.addressType} address set as default`);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to update default address.');
        }
    };

    const handleConfirmDelete = async () => {
        if (!confirmDelete) return;
        setDeleting(true);
        try {
            const res = await deleteSavedAddress(confirmDelete._id);
            const updatedList = Array.isArray(res.addresses) ? res.addresses : [];
            setAddresses(updatedList);
            writeCachedAddresses(user, updatedList);
            syncUserDefaultAddress(updatedList);
            if (onAddressesLoaded) onAddressesLoaded(updatedList);

            if (mode === 'checkout' && onSelectAddress) {
                if (selectedAddressId === confirmDelete._id) {
                    const nextDefault = updatedList.find((a) => a.isDefault) || updatedList[0] || null;
                    onSelectAddress(nextDefault);
                }
            }
            toast.success('Address deleted');
            setConfirmDelete(null);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to delete address.');
        } finally {
            setDeleting(false);
        }
    };

    return (
        <section className="fe-addr-section" aria-label={heading}>
            <div className="fe-addr-header">
                <div className="fe-addr-title-group">
                    <div className="fe-addr-title-icon">
                        <FiMapPin size={18} />
                    </div>
                    <div>
                        <h2>
                            {heading}{!loading && ` (${addresses.length})`}
                        </h2>
                        <p className="fe-addr-subtitle">{subtitle}</p>
                    </div>
                </div>

                <button
                    type="button"
                    className={`fe-addr-add-btn ${addresses.length === 0 ? 'solid' : ''}`}
                    onClick={() => {
                        setEditingAddress(null);
                        setShowFormModal(true);
                    }}
                >
                    <FiPlus size={15} /> Add New Address
                </button>
            </div>

            {error && (
                <div className="fe-addr-error-banner">
                    <span>{error}</span>
                    <button type="button" className="fe-addr-link-btn" onClick={loadAddresses}>
                        Retry
                    </button>
                </div>
            )}

            {loading ? (
                <div className="fe-addr-state-box">
                    <p>Loading your saved addresses...</p>
                </div>
            ) : addresses.length === 0 ? (
                <div className="fe-addr-state-box">
                    <FiMapPin size={26} color="#C2520A" />
                    <h4>No saved addresses yet</h4>
                    <p>
                        {mode === 'checkout'
                            ? 'Add your delivery address to continue checkout. You can save multiple addresses for faster ordering next time.'
                            : 'Save your Home, Work, or other delivery addresses for one-tap checkout.'}
                    </p>
                    <button
                        type="button"
                        className="fe-addr-add-btn solid"
                        onClick={() => {
                            setEditingAddress(null);
                            setShowFormModal(true);
                        }}
                    >
                        <FiPlus size={15} /> Add Delivery Address
                    </button>
                </div>
            ) : (
                <div className="fe-addr-compact-list">
                    {addresses.map((addr) => {
                        const TypeIcon = getTypeIcon(addr.addressType);
                        const isSelected = mode === 'checkout' && selectedAddressId === addr._id;
                        const isExpanded = expandedId === addr._id;
                        const cleanFull = cleanFormattedAddress(addr.formattedAddress);
                        const shortLine = addr.houseFlatBuilding && addr.areaStreetLocality
                            ? `${addr.houseFlatBuilding}, ${addr.areaStreetLocality}`
                            : cleanFull;

                        return (
                            <article
                                key={addr._id}
                                className={`fe-addr-row-card ${isSelected ? 'is-selected' : ''} ${isExpanded ? 'is-expanded' : ''}`}
                            >
                                {/* Single-row collapsed summary — click to expand full address & actions */}
                                <button
                                    type="button"
                                    className="fe-addr-summary-row"
                                    aria-expanded={isExpanded}
                                    onClick={() => setExpandedId((prev) => (prev === addr._id ? null : addr._id))}
                                >
                                    <span className="fe-addr-type-badge">
                                        <TypeIcon size={13} /> {addr.addressType}
                                    </span>

                                    <span className="fe-addr-single-line" title={cleanFull}>
                                        {shortLine}
                                    </span>

                                    <span className="fe-addr-summary-right">
                                        {addr.isDefault && (
                                            <span className="fe-addr-default-pill">
                                                <FiStar size={10} /> Default
                                            </span>
                                        )}
                                        {isSelected && (
                                            <span className="fe-addr-selected-dot" title="Selected for delivery">
                                                <FiCheck size={12} />
                                            </span>
                                        )}
                                        <FiChevronDown
                                            size={16}
                                            className={`fe-addr-chevron ${isExpanded ? 'open' : ''}`}
                                        />
                                    </span>
                                </button>

                                {/* Expanded details & interactive actions (hidden until user clicks the row) */}
                                {isExpanded && (
                                    <div className="fe-addr-expanded-panel">
                                        <div className="fe-addr-body">
                                            <div className="fe-addr-name">{addr.fullName}</div>
                                            <div className="fe-addr-text">{cleanFull}</div>
                                            {addr.landmark && (
                                                <div className="fe-addr-phone">Landmark: {addr.landmark}</div>
                                            )}
                                            <div className="fe-addr-phone">Mobile: {addr.mobileNumber}</div>
                                            {addr.deliveryInstructions && (
                                                <div className="fe-addr-note">Note: {addr.deliveryInstructions}</div>
                                            )}
                                        </div>

                                        <div className="fe-addr-actions">
                                            <div className="fe-addr-action-group">
                                                <button
                                                    type="button"
                                                    className="fe-addr-link-btn"
                                                    onClick={() => {
                                                        setEditingAddress(addr);
                                                        setShowFormModal(true);
                                                    }}
                                                >
                                                    <FiEdit2 size={13} /> Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    className="fe-addr-link-btn danger"
                                                    onClick={() => setConfirmDelete(addr)}
                                                >
                                                    <FiTrash2 size={13} /> Delete
                                                </button>
                                                {!addr.isDefault && (
                                                    <button
                                                        type="button"
                                                        className="fe-addr-link-btn default-btn"
                                                        onClick={() => handleSetDefault(addr)}
                                                    >
                                                        <FiStar size={13} /> Set Default
                                                    </button>
                                                )}
                                            </div>

                                            {mode === 'checkout' && onSelectAddress && (
                                                <button
                                                    type="button"
                                                    className={`fe-addr-select-btn ${isSelected ? 'selected' : ''}`}
                                                    onClick={() => {
                                                        onSelectAddress(addr);
                                                        setExpandedId(null);
                                                    }}
                                                >
                                                    {isSelected ? <><FiCheck size={13} /> Selected</> : 'Deliver Here'}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}

            <AddressFormModal
                isOpen={showFormModal}
                onClose={() => {
                    setShowFormModal(false);
                    setEditingAddress(null);
                }}
                onSave={handleSaveAddress}
                initialAddress={editingAddress}
                user={user}
                saving={saving}
            />

            {/* Delete Confirmation Dialog */}
            {confirmDelete && (
                <div className="fe-addr-modal-backdrop" onClick={() => setConfirmDelete(null)}>
                    <div className="fe-addr-modal small" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Confirm delete address">
                        <div className="fe-addr-modal-head">
                            <h3>Delete Address?</h3>
                            <button type="button" className="fe-addr-modal-close" onClick={() => setConfirmDelete(null)} aria-label="Close">
                                <FiX />
                            </button>
                        </div>
                        <div className="fe-addr-form">
                            <p style={{ margin: 0, fontSize: '13.5px', color: '#444444', lineHeight: 1.5 }}>
                                Are you sure you want to delete this address?
                                {confirmDelete.isDefault && addresses.length > 1 && ' Another saved address will automatically be set as your default.'}
                            </p>
                            <div className="fe-addr-modal-foot" style={{ marginTop: '10px' }}>
                                <button type="button" className="fe-addr-cancel-btn" onClick={() => setConfirmDelete(null)}>
                                    Cancel
                                </button>
                                <button type="button" className="fe-addr-delete-btn" onClick={handleConfirmDelete} disabled={deleting}>
                                    {deleting ? 'Deleting...' : 'Delete Address'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
};

export default SavedAddressesManager;
