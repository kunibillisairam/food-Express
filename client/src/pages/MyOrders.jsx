import React, { useState, useEffect, useContext } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext';
import { useRealtimeUpdates } from '../hooks/useRealtimeUpdates';
import API_BASE_URL from '../config';
import { readDeviceCache, writeDeviceCache } from '../utils/deviceCache';

const RATING_LABELS = {
    1: 'Poor',
    2: 'Fair',
    3: 'Good',
    4: 'Very Good',
    5: 'Loved it!'
};

const ReviewModal = ({ item, initialRating = 5, initialComment = '', submitting, onSubmit, onClose }) => {
    const [rating, setRating] = useState(initialRating || 5);
    const [comment, setComment] = useState(initialComment || '');

    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === 'Escape' && !submitting) onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onClose, submitting]);

    return (
        <div
            onClick={() => !submitting && onClose()}
            style={{
                position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
                background: 'rgba(20, 16, 12, 0.55)', display: 'flex', justifyContent: 'center',
                alignItems: 'center', zIndex: 1000, padding: '16px', boxSizing: 'border-box'
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={`Rate ${item.name}`}
                onClick={(e) => e.stopPropagation()}
                style={{
                    background: '#FFFFFF', border: '1px solid #EFE8DF', padding: '1.5rem',
                    borderRadius: '14px', width: '100%', maxWidth: '380px', textAlign: 'center',
                    boxShadow: '0 16px 40px rgba(40, 30, 20, 0.18)'
                }}
            >
                <h3 style={{ color: '#222222', margin: '0 0 0.35rem', fontSize: '1.1rem', fontWeight: 700 }}>
                    Rate {item.name}
                </h3>
                <p style={{ margin: '0 0 1rem', fontSize: '0.82rem', color: '#777777' }}>
                    Tap a star to rate your dish
                </p>

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginBottom: '0.5rem' }}>
                    {[1, 2, 3, 4, 5].map(star => (
                        <button
                            key={star}
                            type="button"
                            aria-label={`Rate ${star} out of 5`}
                            onClick={() => setRating(star)}
                            style={{
                                background: 'none', border: 'none', padding: '2px',
                                fontSize: '2rem', lineHeight: 1, cursor: 'pointer',
                                color: star <= rating ? '#F47721' : '#DDD5CC',
                                transform: star <= rating ? 'scale(1.08)' : 'scale(1)',
                                transition: 'transform 0.12s ease, color 0.12s ease'
                            }}
                        >
                            ★
                        </button>
                    ))}
                </div>

                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#C2520A', marginBottom: '1rem' }}>
                    {rating} / 5 • {RATING_LABELS[rating]}
                </div>

                <textarea
                    rows={2}
                    placeholder="Optional short note about taste or quality..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    style={{
                        width: '100%', boxSizing: 'border-box', borderRadius: '8px',
                        border: '1px solid #E5DBD0', padding: '8px 10px', fontSize: '0.85rem',
                        fontFamily: 'inherit', color: '#222222', marginBottom: '1rem', resize: 'none',
                        outline: 'none'
                    }}
                />

                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        style={{
                            flex: 1, background: '#FFF9F2', border: '1px solid #E5DBD0',
                            padding: '0.65rem 1rem', borderRadius: '8px', color: '#555555',
                            fontWeight: 600, cursor: submitting ? 'not-allowed' : 'pointer', fontFamily: 'inherit'
                        }}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={submitting}
                        onClick={() => onSubmit(item, rating, comment)}
                        style={{
                            flex: 1, background: '#F47721', border: 'none',
                            padding: '0.65rem 1rem', borderRadius: '8px', color: '#FFFFFF',
                            fontWeight: 700, cursor: submitting ? 'not-allowed' : 'pointer',
                            opacity: submitting ? 0.7 : 1, fontFamily: 'inherit'
                        }}
                    >
                        {submitting ? 'Saving...' : 'Submit Rating'}
                    </button>
                </div>
            </div>
        </div>
    );
};

const getRatingKey = (orderId, itemName) =>
    `${String(orderId || '').trim()}::${String(itemName || '').trim().toLowerCase()}`;

const MyOrders = ({ setView }) => {
    const { user, updateUser } = useContext(AuthContext);
    const [orders, setOrders] = useState(() => {
        const cached = readDeviceCache('orders', user);
        return Array.isArray(cached) ? cached : [];
    });
    const [loading, setLoading] = useState(() => {
        if (!user) return false;
        return !Array.isArray(readDeviceCache('orders', user));
    });
    const [reviewTarget, setReviewTarget] = useState(null); // { orderId, item, existingRating, existingComment }
    const [submittingReview, setSubmittingReview] = useState(false);
    const [userRatings, setUserRatings] = useState(() => {
        const cached = readDeviceCache('ratings', user);
        return cached && typeof cached === 'object' ? cached : {};
    }); // { 'orderId::foodname': { rating, comment } }
    const [cancellingId, setCancellingId] = useState(null);
    const [error, setError] = useState(null);

    // Real-time order updates via Socket.IO (eliminates manual refresh & polling)
    useRealtimeUpdates({
        'order:new': (data) => {
            if (!data?.order?._id) return;
            setOrders((prev) => {
                if (prev.some((o) => o._id === data.order._id)) return prev;
                return [data.order, ...prev];
            });
        },
        'order:statusChanged': (data) => {
            if (!data?.orderId) return;
            setOrders((prev) => prev.map((o) => (String(o._id) === String(data.orderId) ? { ...o, status: data.status } : o)));
        },
        'order:cancelled': (data) => {
            if (!data?.orderId) return;
            setOrders((prev) => prev.map((o) => (String(o._id) === String(data.orderId) ? { ...o, status: 'Cancelled' } : o)));
        },
    }, () => {
        if (user) fetchOrders(false);
    });

    useEffect(() => {
        let intervalId;
        if (user) {
            const cachedOrders = readDeviceCache('orders', user);
            if (Array.isArray(cachedOrders)) {
                setOrders(cachedOrders);
                setLoading(false);
            }
            const cachedRatings = readDeviceCache('ratings', user);
            if (cachedRatings && typeof cachedRatings === 'object') {
                setUserRatings(cachedRatings);
            }
            fetchOrders(!Array.isArray(cachedOrders));
            fetchUserRatings();
            // Real-time order status sync is now handled via Socket.IO useRealtimeUpdates (no polling needed)
        } else {
            setLoading(false); // If no user, stop loading
        }
        return () => {
            if (intervalId) clearInterval(intervalId);
        };
    }, [user?._id, user?.username]);

    const fetchUserRatings = async () => {
        if (!user?.username) return;
        try {
            const res = await axios.get(`${API_BASE_URL}/api/reviews/user/${encodeURIComponent(user.username)}`);
            if (!Array.isArray(res.data)) return;
            const map = {};
            res.data.forEach(r => {
                if (r.orderId && r.foodName) {
                    map[getRatingKey(r.orderId, r.foodName)] = {
                        rating: Number(r.rating),
                        comment: r.comment || ''
                    };
                }
            });
            setUserRatings(map);
            writeDeviceCache('ratings', user, map);
        } catch (err) {
            console.error("Failed to fetch user ratings", err);
        }
    };

    const handleRate = (orderId, item) => {
        const existing = userRatings[getRatingKey(orderId, item.name)];
        setReviewTarget({
            orderId,
            item,
            existingRating: existing?.rating || 5,
            existingComment: existing?.comment && existing.comment !== 'Verified Purchase Review' ? existing.comment : ''
        });
    };

    const submitReview = async (item, rating, comment) => {
        if (!reviewTarget || !user?.username) return;
        const { orderId } = reviewTarget;
        const numericId = Number(item.id);
        const safeFoodId = Number.isFinite(numericId) && numericId > 0 ? numericId : 0;

        setSubmittingReview(true);
        try {
            const res = await axios.post(`${API_BASE_URL}/api/reviews`, {
                foodId: safeFoodId,
                foodName: item.name,
                orderId: String(orderId),
                userName: user.username,
                rating,
                comment: (comment || '').trim() || 'Verified Purchase Review'
            });

            const key = getRatingKey(orderId, item.name);
            setUserRatings(prev => {
                const next = {
                    ...prev,
                    [key]: { rating: Number(rating), comment: (comment || '').trim() }
                };
                writeDeviceCache('ratings', user, next);
                return next;
            });

            // Broadcast live average update to Home / FoodDetails
            const avg = res.data?.averageRating;
            const count = res.data?.reviewCount;
            if (typeof avg === 'number' && avg > 0) {
                window.dispatchEvent(new CustomEvent('fe-ratings-updated', {
                    detail: {
                        foodId: safeFoodId,
                        foodName: item.name,
                        averageRating: avg,
                        reviewCount: count
                    }
                }));
            }

            toast.success(`Rated ${item.name} ${rating}/5${avg ? ` • Avg: ${Number(avg).toFixed(1)}` : ''}`);
            setReviewTarget(null);
        } catch (err) {
            console.error(err);
            toast.error(err.response?.data?.message || 'Failed to submit rating. Please try again.');
        } finally {
            setSubmittingReview(false);
        }
    };

    const fetchOrders = async (isInitial = false) => {
        if (!user) return;

        if (isInitial) setLoading(true);
        try {
            console.log(`Fetching orders for user: ${user.username} from ${API_BASE_URL}`);
            const res = await axios.get(`${API_BASE_URL}/api/orders/user/${user.username}`);
            console.log("Orders received:", res.data);

            if (Array.isArray(res.data)) {
                setOrders(res.data);
                writeDeviceCache('orders', user, res.data);
            } else {
                console.error("Received non-array data for orders:", res.data);
                setOrders([]);
            }
            setError(null);
        } catch (err) {
            console.error("Polling Error:", err);
            if (isInitial) {
                setError(`Failed to load orders. ${err.message}`);
                if (err.response && err.response.status === 404) {
                    // Maybe the user endpoint doesn't exist? (Unlikely given server.js)
                }
            }
        } finally {
            if (isInitial) setLoading(false);
        }
    };

    const handleCancel = async (orderId) => {
        if (!window.confirm('Are you sure you want to cancel this order? Any paid Wallet/UPI/Card amount will be refunded immediately to your FoodExpress Wallet.')) return;

        setCancellingId(orderId);
        try {
            const response = await axios.put(`${API_BASE_URL}/api/orders/${orderId}/cancel`, {
                cancelledBy: 'Customer'
            });

            if (response.status === 200) {
                const refunded = Number(response.data?.refundedAmount || 0);
                // Update local state immediately
                setOrders(prev => prev.map(o => o._id === orderId ? { ...o, status: 'Cancelled' } : o));

                // Refresh user data from server (to sync XP/Credits/Wallet)
                try {
                    const userRes = await axios.get(`${API_BASE_URL}/api/users/${user.username}`);
                    if (userRes.data) {
                        updateUser(userRes.data);
                    }
                } catch (e) {
                    console.error("Failed to sync user data", e);
                }

                toast.success(
                    refunded > 0
                        ? `Order cancelled! ₹${refunded} refunded immediately to your Wallet.`
                        : 'Order cancelled successfully.'
                );
            }
        } catch (err) {
            console.error("Cancel Error:", err);
            const errorMsg = err.response ? err.response.data.message || err.response.statusText : err.message;
            toast.error(`Failed to cancel order: ${errorMsg}`);

            // If the error suggests status changed, force a refresh
            if (err.response && (err.response.status === 400 || err.response.status === 404)) {
                fetchOrders();
            }
        } finally {
            setCancellingId(null);
        }
    };

    if (!user && !loading) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <h2>Sign in to view Orders</h2>
                    <p>You need to be logged in to track active orders and view your order history.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="page-container fade-in">
            <h2 className="page-title">My Orders 📦</h2>
            {reviewTarget && (
                <ReviewModal
                    item={reviewTarget.item}
                    initialRating={reviewTarget.existingRating}
                    initialComment={reviewTarget.existingComment}
                    submitting={submittingReview}
                    onSubmit={submitReview}
                    onClose={() => setReviewTarget(null)}
                />
            )}

            {loading && (
                <div style={{ textAlign: 'center', padding: '3rem' }}>
                    <div className="spinner-mini" style={{ margin: '0 auto 1rem', borderColor: 'var(--primary)', borderTopColor: 'transparent' }}></div>
                    <p>Fetching your delicious history...</p>
                </div>
            )}

            {error && !loading && (
                <div style={{ textAlign: 'center', padding: '3rem', color: '#ff4757' }}>
                    <p>{error}</p>
                    <button className="nav-btn" onClick={() => fetchOrders(true)}>Retry</button>
                </div>
            )}

            {!loading && !error && orders.length === 0 && (
                <div style={{ textAlign: 'center', padding: '3rem', color: '#888' }}>
                    <h3 style={{ marginBottom: '1rem' }}>No orders found.</h3>
                    <p>Hungry? <span style={{ color: '#ff4757', cursor: 'pointer', fontWeight: 'bold' }} onClick={() => setView('home')}>Order something delicious!</span></p>
                </div>
            )}

            {orders.map(order => (
                <div key={order._id} className="order-card" style={{ borderLeft: '5px solid #2f3542' }}>
                    <div className="order-header">
                        <div>
                            <h3 style={{ margin: 0, fontSize: '1.2rem' }}>Order #{order._id.substring(order._id.length - 6)}</h3>
                            <div style={{ fontSize: '0.8rem', color: '#aaa' }}>{new Date(order.createdAt).toLocaleString()}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <span className="order-badge" style={{
                                background: order.status === 'Pending' ? '#fff0f1' : order.status === 'Cancelled' ? '#f1f2f6' : '#e1ffec',
                                color: order.status === 'Pending' ? '#ff4757' : order.status === 'Cancelled' ? '#777' : '#2ed573'
                            }}>
                                {order.status === 'Pending' ? 'Placed' : order.status}
                            </span>
                            <div style={{ marginTop: '0.5rem', fontWeight: 'bold', fontSize: '1.2rem' }}>₹{order.totalAmount}</div>
                        </div>
                    </div>

                    {(order.status !== 'Cancelled' && order.status !== 'Delivered') && (
                        <div style={{ margin: '0.75rem 0 1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'flex-end', borderTop: '1px dashed #eee', paddingTop: '0.75rem' }}>
                            <button
                                onClick={() => setView('quantum-tracker', order._id)}
                                style={{
                                    background: 'linear-gradient(45deg, #00f260, #0575e6)',
                                    color: 'white',
                                    border: 'none',
                                    padding: '0.55rem 1rem',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontWeight: 'bold',
                                    fontSize: '0.85rem'
                                }}>
                                🚀 Track
                            </button>

                            {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                                <button
                                    onClick={() => handleCancel(order._id)}
                                    disabled={cancellingId === order._id}
                                    style={{
                                        background: cancellingId === order._id ? '#7f8c8d' : '#ff4757',
                                        color: 'white',
                                        border: 'none',
                                        padding: '0.55rem 1rem',
                                        borderRadius: '8px',
                                        cursor: cancellingId === order._id ? 'not-allowed' : 'pointer',
                                        fontWeight: 'bold',
                                        fontSize: '0.85rem',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '5px'
                                    }}>
                                    {cancellingId === order._id ? 'Cancelling...' : 'Cancel Order'}
                                </button>
                            )}
                        </div>
                    )}

                    <div className="order-items-grid">
                        {order.items.map((item, idx) => {
                            const givenRating = userRatings[getRatingKey(order._id, item.name)]?.rating || 0;
                            return (
                                <div key={idx} className="order-item-mini" style={{ position: 'relative', flexWrap: 'wrap', paddingBottom: order.status === 'Delivered' ? '26px' : undefined }}>
                                    <img src={item.image} alt={item.name} />
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                        <div style={{ fontWeight: '600', fontSize: '0.9rem' }}>{item.name}</div>
                                        <small style={{ color: '#666' }}>Qty: {item.quantity}</small>
                                    </div>
                                    {order.status === 'Delivered' && (
                                        givenRating > 0 ? (
                                            <button
                                                type="button"
                                                onClick={() => handleRate(order._id, item)}
                                                title="Click to update your rating"
                                                style={{
                                                    position: 'absolute', right: '6px', bottom: '4px',
                                                    background: '#FFF2E5', border: '1px solid #F4C7A1',
                                                    fontSize: '0.7rem', fontWeight: 700, padding: '2px 7px',
                                                    borderRadius: '999px', cursor: 'pointer', color: '#C2520A',
                                                    display: 'inline-flex', alignItems: 'center', gap: '3px',
                                                    fontFamily: 'inherit'
                                                }}
                                            >
                                                <span>★</span>
                                                <span>You rated {givenRating}</span>
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => handleRate(order._id, item)}
                                                style={{
                                                    position: 'absolute', right: '6px', bottom: '4px',
                                                    background: '#F47721', border: 'none',
                                                    fontSize: '0.7rem', fontWeight: 700, padding: '3px 9px',
                                                    borderRadius: '6px', cursor: 'pointer', color: '#FFFFFF',
                                                    fontFamily: 'inherit'
                                                }}
                                            >
                                                ★ Rate
                                            </button>
                                        )
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}

            {orders.length > 0 && (
                <div style={{ textAlign: 'center', marginTop: '3rem' }}>
                    <button className="nav-btn" onClick={() => setView('home')} style={{ border: '1px solid #ccc' }}>Back to Menu</button>
                </div>
            )}
        </div>
    );
};

export default MyOrders;

