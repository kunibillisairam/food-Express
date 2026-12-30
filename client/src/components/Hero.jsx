import React, { useContext } from 'react';
import { CartContext } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';

const Hero = ({ setView, featuredItems = [] }) => {
    const { addToCart } = useContext(CartContext);
    const { user } = useContext(AuthContext);

    const handleOrderBurger = async () => {
        if (!user) {
            toast('Please login or create an account to order', { icon: '🔒' });
            if (setView) setView('login');
            return;
        }
        const menuBurger = featuredItems.find(item =>
            /classic cheese burger/i.test(item.name || '')
        ) || featuredItems.find(item =>
            /burger/i.test(`${item.name || ''} ${item.category || ''}`)
        );

        const originalPrice = menuBurger ? Number(menuBurger.price) : 100;
        let isEligible = true;
        let ineligibleReason = '';

        if (user?.username) {
            try {
                const res = await axios.get(
                    `${API_BASE_URL}/api/offers/first-burger-eligibility/${encodeURIComponent(user.username)}`
                );
                isEligible = Boolean(res.data?.eligible);
                ineligibleReason = res.data?.reason || 'Only valid on your first order';
            } catch {
                isEligible = false;
                ineligibleReason = 'Could not verify offer eligibility';
            }
        }

        const discountedPrice = Math.round(originalPrice * 0.5);

        const promoItem = {
            id: menuBurger ? (menuBurger.id ?? menuBurger._id) : 'hero-burger-50',
            _id: menuBurger?._id,
            name: menuBurger?.name || 'Classic Cheese Burger',
            category: menuBurger?.category || 'Burger',
            imageUrl: menuBurger?.imageUrl || menuBurger?.image || '/images/cheese_burger.png',
            originalPrice,
            price: isEligible ? discountedPrice : originalPrice,
            isFirstOrderPromo: isEligible,
            discountLabel: isEligible ? '50% OFF (1st burger only)' : undefined,
        };

        addToCart(promoItem);

        if (isEligible) {
            toast.success(`${promoItem.name} added! 50% OFF applies to 1st burger only (₹${discountedPrice}).`);
        } else {
            toast(`${ineligibleReason}. Added at regular price (₹${originalPrice}).`, { icon: 'ℹ️' });
        }

        if (setView) setView('cart');
    };

    return (
        <section className="fe-hero-card" aria-label="Featured offer">
            <div className="fe-hero-content">
                <div className="fe-hero-copy">
                    <span className="fe-hero-eyebrow">50% off your first order</span>
                    <h1 className="fe-hero-heading">
                        Good Food<br />Good Mood
                    </h1>
                    <p className="fe-hero-desc">
                        Your favorite burgers and dishes, delivered fresh and fast.
                    </p>
                </div>
                <button
                    type="button"
                    className="fe-hero-btn"
                    onClick={handleOrderBurger}
                >
                    Order now
                </button>
            </div>

            <div className="fe-hero-media">
                <img
                    src="/images/cheese_burger.webp"
                    alt="Delicious burger from FoodExpress"
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/images/cheese_burger.png'; }}
                />
            </div>
        </section>
    );
};

export default React.memo(Hero);
