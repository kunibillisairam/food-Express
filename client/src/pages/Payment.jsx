import React, { useState, useContext, useEffect, useRef } from 'react';
import { CartContext } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import axios from 'axios';
import API_BASE_URL from '../config';
import PaymentProcessing from '../components/PaymentProcessing';
import { AnimatePresence } from 'framer-motion';
import useSound from '../hooks/useSound';
const LocationPickerModal = React.lazy(() => import('../components/LocationPickerModal'));
import SavedAddressesManager from '../components/SavedAddressesManager';
import { toast } from 'react-hot-toast';

const Payment = ({ setView }) => {
    const {
        cart,
        clearCart,
        totalAmount,
        setLastOrder,
        appliedCouponCode,
        appliedCouponDiscount
    } = useContext(CartContext);
    const { user } = useContext(AuthContext);
    const { playSound } = useSound();

    const [method, setMethod] = useState('cod');
    const [loading, setLoading] = useState(false);
    const isSubmittingRef = useRef(false);
    const [coupon, setCoupon] = useState('');
    const [discount, setDiscount] = useState(0);
    const [appliedCoupon, setAppliedCoupon] = useState(null);
    const [couponMsg, setCouponMsg] = useState('');
    const [processStatus, setProcessStatus] = useState('processing'); // 'processing', 'success', 'failure'
    const [isLocating, setIsLocating] = useState(false);
    const [useXp, setUseXp] = useState(false);
    const [useWalletWithCod, setUseWalletWithCod] = useState(false);
    const [earnedRewards, setEarnedRewards] = useState(null);

    // Payment Details State
    const [upiId, setUpiId] = useState('');
    const [cardDetails, setCardDetails] = useState({
        number: '',
        expiry: '',
        cvv: '',
        name: ''
    });
    const [errors, setErrors] = useState({});

    const [coupons, setCoupons] = useState([]);

    useEffect(() => {
        const fetchCoupons = async () => {
            try {
                const res = await axios.get(`${API_BASE_URL}/api/coupons/active`);
                setCoupons(res.data);
            } catch {
                setCoupons([]);
            }
        };
        fetchCoupons();
    }, []);

    const handleApplyCoupon = async () => {
        if (!coupon) return;
        setCouponMsg('');

        // Basic Check Before Server Call
        if (!user) {
            setCouponMsg('Please login to apply coupons');
            return;
        }

        try {
            const response = await axios.post(`${API_BASE_URL}/api/coupons/${coupon}/apply`, {
                username: user.username,
                orderAmount: totalAmount
            });

            const { success, discount: discountVal, coupon: couponDetails, message } = response.data;

            if (success) {
                setDiscount(discountVal);
                setAppliedCoupon(couponDetails.code);
                setCouponMsg(`Coupon ${couponDetails.code} applied! You saved ₹${discountVal}`);
            } else {
                setDiscount(0);
                setAppliedCoupon(null);
                setCouponMsg(message || 'Invalid Coupon');
            }
        } catch (err) {
            console.error("Coupon Apply Error", err);
            setDiscount(0);
            setAppliedCoupon(null);
            setCouponMsg(err.response?.data?.message || 'Invalid Coupon Code');
        }
    };

    // State for Saved Address Selection (MongoDB-backed)
    const [selectedAddress, setSelectedAddress] = useState(null);
    const [missingAddress, setMissingAddress] = useState('');
    const [showAddressPrompt, setShowAddressPrompt] = useState(false);
    const [walletError, setWalletError] = useState('');
    const { updateUser } = useContext(AuthContext);

    const deliveryFee = totalAmount > 0 ? (totalAmount >= 199 ? 0 : 29) : 0;
    const platformFee = totalAmount > 0 ? 5 : 0;
    const effectiveDiscount = appliedCouponDiscount || discount || 0;
    const effectiveCoupon = appliedCouponCode || appliedCoupon || '';
    const xpDiscount = useXp ? (user?.credits || 0) : 0;
    const finalAmount = Math.max(0, totalAmount + deliveryFee + platformFee - effectiveDiscount - xpDiscount);

    const handleConfirm = async () => {
        // Prevent duplicate order submissions on rapid double-clicks
        if (isSubmittingRef.current || loading) return;

        // Validation: Require a selected saved address (or legacy/guest address)
        if (!selectedAddress && (!user || !user.address) && !missingAddress) {
            toast.error('Please select or add a delivery address before placing your order.');
            const addrEl = document.getElementById('checkout-address-section');
            if (addrEl) addrEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }

        if (method === 'wallet') {
            const currentBalance = user?.walletBalance || 0;
            if (currentBalance < finalAmount) {
                setWalletError(`Insufficient balance. You need ₹${finalAmount - currentBalance} more.`);
                return;
            }
        }

        // Validation: UPI and Card
        let newErrors = {};
        if (method === 'upi') {
            if (!upiId) {
                newErrors.upiId = 'UPI ID is required';
            } else if (!/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{3,}$/.test(upiId)) {
                newErrors.upiId = 'Invalid UPI ID format';
            }
        } else if (method === 'card') {
            if (!cardDetails.number || cardDetails.number.length !== 16) {
                newErrors.cardNumber = 'Card number must be 16 digits';
            }
            if (!cardDetails.expiry || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardDetails.expiry)) {
                newErrors.cardExpiry = 'Invalid expiry (MM/YY)';
            }
            if (!cardDetails.cvv || cardDetails.cvv.length !== 3) {
                newErrors.cardCvv = 'CVV must be 3 digits';
            }
            if (!cardDetails.name) {
                newErrors.cardName = 'Cardholder name is required';
            }
        }

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            if (showAddressPrompt) setShowAddressPrompt(false); // Close prompt so user can see what's wrong
            setLoading(false);
            return;
        }

        isSubmittingRef.current = true;
        setLoading(true);
        setProcessStatus('processing');
        setWalletError('');
        setErrors({});

        try {
            // Use selected saved address snapshot (never mutable reference)
            let addressToUse = selectedAddress?.formattedAddress || user?.address || '';
            let addressSnapshot = selectedAddress ? {
                addressId: selectedAddress._id,
                fullName: selectedAddress.fullName,
                mobileNumber: selectedAddress.mobileNumber,
                houseFlatBuilding: selectedAddress.houseFlatBuilding,
                areaStreetLocality: selectedAddress.areaStreetLocality,
                landmark: selectedAddress.landmark || '',
                city: selectedAddress.city,
                state: selectedAddress.state,
                pincode: selectedAddress.pincode,
                addressType: selectedAddress.addressType || 'Home',
                deliveryInstructions: selectedAddress.deliveryInstructions || '',
                lat: selectedAddress.lat ?? null,
                lng: selectedAddress.lng ?? null,
                formattedAddress: selectedAddress.formattedAddress
            } : null;
            if (!addressToUse && missingAddress) {
                updateUser({ address: missingAddress });
                addressToUse = missingAddress;
            }

            // Deduct from Wallet if applicable
            if (method === 'wallet' && user) {
                const currentBalance = user.walletBalance || 0;
                const newBalance = currentBalance - finalAmount;

                const newTransaction = {
                    type: 'Debit',
                    amount: finalAmount,
                    description: 'Order Payment',
                    date: new Date()
                };

                const currentTransactions = user.transactions || [];
                updateUser({
                    walletBalance: newBalance,
                    transactions: [newTransaction, ...currentTransactions]
                });
            }

            const senderToken = localStorage.getItem('fcmToken');

            const orderData = {
                userName: user?.username || 'Guest',
                items: cart.map(item => ({
                    name: item.name || 'Unnamed Item',
                    price: (item.price || 0).toString(),
                    quantity: item.qty || 1,
                    image: item.imageUrl || item.image || ''
                })),
                totalAmount: finalAmount,
                status: 'Pending',
                paymentMethod: method,
                useWalletWithCod: method === 'cod' && useWalletWithCod,
                walletAmountToUse: method === 'cod' && useWalletWithCod
                    ? Math.round(Math.min(Number(user?.walletBalance || 0), finalAmount) * 100) / 100
                    : 0,
                address: addressToUse || 'No Address Provided',
                addressId: selectedAddress?._id || undefined,
                addressSnapshot: addressSnapshot || undefined,
                couponCode: effectiveCoupon,
                useXp: useXp,
                senderToken: senderToken // Pass current device token to exclude it from push
            };

            const authToken = localStorage.getItem('authToken') || '';
            const response = await axios.post(`${API_BASE_URL}/api/orders`, orderData, {
                headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
            });

            // Update rewards state for animation
            if (response.data) {
                setEarnedRewards({
                    xp: response.data.earnedXp || 0,
                    credits: response.data.earnedCredits || 0
                });
            }

            // Transition to Success Animation
            setProcessStatus('success');
            playSound('success'); // Play success sound

            // Update user state with rewards from backend
            if (response.data && user) {
                // Fetch the latest user data from server to be sure, or update from response
                // For now, let's just update the specific fields we know changed
                const newXp = (user.xp || 0) + (response.data.earnedXp || 0) - (useXp ? (response.data.xpUsed || 0) : 0);
                const newCredits = (user.credits || 0) + (response.data.earnedCredits || 0) - (useXp ? (user.credits || 0) : 0);

                // Better approach: fetch full user if possible, or trust local math
                // Since our backend returns earnedXp and earnedCredits, we use those.
                // Note: useXp might have consumed all credits.

                // Let's just use the updateUser to sync if we had a simplified response, 
                // but since we want to be accurate, let's fetch the user data.
                try {
                    const userRes = await axios.get(`${API_BASE_URL}/api/users/${user.username}`);
                    if (userRes.data) {
                        updateUser(userRes.data);
                    }
                } catch (e) {
                    console.error("Failed to sync user data", e);
                }
            }

            setTimeout(() => {
                setLastOrder({
                    ...orderData,
                    orderId: response.data._id || 'ORD-' + Date.now(),
                    displayId: 'ORD-' + (response.data._id ? response.data._id.slice(-6).toUpperCase() : 'NEW'),
                    earnedXp: response.data.earnedXp || 0,
                    earnedCredits: response.data.earnedCredits || 0,
                    estimatedTime: '25-35 mins',
                    date: new Date().toLocaleString()
                });
                clearCart();
                isSubmittingRef.current = false;
                setLoading(false);
                setProcessStatus('processing');
                setView('success');
            }, 3000);

        } catch (err) {
            console.error("Order Placement Error:", err);
            isSubmittingRef.current = false;
            setProcessStatus('failure');
            // We keep loading as true so the overlay stays visible showing the failure state
            // PaymentProcessing's onComplete handles setting loading(false) on retry
        }
    };

    const handleUseLocation = () => {
        if (!navigator.geolocation) {
            alert('Geolocation is not supported by your browser');
            return;
        }

        setIsLocating(true);
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                try {
                    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`);
                    const data = await response.json();
                    if (data.display_name) {
                        setMissingAddress(data.display_name);
                    } else {
                        alert('Could not fetch address for this location.');
                    }
                } catch (error) {
                    console.error('Error fetching address:', error);
                    alert('Error fetching address. Please try again.');
                } finally {
                    setIsLocating(false);
                }
            },
            (error) => {
                console.error('Error getting location:', error);
                alert('Error getting your location. Please check your permissions.');
                setIsLocating(false);
            }
        );
    };

    if (showAddressPrompt) {
        return (
            <React.Suspense fallback={null}>
                <LocationPickerModal
                    isOpen={showAddressPrompt}
                    onClose={() => setShowAddressPrompt(false)}
                    onAddressSaved={(savedAddr) => {
                        setMissingAddress(savedAddr);
                        setShowAddressPrompt(false);
                    }}
                />
            </React.Suspense>
        );
    }

    if (cart.length === 0 && !loading) {
        return (
            <div className="page-container fade-in" style={{ textAlign: 'center', padding: '3rem 1.25rem' }}>
                <div style={{
                    maxWidth: '420px',
                    margin: '0 auto',
                    background: '#FFFFFF',
                    border: '1px solid #EFE8DF',
                    borderRadius: '14px',
                    padding: '28px 20px'
                }}>
                    <h2 style={{ margin: '0 0 8px', color: '#222222', fontSize: '19px' }}>Your cart is empty</h2>
                    <p style={{ margin: '0 0 18px', color: '#777777', fontSize: '13px' }}>
                        Add items to your cart before proceeding to payment.
                    </p>
                    <button
                        type="button"
                        onClick={() => setView('home')}
                        style={{
                            background: '#F47721',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '10px 22px',
                            fontWeight: 600,
                            fontSize: '13.5px',
                            cursor: 'pointer'
                        }}
                    >
                        Browse Menu
                    </button>
                </div>
            </div>
        );
    }

    return (
        <>
            <AnimatePresence>
                {loading && (
                    <PaymentProcessing
                        status={processStatus}
                        method={method}
                        mode={method === 'cod' ? 'order' : 'payment'}
                        rewards={earnedRewards}
                        onComplete={(action) => {
                            if (action === 'retry') {
                                setLoading(false);
                                setProcessStatus('processing');
                            }
                        }}
                    />
                )}
            </AnimatePresence>

            <div className="page-container fade-in">
                <div className="cart-container fe-payment-container" style={{ maxWidth: '960px', margin: '1.5rem auto' }}>
                    <h2 className="page-title">Checkout &amp; Payment</h2>

                    {/* Delivery Address Selection (Zomato-inspired flow) */}
                    {user && (
                        <div
                            id="checkout-address-section"
                            style={{
                                background: '#FFFFFF',
                                border: '1px solid #EFE8DF',
                                borderRadius: '16px',
                                padding: '18px 20px',
                                marginBottom: '22px',
                            }}
                        >
                            <SavedAddressesManager
                                mode="checkout"
                                selectedAddressId={selectedAddress?._id || null}
                                onSelectAddress={(addr) => setSelectedAddress(addr)}
                                heading="1. Delivery Address"
                                subtitle={
                                    selectedAddress
                                        ? `Delivering to ${selectedAddress.addressType} (${selectedAddress.fullName})`
                                        : 'Select a saved address or add a new one to continue'
                                }
                            />
                        </div>
                    )}

                    <div className="payment-grid">
                        {/* Left Col: Payment Methods */}
                        <div>
                            <h3 style={{ marginBottom: '1rem' }}>2. Payment Method</h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                <label className={`payment-option-card ${method === 'cod' ? 'selected' : ''}`} onClick={() => { setMethod('cod'); setWalletError(''); setErrors({}); }}>
                                    <input type="radio" value="cod" checked={method === 'cod'} onChange={() => { }} />
                                    <span style={{ fontWeight: '600' }}>Cash on Delivery</span>
                                </label>

                                {method === 'cod' && user && Number(user?.walletBalance || 0) > 0 && (() => {
                                    const splitWallet = Math.round(Math.min(Number(user.walletBalance || 0), finalAmount) * 100) / 100;
                                    const splitCash = Math.max(0, Math.round((finalAmount - splitWallet) * 100) / 100);
                                    return (
                                        <div style={{
                                            marginTop: '-6px',
                                            marginLeft: '1.5rem',
                                            padding: '10px 12px',
                                            borderRadius: '10px',
                                            background: '#FFF9F2',
                                            border: '1px solid #EFE8DF',
                                            fontSize: '0.84rem'
                                        }}>
                                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, color: '#222' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={useWalletWithCod}
                                                    onChange={(e) => setUseWalletWithCod(e.target.checked)}
                                                />
                                                Use Wallet Balance (₹{Number(user.walletBalance).toFixed(2)} available)
                                            </label>
                                            {useWalletWithCod && (
                                                <div style={{ marginTop: '6px', color: '#555', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                                                    <span>Paid via Wallet: <strong style={{ color: '#299B55' }}>₹{splitWallet}</strong></span>
                                                    <span>Pay Cash on Delivery: <strong style={{ color: '#E96612' }}>₹{splitCash}</strong></span>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}

                                {user && (
                                    <label className={`payment-option-card ${method === 'wallet' ? 'selected' : ''}`} onClick={() => { setMethod('wallet'); setWalletError(''); setErrors({}); }}>
                                        <input type="radio" value="wallet" checked={method === 'wallet'} onChange={() => { }} />
                                        <div>
                                            <div style={{ fontWeight: '600' }}>Pay via Wallet</div>
                                            <div style={{ fontSize: '0.8rem', color: '#777' }}>Balance: ₹{user?.walletBalance || 0}</div>
                                            {method === 'wallet' && walletError && <div style={{ color: 'red', fontSize: '0.8rem', marginTop: '5px' }}>{walletError}</div>}
                                        </div>
                                    </label>
                                )}

                                <label className={`payment-option-card ${method === 'upi' ? 'selected' : ''}`} onClick={() => { setMethod('upi'); setWalletError(''); setErrors({}); }}>
                                    <input type="radio" value="upi" checked={method === 'upi'} onChange={() => { }} />
                                    <span style={{ fontWeight: '600' }}>UPI (GPay / PhonePe)</span>
                                </label>

                                {method === 'upi' && (
                                    <div style={{ padding: '0.5rem 0 0.5rem 2rem', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <input
                                            type="text"
                                            placeholder="Enter UPI ID (e.g. user@upi)"
                                            value={upiId}
                                            onChange={(e) => setUpiId(e.target.value)}
                                            style={{
                                                padding: '0.8rem',
                                                borderRadius: '8px',
                                                border: errors.upiId ? '1px solid red' : '1px solid #ddd',
                                                width: '100%'
                                            }}
                                        />
                                        {errors.upiId && <div style={{ color: 'red', fontSize: '0.8rem' }}>{errors.upiId}</div>}
                                    </div>
                                )}

                                <label className={`payment-option-card ${method === 'card' ? 'selected' : ''}`} onClick={() => { setMethod('card'); setWalletError(''); setErrors({}); }}>
                                    <input type="radio" value="card" checked={method === 'card'} onChange={() => { }} />
                                    <span style={{ fontWeight: '600' }}>Debit / Credit Card</span>
                                </label>

                                {method === 'card' && (
                                    <div style={{ padding: '0.5rem 0 0.5rem 2rem', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <input
                                            type="text"
                                            placeholder="Card Number (16 digits)"
                                            value={cardDetails.number}
                                            maxLength="16"
                                            onChange={(e) => setCardDetails({ ...cardDetails, number: e.target.value.replace(/\D/g, '') })}
                                            style={{
                                                padding: '0.8rem',
                                                borderRadius: '8px',
                                                border: errors.cardNumber ? '1px solid red' : '1px solid #ddd',
                                                width: '100%'
                                            }}
                                        />
                                        {errors.cardNumber && <div style={{ color: 'red', fontSize: '0.8rem' }}>{errors.cardNumber}</div>}

                                        <div style={{ display: 'flex', gap: '10px' }}>
                                            <div style={{ flex: 1 }}>
                                                <input
                                                    type="text"
                                                    placeholder="MM/YY"
                                                    value={cardDetails.expiry}
                                                    maxLength="5"
                                                    onChange={(e) => {
                                                        let val = e.target.value.replace(/[^\d/]/g, '');
                                                        if (val.length === 2 && !val.includes('/')) val += '/';
                                                        setCardDetails({ ...cardDetails, expiry: val });
                                                    }}
                                                    style={{
                                                        padding: '0.8rem',
                                                        borderRadius: '8px',
                                                        border: errors.cardExpiry ? '1px solid red' : '1px solid #ddd',
                                                        width: '100%'
                                                    }}
                                                />
                                                {errors.cardExpiry && <div style={{ color: 'red', fontSize: '0.8rem' }}>{errors.cardExpiry}</div>}
                                            </div>
                                            <div style={{ flex: 1 }}>
                                                <input
                                                    type="text"
                                                    placeholder="CVV"
                                                    value={cardDetails.cvv}
                                                    maxLength="3"
                                                    onChange={(e) => setCardDetails({ ...cardDetails, cvv: e.target.value.replace(/\D/g, '') })}
                                                    style={{
                                                        padding: '0.8rem',
                                                        borderRadius: '8px',
                                                        border: errors.cardCvv ? '1px solid red' : '1px solid #ddd',
                                                        width: '100%'
                                                    }}
                                                />
                                                {errors.cardCvv && <div style={{ color: 'red', fontSize: '0.8rem' }}>{errors.cardCvv}</div>}
                                            </div>
                                        </div>
                                        <input
                                            type="text"
                                            placeholder="Cardholder Name"
                                            value={cardDetails.name}
                                            onChange={(e) => setCardDetails({ ...cardDetails, name: e.target.value })}
                                            style={{
                                                padding: '0.8rem',
                                                borderRadius: '8px',
                                                border: errors.cardName ? '1px solid red' : '1px solid #ddd',
                                                width: '100%'
                                            }}
                                        />
                                        {errors.cardName && <div style={{ color: 'red', fontSize: '0.8rem' }}>{errors.cardName}</div>}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Right Col: Order Summary & Coupons */}
                        <div>
                            <h3 style={{ marginBottom: '1rem' }}>3. Order Summary</h3>
                            <div style={{ background: '#f8f9fa', padding: '1.5rem', borderRadius: '16px', marginBottom: '2rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                    <span>Item Total</span>
                                    <span>₹{totalAmount}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                    <span>Delivery Fee</span>
                                    <span style={{ color: deliveryFee === 0 ? '#299B55' : 'inherit', fontWeight: deliveryFee === 0 ? 700 : 400 }}>
                                        {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee}`}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                    <span>Platform Fee</span>
                                    <span>₹{platformFee}</span>
                                </div>
                                {effectiveDiscount > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', color: '#299B55', fontWeight: 600 }}>
                                        <span>Discount ({effectiveCoupon})</span>
                                        <span>- ₹{effectiveDiscount}</span>
                                    </div>
                                )}
                                <hr style={{ border: 'none', borderTop: '1px dashed #ccc', margin: '1rem 0' }} />
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '800', fontSize: '1.2rem', marginBottom: '1rem' }}>
                                    <span>To Pay</span>
                                    <span>₹{finalAmount}</span>
                                </div>

                                {user && user.credits > 0 && (
                                    <div
                                        onClick={() => setUseXp(!useXp)}
                                        className={`xp-usage-card ${useXp ? 'active' : ''}`}
                                        style={{
                                            border: useXp ? '2px solid #00f2fe' : '1px solid #ddd',
                                            background: useXp ? 'rgba(0, 242, 254, 0.05)' : '#fff',
                                            padding: '1rem',
                                            borderRadius: '16px',
                                            cursor: 'pointer',
                                            transition: 'all 0.3s ease',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            marginBottom: '1rem',
                                            position: 'relative',
                                            overflow: 'hidden'
                                        }}
                                    >
                                        {useXp && <div style={{ position: 'absolute', top: 0, left: 0, width: '4px', height: '100%', background: '#00f2fe' }} />}
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                            <div style={{
                                                width: '40px',
                                                height: '40px',
                                                borderRadius: '10px',
                                                background: 'linear-gradient(45deg, #0984e3, #6c5ce7)',
                                                display: 'flex',
                                                justifyContent: 'center',
                                                alignItems: 'center',
                                                color: 'white',
                                                fontSize: '1.2rem'
                                            }}>
                                                ⚡
                                            </div>
                                            <div>
                                                <div style={{ fontWeight: '700', fontSize: '0.9rem' }}>Use XP Credits</div>
                                                <div style={{ fontSize: '0.75rem', color: '#666' }}>Available: {user.credits} CR (₹{user.credits})</div>
                                            </div>
                                        </div>
                                        <div style={{
                                            width: '24px',
                                            height: '24px',
                                            borderRadius: '50%',
                                            border: '2px solid' + (useXp ? '#00f2fe' : '#ddd'),
                                            display: 'flex',
                                            justifyContent: 'center',
                                            alignItems: 'center',
                                            background: useXp ? '#00f2fe' : 'transparent'
                                        }}>
                                            {useXp && <span style={{ color: 'white', fontSize: '12px' }}>✓</span>}
                                        </div>
                                    </div>
                                )}

                                {/* XP EARNINGS INDICATOR */}
                                {finalAmount >= 100 && (
                                    <div style={{
                                        background: 'linear-gradient(90deg, #0f0c29, #302b63)',
                                        padding: '12px',
                                        borderRadius: '12px',
                                        marginTop: '15px',
                                        border: '1px solid rgba(0, 242, 254, 0.3)',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: '5px'
                                    }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span style={{ fontSize: '0.7rem', color: '#00f2fe', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '1px' }}>FoodExpress Rewards</span>
                                            <span style={{ fontSize: '0.7rem', color: 'white', opacity: 0.6 }}>PROMO ACTIVE</span>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <div style={{ color: 'white', fontSize: '0.9rem', fontWeight: 'bold' }}>
                                                +{10 + Math.floor((finalAmount - 100.1) / 50) * 5} XP
                                            </div>
                                            <div style={{ color: '#00f2fe', fontSize: '0.9rem', fontWeight: 'bold' }}>
                                                +{(10 + Math.floor((finalAmount - 100.1) / 50) * 5) / 10} CR
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="payment-actions-mobile">
                        <button className="nav-btn" onClick={() => setView('cart')} style={{ border: '1px solid #ccc' }}>Back to Cart</button>
                        <button
                            className="action-btn"
                            style={{ padding: '1rem 3rem', opacity: loading ? 0.7 : 1 }}
                            onClick={handleConfirm}
                            disabled={loading}
                        >
                            {loading ? 'Processing...' : `Place Order (₹${finalAmount})`}
                        </button>
                    </div>

                </div>
            </div>
        </>
    );
};

export default Payment;
