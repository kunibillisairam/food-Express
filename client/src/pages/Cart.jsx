import React, { useContext, useState } from 'react';
import { CartContext, getItemLineTotal } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import { FiTrash2, FiMinus, FiPlus, FiArrowRight, FiShield } from 'react-icons/fi';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';
import './CartLayout.css';

const Cart = ({ setView }) => {
    const { cart, addToCart, removeFromCart, totalAmount } = useContext(CartContext);
    const { user } = useContext(AuthContext);
    const [promoCode, setPromoCode] = useState('');
    const [discount, setDiscount] = useState(0);
    const [appliedCode, setAppliedCode] = useState('');

    const FREE_DELIVERY_THRESHOLD = 199;
    const isFreeDelivery = totalAmount >= FREE_DELIVERY_THRESHOLD;
    const amountForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - totalAmount);
    const freeDeliveryProgress = Math.min(100, Math.round((totalAmount / FREE_DELIVERY_THRESHOLD) * 100));

    const deliveryFee = totalAmount > 0 ? (isFreeDelivery ? 0 : 29) : 0;
    const platformFee = totalAmount > 0 ? 5 : 0;
    const finalTotal = Math.max(0, totalAmount + deliveryFee + platformFee - discount);

    const handleApplyPromo = async () => {
        const clean = promoCode.trim().toUpperCase();
        if (!clean) return;
        try {
            const res = await axios.get(`${API_BASE_URL}/api/coupons/${clean}/validate`, {
                params: { orderAmount: totalAmount }
            });
            if (res.data?.valid) {
                setDiscount(res.data.discount || 0);
                setAppliedCode(clean);
                toast.success(`Coupon ${clean} applied!`);
            } else {
                toast.error(res.data?.message || 'Invalid coupon code');
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Invalid or expired coupon code');
        }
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
                        <label htmlFor="fe-promo-input">Apply Promo Code</label>
                        <div className="fe-promo-row">
                            <input
                                id="fe-promo-input"
                                type="text"
                                placeholder="Enter code"
                                value={promoCode}
                                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                            />
                            <button type="button" onClick={handleApplyPromo}>Apply</button>
                        </div>
                        {appliedCode && (
                            <div className="fe-promo-applied">Applied: {appliedCode} (-₹{discount})</div>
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
                    {discount > 0 && (
                        <div className="fe-summary-row fe-discount">
                            <span>Discount ({appliedCode})</span>
                            <span>-₹{discount}</span>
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
