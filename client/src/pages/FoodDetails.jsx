import React, { useState, useContext, useEffect } from 'react';
import { CartContext } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import { FiArrowLeft, FiShoppingCart, FiClock, FiStar, FiMinus, FiPlus } from 'react-icons/fi';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';
import './FoodDetails.css';

const FoodDetails = ({ item, setView }) => {
    const { addToCart } = useContext(CartContext);
    const { user } = useContext(AuthContext);
    const [qty, setQty] = useState(1);
    const [reviews, setReviews] = useState([]);

    useEffect(() => {
        if (!item) return;
        const itemId = item.id ?? item._id ?? 0;
        const nameParam = item.name ? `?name=${encodeURIComponent(item.name)}` : '';
        axios.get(`${API_BASE_URL}/api/reviews/${encodeURIComponent(itemId)}${nameParam}`)
            .then(res => setReviews(Array.isArray(res.data) ? res.data : []))
            .catch(() => setReviews([]));
    }, [item]);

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

    const avgRating = reviews.length > 0
        ? (reviews.reduce((sum, r) => sum + (r.rating || 5), 0) / reviews.length).toFixed(1)
        : (item.averageRating > 0 ? Number(item.averageRating).toFixed(1) : '4.6');

    const handleAddToCart = () => {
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
        <div className="fe-details-page">
            <button type="button" className="fe-back-link" onClick={() => setView('home')}>
                <FiArrowLeft /> Back to Menu
            </button>

            <div className="fe-details-top">
                <div className="fe-details-img-box">
                    <img
                        src={item.imageUrl || item.image || '/images/veg_pizza.png'}
                        alt={item.name}
                    />
                </div>

                <div className="fe-details-info">
                    <h1 className="fe-details-title">{item.name}</h1>

                    <div className="fe-details-rating">
                        <FiStar className="fe-star-filled" />
                        <strong>{avgRating}</strong>
                        <span className="fe-muted">({reviews.length > 0 ? `${reviews.length} reviews` : 'Popular choice'})</span>
                    </div>

                    <div className="fe-details-price">₹{item.price}</div>

                    <p className="fe-details-desc">
                        {item.description || `Freshly prepared ${item.name} crafted by FoodExpress chefs using quality ingredients and authentic spices.`}
                    </p>

                    <div className="fe-details-tags">
                        <span className={`fe-diet-tag ${isVeg ? 'veg' : 'nonveg'}`}>
                            {isVeg ? 'Veg' : 'Non-Veg'}
                        </span>
                        <span className="fe-meta-tag"><FiClock /> 25-35 min</span>
                        <span className="fe-meta-tag">{item.category}</span>
                    </div>

                    <div className="fe-details-actions">
                        <div className="fe-qty-box">
                            <button type="button" aria-label="Decrease quantity" onClick={() => setQty(q => Math.max(1, q - 1))}>
                                <FiMinus />
                            </button>
                            <span>{qty}</span>
                            <button type="button" aria-label="Increase quantity" onClick={() => setQty(q => q + 1)}>
                                <FiPlus />
                            </button>
                        </div>

                        <button type="button" className="fe-btn-orange fe-add-cart-btn" onClick={handleAddToCart}>
                            <FiShoppingCart /> Add to Cart
                        </button>
                    </div>
                </div>
            </div>

            <div className="fe-details-section">
                <h2>Ingredients</h2>
                <p>
                    {item.ingredients || `Fresh local ingredients, signature ${item.category.toLowerCase()} seasoning, aromatic spices, and chef-crafted sauce.`}
                </p>
            </div>

            <div className="fe-details-section">
                <div className="fe-details-section-head">
                    <h2>Reviews</h2>
                    {!user && <span className="fe-muted">Sign in to rate your orders</span>}
                </div>
                {reviews.length === 0 ? (
                    <div className="fe-review-card">
                        <div className="fe-review-avatar">F</div>
                        <div className="fe-review-body">
                            <div className="fe-review-name">FoodExpress Customer</div>
                            <div className="fe-review-text">Fresh, hot, and delivered quickly. Worth ordering again!</div>
                        </div>
                        <div className="fe-review-stars">★★★★★</div>
                    </div>
                ) : (
                    reviews.map((rev, idx) => (
                        <div key={rev._id || idx} className="fe-review-card">
                            <div className="fe-review-avatar">
                                {(rev.username || 'U').charAt(0).toUpperCase()}
                            </div>
                            <div className="fe-review-body">
                                <div className="fe-review-name">{rev.username || 'Customer'}</div>
                                <div className="fe-review-text">{rev.comment || 'Great taste!'}</div>
                            </div>
                            <div className="fe-review-stars">
                                {'★'.repeat(Math.round(rev.rating || 5))}
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

export default FoodDetails;
