import React, { useState, useEffect } from 'react';
import { FiX, FiHome, FiBriefcase, FiMapPin, FiCrosshair } from 'react-icons/fi';
const LocationPickerModal = React.lazy(() => import('./LocationPickerModal'));
import './SavedAddresses.css';

const ADDRESS_TYPES = [
    { id: 'Home', label: 'Home', icon: FiHome },
    { id: 'Work', label: 'Work', icon: FiBriefcase },
    { id: 'Other', label: 'Other', icon: FiMapPin },
];

const emptyForm = (user) => ({
    fullName: user?.username || '',
    mobileNumber: (user?.phone || '').replace(/\D/g, '').slice(-10),
    houseFlatBuilding: '',
    areaStreetLocality: '',
    landmark: '',
    city: '',
    state: '',
    pincode: '',
    addressType: 'Home',
    deliveryInstructions: '',
    isDefault: false,
    lat: null,
    lng: null,
});

const AddressFormModal = ({ isOpen, onClose, onSave, initialAddress = null, user = null, saving = false }) => {
    const [form, setForm] = useState(() => emptyForm(user));
    const [errors, setErrors] = useState({});
    const [showMap, setShowMap] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setErrors({});
        if (initialAddress) {
            setForm({
                fullName: initialAddress.fullName || '',
                mobileNumber: initialAddress.mobileNumber || '',
                houseFlatBuilding: initialAddress.houseFlatBuilding || '',
                areaStreetLocality: initialAddress.areaStreetLocality || '',
                landmark: initialAddress.landmark || '',
                city: initialAddress.city || '',
                state: initialAddress.state || '',
                pincode: initialAddress.pincode || '',
                addressType: initialAddress.addressType || 'Home',
                deliveryInstructions: initialAddress.deliveryInstructions || '',
                isDefault: Boolean(initialAddress.isDefault),
                lat: initialAddress.lat ?? null,
                lng: initialAddress.lng ?? null,
            });
        } else {
            setForm(emptyForm(user));
        }
    }, [isOpen, initialAddress, user]);

    if (!isOpen) return null;

    const updateField = (key, value) => {
        setForm((prev) => ({ ...prev, [key]: value }));
        if (errors[key]) {
            setErrors((prev) => ({ ...prev, [key]: '' }));
        }
    };

    const validate = () => {
        const next = {};
        if (!form.fullName.trim() || form.fullName.trim().length < 2) {
            next.fullName = 'Please enter a valid full name.';
        }
        const digits = form.mobileNumber.replace(/\D/g, '');
        if (!/^[6-9]\d{9}$/.test(digits)) {
            next.mobileNumber = 'Enter a valid 10-digit mobile number.';
        }
        if (!form.houseFlatBuilding.trim()) {
            next.houseFlatBuilding = 'House / Flat / Building is required.';
        }
        if (!form.areaStreetLocality.trim()) {
            next.areaStreetLocality = 'Area / Street / Locality is required.';
        }
        if (!form.city.trim()) {
            next.city = 'City is required.';
        }
        if (!form.state.trim()) {
            next.state = 'State is required.';
        }
        const pin = form.pincode.replace(/\D/g, '');
        if (!/^\d{6}$/.test(pin)) {
            next.pincode = 'Enter a valid 6-digit pincode.';
        }
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!validate()) return;
        onSave({
            ...form,
            fullName: form.fullName.trim(),
            mobileNumber: form.mobileNumber.replace(/\D/g, ''),
            houseFlatBuilding: form.houseFlatBuilding.trim(),
            areaStreetLocality: form.areaStreetLocality.trim(),
            landmark: form.landmark.trim(),
            city: form.city.trim(),
            state: form.state.trim(),
            pincode: form.pincode.replace(/\D/g, ''),
            deliveryInstructions: form.deliveryInstructions.trim(),
        });
    };

    const handleMapPicked = ({ lat, lng, displayName, addressDetails }) => {
        setShowMap(false);
        const ad = addressDetails || {};
        const parts = String(displayName || '').split(',').map((s) => s.trim()).filter(Boolean);
        const pinMatch = String(displayName || '').match(/\b(\d{6})\b/);

        const autoHouse = [ad.house_number, ad.building, ad.amenity].filter(Boolean).join(', ');
        const autoArea = [ad.road, ad.neighbourhood, ad.suburb || ad.quarter].filter(Boolean).join(', ');
        const autoCity = ad.city || ad.town || ad.village || ad.state_district || (parts.length >= 3 ? parts[parts.length - 3] : '');
        const autoState = ad.state || (parts.length >= 2 ? parts[parts.length - 2].replace(/\d+/g, '').trim() : '');
        const autoPin = ad.postcode ? String(ad.postcode).replace(/\D/g, '').slice(0, 6) : (pinMatch ? pinMatch[1] : '');

        setForm((prev) => ({
            ...prev,
            houseFlatBuilding: autoHouse || prev.houseFlatBuilding,
            areaStreetLocality: autoArea || parts.slice(0, 2).join(', ') || prev.areaStreetLocality,
            city: autoCity || prev.city,
            state: autoState || prev.state,
            pincode: autoPin || prev.pincode,
            lat: lat ?? prev.lat,
            lng: lng ?? prev.lng,
        }));
        setErrors((prev) => ({
            ...prev,
            areaStreetLocality: '',
            city: '',
            state: '',
            pincode: '',
            ...(autoHouse ? { houseFlatBuilding: '' } : {})
        }));
    };

    return (
        <>
            <div className="fe-addr-modal-backdrop" onClick={onClose}>
                <div className="fe-addr-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={initialAddress ? 'Edit Address' : 'Add New Address'}>
                    <div className="fe-addr-modal-head">
                        <h3>{initialAddress ? 'Edit Delivery Address' : 'Add New Delivery Address'}</h3>
                        <button type="button" className="fe-addr-modal-close" onClick={onClose} aria-label="Close">
                            <FiX />
                        </button>
                    </div>

                    <form className="fe-addr-form" onSubmit={handleSubmit} noValidate>
                        <div className="fe-addr-map-strip">
                            <span>Want to auto-fill using GPS &amp; map pin?</span>
                            <button type="button" className="fe-addr-map-btn" onClick={() => setShowMap(true)}>
                                <FiCrosshair size={13} /> Pick on Map
                            </button>
                        </div>

                        <div className="fe-addr-field">
                            <label>Save Address As *</label>
                            <div className="fe-addr-type-chips">
                                {ADDRESS_TYPES.map((t) => {
                                    const Icon = t.icon;
                                    return (
                                        <button
                                            key={t.id}
                                            type="button"
                                            className={`fe-addr-type-chip ${form.addressType === t.id ? 'active' : ''}`}
                                            onClick={() => updateField('addressType', t.id)}
                                        >
                                            <Icon size={14} /> {t.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="fe-addr-row-2">
                            <div className="fe-addr-field">
                                <label htmlFor="addr-fullName">Full Name *</label>
                                <input
                                    id="addr-fullName"
                                    type="text"
                                    placeholder="e.g. Sai Ram"
                                    value={form.fullName}
                                    onChange={(e) => updateField('fullName', e.target.value)}
                                    className={errors.fullName ? 'has-error' : ''}
                                />
                                {errors.fullName && <span className="fe-addr-field-err">{errors.fullName}</span>}
                            </div>

                            <div className="fe-addr-field">
                                <label htmlFor="addr-mobile">Mobile Number *</label>
                                <input
                                    id="addr-mobile"
                                    type="tel"
                                    maxLength={10}
                                    placeholder="10-digit mobile number"
                                    value={form.mobileNumber}
                                    onChange={(e) => updateField('mobileNumber', e.target.value.replace(/\D/g, ''))}
                                    className={errors.mobileNumber ? 'has-error' : ''}
                                />
                                {errors.mobileNumber && <span className="fe-addr-field-err">{errors.mobileNumber}</span>}
                            </div>
                        </div>

                        <div className="fe-addr-field">
                            <label htmlFor="addr-house">House / Flat / Building Details *</label>
                            <input
                                id="addr-house"
                                type="text"
                                placeholder="e.g. Flat 302, Sai Residency, Plot 12"
                                value={form.houseFlatBuilding}
                                onChange={(e) => updateField('houseFlatBuilding', e.target.value)}
                                className={errors.houseFlatBuilding ? 'has-error' : ''}
                            />
                            {errors.houseFlatBuilding && <span className="fe-addr-field-err">{errors.houseFlatBuilding}</span>}
                        </div>

                        <div className="fe-addr-field">
                            <label htmlFor="addr-area">Area / Street / Locality *</label>
                            <input
                                id="addr-area"
                                type="text"
                                placeholder="e.g. Madhapur, Main Road"
                                value={form.areaStreetLocality}
                                onChange={(e) => updateField('areaStreetLocality', e.target.value)}
                                className={errors.areaStreetLocality ? 'has-error' : ''}
                            />
                            {errors.areaStreetLocality && <span className="fe-addr-field-err">{errors.areaStreetLocality}</span>}
                        </div>

                        <div className="fe-addr-field">
                            <label htmlFor="addr-landmark">Landmark (Optional)</label>
                            <input
                                id="addr-landmark"
                                type="text"
                                placeholder="e.g. Near Metro Station"
                                value={form.landmark}
                                onChange={(e) => updateField('landmark', e.target.value)}
                            />
                        </div>

                        <div className="fe-addr-row-3">
                            <div className="fe-addr-field">
                                <label htmlFor="addr-city">City *</label>
                                <input
                                    id="addr-city"
                                    type="text"
                                    placeholder="e.g. Hyderabad"
                                    value={form.city}
                                    onChange={(e) => updateField('city', e.target.value)}
                                    className={errors.city ? 'has-error' : ''}
                                />
                                {errors.city && <span className="fe-addr-field-err">{errors.city}</span>}
                            </div>

                            <div className="fe-addr-field">
                                <label htmlFor="addr-state">State *</label>
                                <input
                                    id="addr-state"
                                    type="text"
                                    placeholder="e.g. Telangana"
                                    value={form.state}
                                    onChange={(e) => updateField('state', e.target.value)}
                                    className={errors.state ? 'has-error' : ''}
                                />
                                {errors.state && <span className="fe-addr-field-err">{errors.state}</span>}
                            </div>

                            <div className="fe-addr-field">
                                <label htmlFor="addr-pincode">Pincode *</label>
                                <input
                                    id="addr-pincode"
                                    type="text"
                                    maxLength={6}
                                    placeholder="6 digits"
                                    value={form.pincode}
                                    onChange={(e) => updateField('pincode', e.target.value.replace(/\D/g, ''))}
                                    className={errors.pincode ? 'has-error' : ''}
                                />
                                {errors.pincode && <span className="fe-addr-field-err">{errors.pincode}</span>}
                            </div>
                        </div>

                        <div className="fe-addr-field">
                            <label htmlFor="addr-instructions">Delivery Instructions (Optional)</label>
                            <textarea
                                id="addr-instructions"
                                rows={2}
                                placeholder="e.g. Leave at the gate, call on arrival..."
                                value={form.deliveryInstructions}
                                onChange={(e) => updateField('deliveryInstructions', e.target.value)}
                            />
                        </div>

                        <label className="fe-addr-checkbox">
                            <input
                                type="checkbox"
                                checked={form.isDefault}
                                onChange={(e) => updateField('isDefault', e.target.checked)}
                            />
                            <span>Set as my default delivery address</span>
                        </label>

                        <div className="fe-addr-modal-foot">
                            <button type="button" className="fe-addr-cancel-btn" onClick={onClose}>
                                Cancel
                            </button>
                            <button type="submit" className="fe-addr-save-btn" disabled={saving}>
                                {saving ? 'Saving...' : (initialAddress ? 'Update Address' : 'Save Address')}
                            </button>
                        </div>
                    </form>
                </div>
            </div>

            {showMap && (
                <React.Suspense fallback={null}>
                    <LocationPickerModal
                        isOpen={showMap}
                        onClose={() => setShowMap(false)}
                        onLocationPicked={handleMapPicked}
                    />
                </React.Suspense>
            )}
        </>
    );
};

export default AddressFormModal;
