import React, { useState, useEffect, useRef, useContext } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { FiX, FiSearch, FiCrosshair, FiMapPin, FiCheck, FiArrowLeft, FiTrash2, FiHome, FiBriefcase } from 'react-icons/fi';
import { AuthContext } from '../context/AuthContext';
import { toast } from 'react-hot-toast';
import './LocationPickerModal.css';

// Custom crisp orange SVG pin (avoids broken default Leaflet PNG paths in Vite builds)
const orangePinIcon = L.divIcon({
    className: 'fe-custom-map-pin',
    html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#F47721;transform:rotate(-45deg);border:3px solid #FFFFFF;box-shadow:0 3px 10px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;background:#FFFFFF;border-radius:50%;transform:rotate(45deg);"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
});

const MapController = ({ center }) => {
    const map = useMap();
    useEffect(() => {
        if (center && Array.isArray(center) && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
            map.flyTo(center, Math.max(map.getZoom(), 16), { duration: 0.7 });
        }
    }, [center, map]);
    return null;
};

const MapClickHandler = ({ onPick }) => {
    useMapEvents({
        click(e) {
            onPick(e.latlng.lat, e.latlng.lng);
        },
    });
    return null;
};

const LocationPickerModal = ({ isOpen, onClose, onAddressSaved, onLocationPicked = null }) => {
    const { user, updateUser } = useContext(AuthContext);

    const [step, setStep] = useState('map'); // 'map' | 'details'
    const [coords, setCoords] = useState(null); // [lat, lng]
    const [mapCenter, setMapCenter] = useState([20.5937, 78.9629]); // India overview until GPS/search
    const [hasPickedLocation, setHasPickedLocation] = useState(false);

    const [searchQuery, setSearchQuery] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [searching, setSearching] = useState(false);

    const [locating, setLocating] = useState(false);
    const [geocoding, setGeocoding] = useState(false);
    const [locationError, setLocationError] = useState('');
    const [resolvedAddress, setResolvedAddress] = useState('');
    const [resolvedAddressDetails, setResolvedAddressDetails] = useState(null);

    // Address Details form
    const [fullAddress, setFullAddress] = useState('');
    const [houseNo, setHouseNo] = useState('');
    const [building, setBuilding] = useState('');
    const [floor, setFloor] = useState('');
    const [landmark, setLandmark] = useState('');
    const [receiverName, setReceiverName] = useState(user?.username || '');
    const [phone, setPhone] = useState(user?.phone || '');
    const [addrType, setAddrType] = useState('Home');

    const searchTimerRef = useRef(null);
    const savedAddresses = Array.isArray(user?.savedAddresses) ? user.savedAddresses : [];

    // Close modal cleanly on Escape key
    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    // Reverse geocode coordinates -> human readable address using OpenStreetMap Nominatim
    const reverseGeocode = async (lat, lng) => {
        setGeocoding(true);
        setLocationError('');
        try {
            const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`,
                { headers: { 'Accept-Language': 'en' } }
            );
            if (!res.ok) throw new Error('Geocoding failed');
            const data = await res.json();
            const display = data?.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
            setResolvedAddress(display);
            setResolvedAddressDetails(data?.address || null);
            setFullAddress(display);
        } catch {
            setResolvedAddress(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
            setFullAddress(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
            setLocationError('Could not fetch street name automatically. You can edit the address in the next step.');
        } finally {
            setGeocoding(false);
        }
    };

    const pickCoordinates = (lat, lng) => {
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        setCoords([lat, lng]);
        setMapCenter([lat, lng]);
        setHasPickedLocation(true);
        reverseGeocode(lat, lng);
    };

    const handleUseCurrentLocation = () => {
        if (!navigator.geolocation) {
            setLocationError('Geolocation is not supported by your browser. Search or click on the map instead.');
            return;
        }
        setLocating(true);
        setLocationError('');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setLocating(false);
                pickCoordinates(pos.coords.latitude, pos.coords.longitude);
            },
            (err) => {
                setLocating(false);
                if (err.code === 1) {
                    setLocationError('Location permission denied. Please allow location access or search/click on the map.');
                } else if (err.code === 2) {
                    setLocationError('GPS signal unavailable. Please search or pick your location manually on the map.');
                } else if (err.code === 3) {
                    setLocationError('Location request timed out. Please try again or pick manually on the map.');
                } else {
                    setLocationError('Unable to detect your location. Please search or pick on the map.');
                }
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
        );
    };

    // Debounced Nominatim location search
    useEffect(() => {
        if (!isOpen) return;
        const q = searchQuery.trim();
        if (q.length < 3) {
            setSuggestions([]);
            return;
        }
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        searchTimerRef.current = setTimeout(async () => {
            setSearching(true);
            try {
                const res = await fetch(
                    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&addressdetails=1&limit=6`,
                    { headers: { 'Accept-Language': 'en' } }
                );
                if (!res.ok) throw new Error('Search failed');
                const data = await res.json();
                setSuggestions(Array.isArray(data) ? data : []);
            } catch {
                setSuggestions([]);
            } finally {
                setSearching(false);
            }
        }, 400);

        return () => {
            if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        };
    }, [searchQuery, isOpen]);

    // Sync receiver name / phone when user changes
    useEffect(() => {
        if (isOpen) {
            setStep('map');
            setLocationError('');
            setReceiverName(prev => prev || user?.username || '');
            setPhone(prev => prev || user?.phone || '');
            // Trigger GPS automatically when opening without saved coords
            if (!hasPickedLocation) {
                handleUseCurrentLocation();
            }
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleSelectSuggestion = (place) => {
        const lat = parseFloat(place.lat);
        const lng = parseFloat(place.lon);
        setSearchQuery('');
        setSuggestions([]);
        setCoords([lat, lng]);
        setMapCenter([lat, lng]);
        setHasPickedLocation(true);
        setResolvedAddress(place.display_name);
        setResolvedAddressDetails(place.address || null);
        setFullAddress(place.display_name);
    };

    const handleConfirmLocation = () => {
        if (!hasPickedLocation || !coords) {
            toast.error('Please pick a location on the map or use Current Location first.');
            return;
        }
        // When opened from AddressFormModal ("Pick on Map"), immediately return the picked location
        // instead of opening a second "Enter Address Details" form.
        if (typeof onLocationPicked === 'function') {
            onLocationPicked({
                lat: coords[0],
                lng: coords[1],
                displayName: resolvedAddress,
                addressDetails: resolvedAddressDetails || {}
            });
            onClose();
            return;
        }
        setStep('details');
    };

    const handleSaveAddress = async (e) => {
        e.preventDefault();
        if (!fullAddress.trim()) {
            toast.error('Full delivery address is required.');
            return;
        }
        if (!houseNo.trim()) {
            toast.error('Please enter your House / Flat / Door Number.');
            return;
        }

        const formatted = [
            houseNo.trim(),
            building.trim(),
            floor.trim() ? `Floor ${floor.trim()}` : '',
            landmark.trim() ? `Near ${landmark.trim()}` : '',
            fullAddress.trim()
        ].filter(Boolean).join(', ');

        const newEntry = {
            id: `addr_${Date.now()}`,
            type: addrType,
            fullAddress: formatted,
            houseNo: houseNo.trim(),
            building: building.trim(),
            floor: floor.trim(),
            landmark: landmark.trim(),
            receiverName: receiverName.trim() || user?.username || '',
            phone: phone.trim() || user?.phone || '',
            lat: coords ? coords[0] : null,
            lng: coords ? coords[1] : null,
            isDefault: true
        };

        const updatedList = [
            newEntry,
            ...savedAddresses.map(a => ({ ...a, isDefault: false }))
        ].slice(0, 10);

        if (user) {
            await updateUser({
                address: formatted,
                savedAddresses: updatedList
            });
        } else {
            localStorage.setItem('selectedDeliveryAddress', formatted);
        }

        toast.success('Delivery address saved!');
        if (onAddressSaved) onAddressSaved(formatted, newEntry);
        onClose();
    };

    const handleSelectSavedAddress = async (addr) => {
        const updatedList = savedAddresses.map(a => ({
            ...a,
            isDefault: a.id === addr.id
        }));
        if (user) {
            await updateUser({
                address: addr.fullAddress,
                savedAddresses: updatedList
            });
        }
        toast.success(`Delivering to ${addr.type}`);
        if (onAddressSaved) onAddressSaved(addr.fullAddress, addr);
        onClose();
    };

    const handleDeleteSavedAddress = async (id) => {
        const updatedList = savedAddresses.filter(a => a.id !== id);
        if (user) {
            await updateUser({ savedAddresses: updatedList });
        }
        toast('Address deleted', { icon: '🗑️' });
    };

    return (
        <div className="fe-loc-backdrop" onClick={onClose}>
            <div
                className="fe-loc-modal"
                role="dialog"
                aria-modal="true"
                aria-label={step === 'map' ? 'Select Delivery Location' : 'Enter Address Details'}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="fe-loc-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {step === 'details' && (
                            <button type="button" className="fe-loc-back" onClick={() => setStep('map')} aria-label="Back to map">
                                <FiArrowLeft />
                            </button>
                        )}
                        <h2>{step === 'map' ? 'Select Delivery Location' : 'Enter Address Details'}</h2>
                    </div>
                    <button type="button" className="fe-loc-close" onClick={onClose} aria-label="Close">
                        <FiX />
                    </button>
                </div>

                {step === 'map' ? (
                    <div className="fe-loc-map-view">
                        {/* Search Input */}
                        <div className="fe-loc-search-bar">
                            <FiSearch className="fe-loc-search-icon" />
                            <input
                                type="text"
                                placeholder="Search area, street, landmark, or city..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            {searching && <span className="fe-loc-searching">Searching...</span>}

                            {suggestions.length > 0 && (
                                <div className="fe-loc-suggestions">
                                    {suggestions.map((place) => (
                                        <button
                                            key={place.place_id}
                                            type="button"
                                            className="fe-loc-suggestion-item"
                                            onClick={() => handleSelectSuggestion(place)}
                                        >
                                            <FiMapPin />
                                            <span>{place.display_name}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Interactive Leaflet Map */}
                        <div className="fe-loc-map-wrap">
                            <MapContainer
                                center={mapCenter}
                                zoom={coords ? 16 : 5}
                                scrollWheelZoom={true}
                                className="fe-leaflet-container"
                            >
                                <TileLayer
                                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                                />
                                <MapController center={mapCenter} />
                                <MapClickHandler onPick={pickCoordinates} />
                                {coords && (
                                    <Marker
                                        position={coords}
                                        icon={orangePinIcon}
                                        draggable={true}
                                        eventHandlers={{
                                            dragend(e) {
                                                const pos = e.target.getLatLng();
                                                pickCoordinates(pos.lat, pos.lng);
                                            }
                                        }}
                                    />
                                )}
                            </MapContainer>

                            <button
                                type="button"
                                className="fe-gps-float-btn"
                                onClick={handleUseCurrentLocation}
                                disabled={locating}
                            >
                                <FiCrosshair />
                                <span>{locating ? 'Detecting GPS...' : 'Use Current Location'}</span>
                            </button>
                        </div>

                        {locationError && (
                            <div className="fe-loc-error">{locationError}</div>
                        )}

                        {/* Selected Address Preview + Confirm Button */}
                        <div className="fe-loc-footer">
                            <div className="fe-loc-preview">
                                <FiMapPin className="fe-loc-pin-icon" />
                                <div>
                                    <div className="fe-loc-preview-title">
                                        {geocoding ? 'Fetching address...' : hasPickedLocation ? 'Selected Location' : 'Click map or use GPS'}
                                    </div>
                                    <div className="fe-loc-preview-addr">
                                        {resolvedAddress || 'Drag the pin or search for your exact delivery spot.'}
                                    </div>
                                </div>
                            </div>
                            <button
                                type="button"
                                className="fe-loc-confirm-btn"
                                disabled={!hasPickedLocation || geocoding}
                                onClick={handleConfirmLocation}
                            >
                                <FiCheck /> Confirm Location
                            </button>
                        </div>

                        {/* Saved Addresses List */}
                        {savedAddresses.length > 0 && (
                            <div className="fe-saved-list">
                                <div className="fe-saved-title">Saved Addresses</div>
                                {savedAddresses.map((addr) => (
                                    <div key={addr.id} className="fe-saved-item">
                                        <button
                                            type="button"
                                            className="fe-saved-select"
                                            onClick={() => handleSelectSavedAddress(addr)}
                                        >
                                            <span className="fe-saved-type-icon">
                                                {addr.type === 'Work' ? <FiBriefcase /> : <FiHome />}
                                            </span>
                                            <div>
                                                <div className="fe-saved-type">
                                                    {addr.type} {addr.isDefault && <span className="fe-default-pill">DEFAULT</span>}
                                                </div>
                                                <div className="fe-saved-addr">{addr.fullAddress}</div>
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            className="fe-saved-del"
                                            aria-label="Delete address"
                                            onClick={() => handleDeleteSavedAddress(addr.id)}
                                        >
                                            <FiTrash2 />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                ) : (
                    <form className="fe-loc-details-form" onSubmit={handleSaveAddress}>
                        <div className="fe-loc-detail-group">
                            <label>Full Delivery Address *</label>
                            <textarea
                                rows={2}
                                value={fullAddress}
                                onChange={(e) => setFullAddress(e.target.value)}
                                required
                            />
                        </div>

                        <div className="fe-loc-row-2">
                            <div className="fe-loc-detail-group">
                                <label>House / Flat / Door No. *</label>
                                <input
                                    type="text"
                                    placeholder="e.g. 12-4-56 / Flat 302"
                                    value={houseNo}
                                    onChange={(e) => setHouseNo(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="fe-loc-detail-group">
                                <label>Apartment / Building</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Sai Residency"
                                    value={building}
                                    onChange={(e) => setBuilding(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="fe-loc-row-2">
                            <div className="fe-loc-detail-group">
                                <label>Floor (optional)</label>
                                <input
                                    type="text"
                                    placeholder="e.g. 3rd Floor"
                                    value={floor}
                                    onChange={(e) => setFloor(e.target.value)}
                                />
                            </div>
                            <div className="fe-loc-detail-group">
                                <label>Landmark (optional)</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Near Bus Stop"
                                    value={landmark}
                                    onChange={(e) => setLandmark(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="fe-loc-row-2">
                            <div className="fe-loc-detail-group">
                                <label>Receiver&apos;s Name</label>
                                <input
                                    type="text"
                                    placeholder="Full Name"
                                    value={receiverName}
                                    onChange={(e) => setReceiverName(e.target.value)}
                                />
                            </div>
                            <div className="fe-loc-detail-group">
                                <label>Phone Number</label>
                                <input
                                    type="tel"
                                    placeholder="10-digit mobile number"
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="fe-loc-detail-group">
                            <label>Save As</label>
                            <div className="fe-type-chips">
                                {['Home', 'Work', 'Other'].map((t) => (
                                    <button
                                        key={t}
                                        type="button"
                                        className={`fe-type-chip ${addrType === t ? 'active' : ''}`}
                                        onClick={() => setAddrType(t)}
                                    >
                                        {t}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <button type="submit" className="fe-loc-confirm-btn" style={{ width: '100%', marginTop: '6px' }}>
                            Save Delivery Address
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
};

export default LocationPickerModal;
