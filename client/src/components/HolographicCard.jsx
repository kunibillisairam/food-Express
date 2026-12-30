import React, { useRef, useState, useContext } from 'react';
import { useCartAnimation } from '../context/CartAnimationContext';
import { AuthContext } from '../context/AuthContext';
import { toast } from 'react-hot-toast';
import { FaHeart, FaRegHeart, FaStar } from 'react-icons/fa';
import './HolographicCard.css';

const DEFAULT_DELIVERY_TIMES = ['20-30 min', '25-35 min', '30-40 min', '15-25 min'];
const DEFAULT_RATINGS = [4.6, 4.4, 4.7, 4.5, 4.8, 4.3];

const getStableIndex = (key, length) => {
    const str = String(key || 'item');
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) % 10000;
    }
    return Math.abs(hash) % length;
};

const HolographicCard = ({ item, handleAdd, setCategory, rating, onOpenDetails }) => {
    const cardRef = useRef(null);
    const imgRef = useRef(null);
    const rafRef = useRef(null);
    const rectRef = useRef(null);
    const { triggerFly } = useCartAnimation();
    const { user, toggleFavorite } = useContext(AuthContext);
    const [isHovered, setIsHovered] = useState(false);

    const favKey = String(item._id ?? item.id ?? '').trim();
    const isFavorite = Boolean(favKey) && Array.isArray(user?.favorites) && user.favorites.map(String).includes(favKey);
    const isVeg = /veg|paneer|mushroom|cake|ice cream|spring roll|noodles|rice|pizza/i.test(`${item.name} ${item.category}`) &&
        !/\b(chicken|mutton|egg|kavaabu)\b/i.test(`${item.name} ${item.category}`);
    const stableKey = item.id ?? item._id ?? item.name;
    const displayRating = rating > 0
        ? Number(rating)
        : (item.rating > 0 ? Number(item.rating) : DEFAULT_RATINGS[getStableIndex(stableKey, DEFAULT_RATINGS.length)]);
    const displayTime = item.deliveryTime || item.prepTime || DEFAULT_DELIVERY_TIMES[getStableIndex(stableKey, DEFAULT_DELIVERY_TIMES.length)];

    const handleFavoriteClick = async (e) => {
        e.stopPropagation();
        if (!user) {
            toast.error("Please login to add favorites", {
                icon: '🔒',
                style: {
                    borderRadius: '10px',
                    background: '#333',
                    color: '#fff',
                },
            });
            return;
        }

        const result = await toggleFavorite(favKey);
        if (result.success) {
            toast(result.isFavorite ? "Added to Favorites" : "Removed from Favorites", {
                icon: result.isFavorite ? '❤️' : '💔',
                style: {
                    borderRadius: '10px',
                    background: '#333',
                    color: '#fff',
                },
            });
        } else {
            toast.error(result.message || "Could not update favorites");
        }
    };

    const handleMouseMove = (e) => {
        if (!cardRef.current || !rectRef.current) return;
        const clientX = e.clientX;
        const clientY = e.clientY;

        if (rafRef.current) return;
        rafRef.current = window.requestAnimationFrame(() => {
            const card = cardRef.current;
            const rect = rectRef.current;
            if (card && rect) {
                const x = clientX - rect.left;
                const y = clientY - rect.top;
                const centerX = rect.width / 2;
                const centerY = rect.height / 2;
                const rotateX = ((y - centerY) / centerY) * -8;
                const rotateY = ((x - centerX) / centerX) * 8;
                card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.02, 1.02, 1.02)`;
            }
            rafRef.current = null;
        });
    };

    const handleMouseEnter = () => {
        setIsHovered(true);
        if (cardRef.current) {
            rectRef.current = cardRef.current.getBoundingClientRect();
        }
    };

    const handleMouseLeave = () => {
        setIsHovered(false);
        rectRef.current = null;
        if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        if (cardRef.current) {
            cardRef.current.style.transform = '';
        }
    };

    return (
        <div className="holo-card-container">
            <div
                ref={cardRef}
                className="holo-card"
                onMouseMove={handleMouseMove}
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
            >
                <div className="food-img-container" onClick={() => onOpenDetails ? onOpenDetails(item) : setCategory(item.category)}>
                    <img
                        ref={imgRef}
                        src={item.imageUrl || item.image || '/images/veg_pizza.png'}
                        alt={item.name}
                        className="food-img"
                        width="400"
                        height="400"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/images/veg_pizza.png'; }}
                    />

                    {/* Favorite Button */}
                    <div
                        className="favorite-btn"
                        onClick={handleFavoriteClick}
                        style={{
                            position: 'absolute',
                            top: '10px',
                            right: '10px',
                            zIndex: 10,
                            cursor: 'pointer',
                            fontSize: '1.5rem',
                            color: isFavorite ? '#ff4757' : 'rgba(255, 255, 255, 0.6)',
                            transform: isHovered ? 'translateZ(60px)' : 'translateZ(0)',
                            transition: 'all 0.3s ease',
                            filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))'
                        }}
                    >
                        {isFavorite ? <FaHeart /> : <FaRegHeart />}
                    </div>

                    {(item.offer || item.offerTag?.text) && (
                        <span
                            className="offer-badge"
                            style={{
                                backgroundColor: item.offerTag?.color || '#ff4757'
                            }}
                        >
                            {item.offer || item.offerTag?.text}
                        </span>
                    )}
                </div>
                <div className="food-info">
                    <div className="food-title-row">
                        <span
                            className={`fe-diet-dot ${isVeg ? '' : 'nonveg'}`}
                            title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                            aria-label={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                        />
                        <h2 className="food-title" onClick={() => onOpenDetails ? onOpenDetails(item) : setCategory(item.category)}>{item.name}</h2>
                    </div>
                    <div className="food-rating-time">
                        <FaStar className="food-rating-star" aria-hidden="true" />
                        <span className="food-rating-value">{displayRating.toFixed(1)}</span>
                        <span className="food-delivery-time">{displayTime}</span>
                    </div>
                    <div className="food-meta">
                        <span className="food-category">{item.category}</span>
                        <span className="food-price">₹{item.price}</span>
                    </div>
                    <button className="add-btn" onClick={() => {
                        if (!user) {
                            handleAdd(item);
                            return;
                        }
                        const rect = imgRef.current.getBoundingClientRect();
                        triggerFly(rect, item.imageUrl || item.image);
                        handleAdd(item);
                        toast.success(`${item.name} added to cart!`, {
                            duration: 2000,
                            icon: '🍕',
                            style: {
                                borderRadius: '10px',
                                background: '#333',
                                color: '#fff',
                            },
                        });
                    }}>Add to Cart</button>
                </div>
            </div>
        </div>
    );
};

export default React.memo(HolographicCard);
