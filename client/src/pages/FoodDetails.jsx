import React, { useState, useContext, useEffect } from 'react';
import { CartContext } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import { FiArrowLeft, FiShoppingCart, FiStar, FiMinus, FiPlus, FiChevronDown, FiHeart } from 'react-icons/fi';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';
import Footer from '../components/Footer';
import './FoodDetails.css';

const FoodDetails = ({ item, setView }) => {
    const { addToCart } = useContext(CartContext);
    const { user, toggleFavorite } = useContext(AuthContext);
    const [qty, setQty] = useState(1);
    const [reviews, setReviews] = useState([]);
    const [showReviews, setShowReviews] = useState(false);

    const loadReviews = React.useCallback(() => {
        if (!item) return;
        const itemId = item.id ?? item._id ?? 0;
        const nameParam = item.name ? `?name=${encodeURIComponent(item.name)}` : '';
        axios.get(`${API_BASE_URL}/api/reviews/${encodeURIComponent(itemId)}${nameParam}`)
            .then(res => setReviews(Array.isArray(res.data) ? res.data : []))
            .catch(() => setReviews([]));
    }, [item]);

    useEffect(() => {
        loadReviews();
        const handleRatingsUpdated = () => loadReviews();
        window.addEventListener('fe-ratings-updated', handleRatingsUpdated);
        return () => window.removeEventListener('fe-ratings-updated', handleRatingsUpdated);
    }, [loadReviews]);

    if (!item) {
        return (
            <div className="fe-details-empty">
                <p>No dish selected.</p>
                <button type="button" className="fe-btn-orange" onClick={() => setView('home')}>
                    Back to Home
                </button>
            </div>
        );
    }

    const hasRealRating = reviews.length > 0 || Number(item.averageRating || 0) > 0;
    const avgRating = reviews.length > 0
        ? (reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length).toFixed(1)
        : (Number(item.averageRating || 0) > 0 ? Number(item.averageRating).toFixed(1) : null);
    const isAvailable = item.isAvailable !== false && item.available !== false;
    const isFavorite = Array.isArray(user?.favorites) && user.favorites.map(Number).includes(Number(item.id));

    const topReviews = [...reviews]
        .sort((a, b) => {
            const diff = Number(b.rating || 0) - Number(a.rating || 0);
            if (diff !== 0) return diff;
            return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
        })
        .slice(0, 5);

    const reviewCountLabel = reviews.length === 1 ? '1 review' : `${reviews.length} reviews`;

    const handleToggleFavorite = async () => {
        if (!user) {
            toast('Please login to save favorites', { icon: '🔒' });
            setView('login');
            return;
        }
        const res = await toggleFavorite(item.id);
        if (res?.success) {
            toast(res.isFavorite ? 'Added to Favorites' : 'Removed from Favorites', {
                icon: res.isFavorite ? '❤️' : '💔',
            });
        }
    };

    const handleAddToCart = () => {
        if (!isAvailable) {
            toast.error('This item is currently unavailable.');
            return;
        }
        if (!user) {
            toast('Please login or create an account to add items', { icon: '🔒' });
            setView('login');
            return;
        }
        for (let i = 0; i < qty; i++) {
            addToCart(item);
        }
        toast.success(`Added ${qty} × ${item.name} to cart`);
    };

    const isVeg = /veg|paneer|mushroom|cake|ice cream|spring roll|noodles|rice|pizza/i.test(`${item.name} ${item.category}`) &&
        !/\b(chicken|mutton|egg|kavaabu)\b/i.test(`${item.name} ${item.category}`);

    return (
        <div style={{ maxWidth: '1060px', margin: '0 auto', width: '100%' }}>
        <div className="fe-details-page">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <button type="button" className="fe-back-link" style={{ marginBottom: 0 }} onClick={() => setView('home')}>
                    <FiArrowLeft /> Back to Menu
                </button>
                <button
                    type="button"
                    onClick={handleToggleFavorite}
                    aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 12px',
                        borderRadius: '999px',
                        border: `1px solid ${isFavorite ? '#FCA5A5' : '#EFE8DF'}`,
                        background: isFavorite ? '#FEF2F2' : '#FFFFFF',
                        color: isFavorite ? '#DC2626' : '#555555',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                    }}
                >
                    <FiHeart style={isFavorite ? { fill: '#DC2626' } : undefined} />
                    {isFavorite ? 'Saved' : 'Save'}
                </button>
            </div>

            <div className="fe-details-top">
                <div className="fe-details-img-box">
                    <img
                        src={item.imageUrl || item.image || '/images/veg_pizza.png'}
                        alt={item.name}
                        onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/images/veg_pizza.png'; }}
                    />
                </div>

                <div className="fe-details-info">
                    <h1 className="fe-details-title">{item.name}</h1>

                    <div className="fe-details-rating">
                        <FiStar className="fe-star-filled" />
                        <strong>{hasRealRating ? avgRating : 'New'}</strong>
                        <span className="fe-muted">({reviews.length > 0 ? reviewCountLabel : 'No ratings yet'})</span>
                    </div>

                    <div className="fe-details-price">₹{item.price}</div>

                    <p className="fe-details-desc">
                        {item.description || `Freshly prepared ${item.name} made to order by FoodExpress kitchens.`}
                    </p>

                    <div className="fe-details-tags">
                        <span className={`fe-diet-tag ${isVeg ? 'veg' : 'nonveg'}`}>
                            {isVeg ? 'Veg' : 'Non-Veg'}
                        </span>
                        <span className="fe-meta-tag">{item.category}</span>
                        {!isAvailable && (
                            <span className="fe-diet-tag nonveg">Currently Unavailable</span>
                        )}
                    </div>

                    <div className="fe-details-actions">
                        <div className="fe-qty-box">
                            <button type="button" disabled={!isAvailable} aria-label="Decrease quantity" onClick={() => setQty(q => Math.max(1, q - 1))}>
                                <FiMinus />
                            </button>
                            <span>{qty}</span>
                            <button type="button" disabled={!isAvailable} aria-label="Increase quantity" onClick={() => setQty(q => q + 1)}>
                                <FiPlus />
                            </button>
                        </div>

                        <button
                            type="button"
                            className="fe-btn-orange fe-add-cart-btn"
                            onClick={handleAddToCart}
                            disabled={!isAvailable}
                            style={!isAvailable ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                        >
                            <FiShoppingCart /> {isAvailable ? 'Add to Cart' : 'Unavailable'}
                        </button>
                    </div>
                </div>
            </div>

            {item.ingredients && (
                <div className="fe-details-section">
                    <h2>Ingredients</h2>
                    <p>{item.ingredients}</p>
                </div>
            )}

            <div className="fe-details-section">
                <button
                    type="button"
                    className="fe-reviews-dropdown-btn"
                    aria-expanded={showReviews}
                    onClick={() => setShowReviews(prev => !prev)}
                >
                    <div className="fe-reviews-dropdown-left">
                        <h2>Customer Reviews ({reviews.length})</h2>
                        <span className="fe-reviews-dropdown-meta">
                            {hasRealRating ? `★ ${avgRating}` : 'New'} • Top {Math.min(topReviews.length, 5) || 5}
                        </span>
                    </div>
                    <div className="fe-reviews-dropdown-right">
                        <span>{showReviews ? 'Hide reviews' : 'View reviews'}</span>
                        <FiChevronDown className={`fe-reviews-chevron ${showReviews ? 'open' : ''}`} />
                    </div>
                </button>

                {showReviews && (
                    <div className="fe-reviews-dropdown-panel">
                        {topReviews.length === 0 ? (
                            <div className="fe-review-empty">
                                No customer reviews yet. Order and rate this dish from <strong>My Orders</strong>!
                            </div>
                        ) : (
                            topReviews.map((rev, idx) => {
                                const reviewerName = String(rev.userName || rev.username || 'Customer').trim();
                                const starCount = Math.max(1, Math.min(5, Math.round(Number(rev.rating || 5))));
                                const reviewDate = rev.updatedAt || rev.createdAt;
                                const formattedDate = reviewDate
                                    ? new Date(reviewDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                                    : '';
                                return (
                                    <div key={rev._id || idx} className="fe-review-card">
                                        <div className="fe-review-avatar">
                                            {reviewerName.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="fe-review-body">
                                            <div className="fe-review-name-row">
                                                <span className="fe-review-name">{reviewerName}</span>
                                                {rev.isVerifiedPurchase !== false && (
                                                    <span className="fe-review-verified">Verified Order</span>
                                                )}
                                                {formattedDate && (
                                                    <span className="fe-review-date">{formattedDate}</span>
                                                )}
                                            </div>
                                            <div className="fe-review-text">
                                                {rev.comment || 'Verified Purchase Review'}
                                            </div>
                                        </div>
                                        <div className="fe-review-score">
                                            <span className="fe-review-stars" aria-label={`${starCount} out of 5 stars`}>
                                                {'★'.repeat(starCount)}{'☆'.repeat(5 - starCount)}
                                            </span>
                                            <span className="fe-review-score-pill">{starCount}/5</span>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                )}
            </div>
        </div>
        <Footer setView={setView} />
        </div>
    );
};

export default FoodDetails;
