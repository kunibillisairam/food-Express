import React, { useContext, useState, useEffect } from 'react';
import { CartContext, getItemLineTotal } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import { FiTrash2, FiMinus, FiPlus, FiArrowRight, FiShield, FiTag } from 'react-icons/fi';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';
import { DEFAULT_OFFERS, calculateFallbackOfferDiscount } from '../data/defaultOffers';
import './CartLayout.css';

const Cart = ({ setView }) => {
    const {
        cart,
        addToCart,
        removeFromCart,
        totalAmount,
        appliedCouponCode,
        setAppliedCouponCode,
        appliedCouponDiscount,
        setAppliedCouponDiscount,
        applyFirstOrderBurgerPromo
    } = useContext(CartContext);
    const { user } = useContext(AuthContext);
    const [promoCode, setPromoCode] = useState(appliedCouponCode || '');
    const [showAllOffers, setShowAllOffers] = useState(false);
    const [availableCoupons, setAvailableCoupons] = useState([]);
    const [loadingCoupons, setLoadingCoupons] = useState(false);
    const [checkedEligibility, setCheckedEligibility] = useState(false);

    const FREE_DELIVERY_THRESHOLD = 199;
    const isFreeDelivery = totalAmount >= FREE_DELIVERY_THRESHOLD;
    const amountForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - totalAmount);
    const freeDeliveryProgress = Math.min(100, Math.round((totalAmount / FREE_DELIVERY_THRESHOLD) * 100));

    const deliveryFee = totalAmount > 0 ? (isFreeDelivery ? 0 : 29) : 0;
    const platformFee = totalAmount > 0 ? 5 : 0;
    const finalTotal = Math.max(0, totalAmount + deliveryFee + platformFee - appliedCouponDiscount);

    // Auto-apply first-order 50% OFF to 1 burger in cart if user has no Delivered orders yet
    useEffect(() => {
        if (checkedEligibility || cart.length === 0) return;

        const alreadyHasPromo = cart.some(item => item.isFirstOrderPromo);
        if (alreadyHasPromo) {
            setCheckedEligibility(true);
            return;
        }

        const burgerItem = cart.find(item =>
            /burger/i.test(`${item.name || ''} ${item.category || ''}`)
        );
        if (!burgerItem) return;

        const checkAndApply = async () => {
            setCheckedEligibility(true);
            let eligible = true;
            if (user?.username) {
                try {
                    const res = await axios.get(
                        `${API_BASE_URL}/api/offers/first-burger-eligibility/${encodeURIComponent(user.username)}`
                    );
                    eligible = Boolean(res.data?.eligible);
                } catch {
                    eligible = false;
                }
            }
            if (eligible) {
                const orig = Number(burgerItem.originalPrice || burgerItem.price || 100);
                const disc = Math.round(orig * 0.5);
                applyFirstOrderBurgerPromo(burgerItem._id || burgerItem.id, orig, disc);
            }
        };

        checkAndApply();
    }, [cart, user, checkedEligibility, applyFirstOrderBurgerPromo]);

    // Load active coupons (same source & fallback as Offers page)
    useEffect(() => {
        if (!showAllOffers || availableCoupons.length > 0) return;
        setLoadingCoupons(true);
        axios.get(`${API_BASE_URL}/api/coupons/active`)
            .then(res => {
                if (Array.isArray(res.data) && res.data.length > 0) {
                    setAvailableCoupons(res.data);
                } else {
                    setAvailableCoupons(DEFAULT_OFFERS);
                }
            })
            .catch(() => setAvailableCoupons(DEFAULT_OFFERS))
            .finally(() => setLoadingCoupons(false));
    }, [showAllOffers, availableCoupons.length]);

    const applyCouponByCode = async (rawCode) => {
        const clean = (rawCode || '').trim().toUpperCase();
        if (!clean) return;

        // 1. Try backend coupon validation first (Admin-created MongoDB coupons)
        try {
            const res = await axios.get(`${API_BASE_URL}/api/coupons/${encodeURIComponent(clean)}/validate`, {
                params: { orderAmount: totalAmount, username: user?.username || '' }
            });
            if (res.data?.valid) {
                const discountVal = Number(res.data.discount || 0);
                setAppliedCouponDiscount(discountVal);
                setAppliedCouponCode(clean);
                setPromoCode(clean);
                setShowAllOffers(false);
                toast.success(`Coupon ${clean} applied! You saved ₹${discountVal}`);
                return;
            }
        } catch {
            // Fall through to shared default offer check if not found in DB
        }

        // 2. Fallback to shared DEFAULT_OFFERS shown on Offers page
        const fallback = DEFAULT_OFFERS.find(o => o.code === clean);
        if (fallback) {
            const result = calculateFallbackOfferDiscount(fallback, totalAmount);
            if (result.valid) {
                setAppliedCouponDiscount(result.discount);
                setAppliedCouponCode(clean);
                setPromoCode(clean);
                setShowAllOffers(false);
                toast.success(`Offer ${clean} applied! You saved ₹${result.discount}`);
            } else {
                toast.error(result.message);
            }
            return;
        }

        toast.error('Invalid or expired coupon code');
    };

    const handleRemoveCoupon = () => {
        setAppliedCouponCode('');
        setAppliedCouponDiscount(0);
        setPromoCode('');
        toast('Coupon removed', { icon: 'ℹ️' });
    };

    const removeItemCompletely = (item) => {
        const id = item._id || item.id;
        for (let i = 0; i < item.qty; i++) {
            removeFromCart(id);
        }
    };

    if (cart.length === 0) {
        return (
            <div className="fe-cart-empty">
                <h2>Your Cart is Empty</h2>
                <p>Add delicious dishes from FoodExpress to start your order.</p>
                <button type="button" className="fe-cart-primary-btn" onClick={() => setView('home')}>
                    Browse Menu
                </button>
            </div>
        );
    }

    const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);

    return (
        <div className="fe-cart-page">
            <h1 className="fe-page-heading">Your Cart</h1>

            {/* Free Delivery Progress Banner (Zepto / Minutes style) */}
            <div className={`fe-free-del-banner ${isFreeDelivery ? 'unlocked' : ''}`}>
                <div className="fe-free-del-top">
                    {isFreeDelivery ? (
                        <span>🎉 <strong>Yay!</strong> You unlocked <strong>FREE Delivery</strong></span>
                    ) : (
                        <span>
                            🚚 Add <strong>₹{amountForFreeDelivery}</strong> more to get <strong>FREE Delivery</strong>
                        </span>
                    )}
                    {!isFreeDelivery && (
                        <button type="button" className="fe-free-del-add" onClick={() => setView('home')}>
                            + Add items
                        </button>
                    )}
                </div>
                <div className="fe-free-del-track">
                    <div
                        className="fe-free-del-fill"
                        style={{ width: `${freeDeliveryProgress}%` }}
                    />
                </div>
            </div>

            <div className="fe-cart-grid">
                {/* Left: Cart Items */}
                <div className="fe-cart-card">
                    <div className="fe-cart-list">
                        {cart.map((item) => {
                            const id = item._id || item.id;
                            return (
                                <div key={id} className="fe-cart-row">
                                    <img
                                        src={item.imageUrl || item.image || '/images/veg_pizza.png'}
                                        alt={item.name}
                                        className="fe-cart-thumb"
                                    />
                                    <div className="fe-cart-meta">
                                        <div className="fe-cart-name">{item.name}</div>
                                        <div className="fe-cart-sub">{item.category || 'Regular'}</div>
                                    </div>
                                    <div className="fe-cart-qty">
                                        <button type="button" aria-label="Decrease" onClick={() => removeFromCart(id)}>
                                            <FiMinus />
                                        </button>
                                        <span>{item.qty}</span>
                                        <button type="button" aria-label="Increase" onClick={() => addToCart(item)}>
                                            <FiPlus />
                                        </button>
                                    </div>
                                    <div className="fe-cart-price" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '1px' }}>
                                        {item.originalPrice && item.originalPrice > item.price ? (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <span style={{ textDecoration: 'line-through', color: '#999999', fontSize: '12px', fontWeight: 400 }}>
                                                    ₹{item.originalPrice * item.qty}
                                                </span>
                                                <span style={{ color: '#F47721', fontWeight: 700, fontSize: '14px' }}>
                                                    ₹{getItemLineTotal(item)}
                                                </span>
                                            </div>
                                        ) : (
                                            <span>₹{getItemLineTotal(item)}</span>
                                        )}
                                        {item.discountLabel && (
                                            <span style={{ fontSize: '10px', fontWeight: 600, color: '#299B55', whiteSpace: 'nowrap' }}>
                                                {item.discountLabel}
                                            </span>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        className="fe-cart-remove"
                                        aria-label="Remove item"
                                        onClick={() => removeItemCompletely(item)}
                                    >
                                        <FiTrash2 />
                                    </button>
                                </div>
                            );
                        })}
                    </div>

                    <div className="fe-promo-section">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                            <label htmlFor="fe-promo-input" style={{ marginBottom: 0 }}>Apply Promo Code</label>
                            <button
                                type="button"
                                onClick={() => setShowAllOffers(prev => !prev)}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: '#F47721',
                                    fontSize: '12.5px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    padding: 0
                                }}
                            >
                                {showAllOffers ? 'Hide offers' : 'View all →'}
                            </button>
                        </div>

                        <div className="fe-promo-row">
                            <input
                                id="fe-promo-input"
                                type="text"
                                placeholder="Enter code"
                                value={promoCode}
                                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                            />
                            <button type="button" onClick={() => applyCouponByCode(promoCode)}>Apply</button>
                        </div>

                        {appliedCouponCode && (
                            <div className="fe-promo-applied" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span>Applied: {appliedCouponCode} (-₹{appliedCouponDiscount})</span>
                                <button
                                    type="button"
                                    onClick={handleRemoveCoupon}
                                    style={{ background: 'none', border: 'none', color: '#D94B4B', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                                >
                                    Remove
                                </button>
                            </div>
                        )}

                        {showAllOffers && (
                            <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                {loadingCoupons ? (
                                    <div style={{ fontSize: '12.5px', color: '#777777' }}>Loading available offers...</div>
                                ) : availableCoupons.map((c) => (
                                    <button
                                        key={c._id || c.code}
                                        type="button"
                                        onClick={() => applyCouponByCode(c.code)}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: '10px',
                                            textAlign: 'left',
                                            background: '#FFF6EB',
                                            border: '1px dashed #E8C5A0',
                                            borderRadius: '8px',
                                            padding: '10px 12px',
                                            cursor: 'pointer',
                                            fontFamily: 'inherit'
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                            <FiTag style={{ color: '#F47721', flexShrink: 0 }} />
                                            <div>
                                                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#F47721' }}>{c.code}</div>
                                                <div style={{ fontSize: '11.5px', color: '#555555' }}>
                                                    {c.description || (c.discountType === 'percentage' ? `Flat ${c.discountValue}% OFF` : `Flat ₹${c.discountValue} OFF`)}
                                                </div>
                                            </div>
                                        </div>
                                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#F47721', whiteSpace: 'nowrap' }}>
                                            Apply
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right: Order Summary */}
                <div className="fe-summary-card">
                    <h2>Order Summary</h2>
                    <div className="fe-summary-row">
                        <span>Items ({totalQty})</span>
                        <span>₹{totalAmount}</span>
                    </div>
                    <div className="fe-summary-row">
                        <span>Delivery Fee</span>
                        {isFreeDelivery ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ textDecoration: 'line-through', color: '#999999', fontSize: '12px' }}>₹29</span>
                                <span style={{ color: '#299B55', fontWeight: 700 }}>FREE</span>
                            </span>
                        ) : (
                            <span>₹{deliveryFee}</span>
                        )}
                    </div>
                    <div className="fe-summary-row">
                        <span>Platform Fee</span>
                        <span>₹{platformFee}</span>
                    </div>
                    {appliedCouponDiscount > 0 && (
                        <div className="fe-summary-row fe-discount">
                            <span>Discount ({appliedCouponCode})</span>
                            <span>-₹{appliedCouponDiscount}</span>
                        </div>
                    )}
                    <div className="fe-summary-divider" />
                    <div className="fe-summary-total">
                        <span>Total</span>
                        <span>₹{finalTotal}</span>
                    </div>

                    <button
                        type="button"
                        className="fe-cart-primary-btn fe-full-btn"
                        onClick={() => {
                            if (!user) {
                                toast.error('Please login to proceed to checkout');
                                setView('login');
                            } else {
                                setView('payment');
                            }
                        }}
                    >
                        Proceed to Pay <FiArrowRight />
                    </button>

                    <div className="fe-secure-note">
                        <FiShield />
                        <span>Your payment is secure &amp; encrypted</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Cart;
