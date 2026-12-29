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
} from '../services/addressApi';
import AddressFormModal from './AddressFormModal';
import './SavedAddresses.css';

const getTypeIcon = (type) => {
    if (type === 'Work') return FiBriefcase;
    if (type === 'Other') return FiMapPin;
    return FiHome;
};

const SavedAddressesManager = ({
    mode = 'profile', // 'profile' | 'checkout'
    selectedAddressId = null,
    onSelectAddress = null,
    onAddressesLoaded = null,
    heading = 'Saved Addresses',
    subtitle = 'Manage your delivery locations for faster checkout',
}) => {
    const { user, syncLocalUser } = useContext(AuthContext);
    const [addresses, setAddresses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingAddress, setEditingAddress] = useState(null);
    const [saving, setSaving] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [expandedId, setExpandedId] = useState(null);

    const loadAddresses = useCallback(async (retryCount = 0) => {
        if (!user) {
            setAddresses([]);
            setLoading(false);
            return;
        }
        setLoading(true);
        setError('');
        try {
            const list = await fetchSavedAddresses();
            setAddresses(list);
            if (onAddressesLoaded) onAddressesLoaded(list);
            if (mode === 'checkout' && onSelectAddress && list.length > 0 && !selectedAddressId) {
                const def = list.find((a) => a.isDefault) || list[0];
                onSelectAddress(def);
            }
        } catch (err) {
            // Auto-retry once if authToken arrived shortly after initial page load
            if (err.response?.status === 401 && retryCount < 1 && localStorage.getItem('authToken')) {
                setTimeout(() => loadAddresses(retryCount + 1), 350);
                return;
            }
            const msg = err.response?.data?.message || 'Could not load saved addresses. Please try again.';
            setError(msg);
        } finally {
            setLoading(false);
        }
    }, [user, mode, onAddressesLoaded, onSelectAddress, selectedAddressId]);

    useEffect(() => {
        loadAddresses();
    }, [user?._id, user?.username, user?.authToken]);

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
                    className="fe-addr-add-btn"
                    onClick={() => {
                        setEditingAddress(null);
                        setShowFormModal(true);
                    }}
                >
                    <FiPlus size={14} /> Add New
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
                <div className="fe-addr-list">
                    {addresses.map((addr) => {
                        const TypeIcon = getTypeIcon(addr.addressType);
                        const isSelected = mode === 'checkout' && selectedAddressId === addr._id;
                        const isExpanded = expandedId === addr._id;
                        return (
                            <article
                                key={addr._id}
                                className={`fe-addr-row-card ${isSelected ? 'is-selected' : ''} ${isExpanded ? 'is-expanded' : ''}`}
                            >
                                {/* Compact Single-Row Summary (click to expand / collapse) */}
                                <button
                                    type="button"
                                    className="fe-addr-summary-row"
                                    aria-expanded={isExpanded}
                                    onClick={() => setExpandedId(isExpanded ? null : addr._id)}
                                >
                                    <span className="fe-addr-type-badge compact">
                                        <TypeIcon size={13} /> {addr.addressType}
                                    </span>

                                    {addr.isDefault && (
                                        <span className="fe-addr-default-pill compact">
                                            <FiStar size={10} /> Default
                                        </span>
                                    )}

                                    <span className="fe-addr-one-line">
                                        {addr.formattedAddress}
                                    </span>

                                    <span className="fe-addr-summary-right">
                                        {isSelected && (
                                            <span className="fe-addr-selected-dot">
                                                <FiCheck size={12} /> Selected
                                            </span>
                                        )}
                                        <FiChevronDown
                                            size={16}
                                            className={`fe-addr-chevron ${isExpanded ? 'open' : ''}`}
                                        />
                                    </span>
                                </button>

                                {/* Expanded Full Details & Interactive Actions (shown ONLY on click) */}
                                {isExpanded && (
                                    <div className="fe-addr-expanded">
                                        <div className="fe-addr-body">
                                            <div className="fe-addr-name">{addr.fullName}</div>
                                            <div className="fe-addr-text">{addr.formattedAddress}</div>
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

            {!loading && addresses.length > 0 && mode === 'profile' && (
                <button
                    type="button"
                    className="fe-addr-add-btn solid"
                    style={{ width: '100%', justifyContent: 'center', padding: '10px 16px', marginTop: '2px' }}
                    onClick={() => {
                        setEditingAddress(null);
                        setShowFormModal(true);
                    }}
                >
                    <FiPlus size={15} /> Add New Address
                </button>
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
