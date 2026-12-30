import React, { useContext, useEffect, useState } from 'react';
import { AuthContext } from '../context/AuthContext';
import { CartContext } from '../context/CartContext';
import { FiHeart, FiShoppingCart, FiTrash2 } from 'react-icons/fi';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';
import './CustomerPages.css';

const Favorites = ({ setView }) => {
    const { user, toggleFavorite } = useContext(AuthContext);
    const { addToCart } = useContext(CartContext);
    const [menuItems, setMenuItems] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        axios.get(`${API_BASE_URL}/api/menu`)
            .then(res => setMenuItems(Array.isArray(res.data) ? res.data : []))
            .catch(() => {
                try {
                    const cached = localStorage.getItem('menu');
                    if (cached) setMenuItems(JSON.parse(cached) || []);
                } catch {
                    setMenuItems([]);
                }
            })
            .finally(() => setLoading(false));
    }, []);

    if (!user) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <FiHeart size={28} color="#F47721" />
                    <h2>Sign in to view Favorites</h2>
                    <p>Save your favorite FoodExpress dishes and reorder them in one click.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    const favoriteIds = new Set(
        (Array.isArray(user.favorites) ? user.favorites : [])
            .map(fav => String(fav ?? '').trim())
            .filter(Boolean)
    );
    const favoriteItems = menuItems.filter(item => {
        const mongoId = item._id !== undefined && item._id !== null ? String(item._id) : '';
        const legacyId = item.id !== undefined && item.id !== null ? String(item.id) : '';
        return (mongoId && favoriteIds.has(mongoId)) || (legacyId && favoriteIds.has(legacyId));
    });

    const handleRemove = async (item) => {
        const key = String(item._id ?? item.id ?? '').trim();
        const res = await toggleFavorite(key);
        if (res.success) {
            toast(`${item.name} removed from Favorites`, { icon: '💔' });
        } else {
            toast.error(res.message || 'Could not remove from favorites');
        }
    };

    return (
        <div className="fe-page-wrap">
            <div className="fe-page-head">
                <h1>Favorites</h1>
                <p>Your saved dishes from FoodExpress</p>
            </div>

            {loading ? (
                <p style={{ fontSize: '13px', color: '#777777' }}>Loading favorites...</p>
            ) : favoriteItems.length === 0 ? (
                <div className="fe-empty-panel">
                    <FiHeart size={28} color="#F47721" />
                    <h2>No favorites yet</h2>
                    <p>Tap the heart icon on any dish on the Home page to save it here.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('home')}>
                        Browse Menu
                    </button>
                </div>
            ) : (
                <div className="fe-fav-grid">
                    {favoriteItems.map((item) => (
                        <div key={item._id || item.id} className="fe-fav-card">
                            <div className="fe-fav-img-wrap" onClick={() => setView('food-details', item)}>
                                <img
                                    src={item.imageUrl || item.image || '/images/veg_pizza.png'}
                                    alt={item.name}
                                    loading="lazy"
                                    decoding="async"
                                />
                                <button
                                    type="button"
                                    className="fe-fav-remove"
                                    aria-label="Remove from favorites"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleRemove(item);
                                    }}
                                >
                                    <FiTrash2 size={14} />
                                </button>
                            </div>
                            <div className="fe-fav-body">
                                <div className="fe-fav-title" onClick={() => setView('food-details', item)}>
                                    {item.name}
                                </div>
                                <div className="fe-fav-cat">{item.category}</div>
                                <div className="fe-fav-foot">
                                    <span className="fe-fav-price">₹{item.price}</span>
                                    <button
                                        type="button"
                                        className="fe-primary-btn"
                                        style={{ height: '30px', padding: '0 12px', fontSize: '12px' }}
                                        onClick={() => {
                                            addToCart(item);
                                            toast.success(`${item.name} added to cart`);
                                        }}
                                    >
                                        <FiShoppingCart size={12} /> Add
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default Favorites;
