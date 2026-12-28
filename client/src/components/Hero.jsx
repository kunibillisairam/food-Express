import React, { useContext } from 'react';
import { FiArrowRight, FiTag } from 'react-icons/fi';
import { CartContext } from '../context/CartContext';
import { AuthContext } from '../context/AuthContext';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';

const Hero = ({ setView, featuredItems = [] }) => {
    const { addToCart } = useContext(CartContext);
    const { user } = useContext(AuthContext);

    const handleOrderBurger = async () => {
        const menuBurger = featuredItems.find(item =>
            /classic cheese burger/i.test(item.name || '')
        ) || featuredItems.find(item =>
            /burger/i.test(`${item.name || ''} ${item.category || ''}`)
        );

        const originalPrice = menuBurger ? Number(menuBurger.price) : 100;
        let isEligible = true;
        let ineligibleReason = '';

        // Check backend eligibility for logged-in users (first order & 1-time only)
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
        <section className="fe-hero-banner" style={{ margin: '0 0 22px', padding: 0, maxWidth: 'none' }}>
            <div className="fe-hero-inner" style={{ minHeight: '280px' }}>
                <div className="fe-hero-text" style={{ padding: '28px 32px' }}>
                    <span className="fe-hero-label" style={{ background: '#FFF2E5', border: '1px solid #F4C7A1', color: '#F47721' }}>
                        <FiTag /> 50% OFF on your first order
                    </span>
                    <h1 className="fe-hero-title" style={{ fontSize: '30px', fontWeight: 700, margin: '6px 0 0' }}>
                        Good Food<br />Good Mood
                    </h1>
                    <p className="fe-hero-subtitle" style={{ fontSize: '13.5px', color: '#555555', margin: '6px 0 14px' }}>
                        Order your favorite burgers and dishes from FoodExpress!
                    </p>
                    <button
                        type="button"
                        className="fe-hero-cta"
                        onClick={handleOrderBurger}
                    >
                        Order Now <FiArrowRight />
                    </button>
                </div>

                <div className="fe-hero-image-col" style={{ flex: '0 0 50%', maxHeight: '290px' }}>
                    <img
                        src="/images/cheese_burger.png"
                        alt="Delicious burger from FoodExpress"
                        width="480"
                        height="285"
                        loading="eager"
                        fetchPriority="high"
                        decoding="async"
                        onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/hero_food.png'; }}
                        style={{ objectFit: 'cover', objectPosition: 'center', width: '100%', height: '100%' }}
                    />
                </div>
            </div>
        </section>
    );
};

export default React.memo(Hero);
