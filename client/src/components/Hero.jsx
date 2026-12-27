import React, { useContext } from 'react';
import { FiArrowRight, FiTag } from 'react-icons/fi';
import { CartContext } from '../context/CartContext';
import { toast } from 'react-hot-toast';

const Hero = ({ setView, featuredItems = [] }) => {
    const { addToCart } = useContext(CartContext);

    const handleOrderBurger = () => {
        // Use the live menu Classic Cheese Burger if loaded, otherwise fallback
        const menuBurger = featuredItems.find(item =>
            /classic cheese burger/i.test(item.name || '')
        ) || featuredItems.find(item =>
            /burger/i.test(`${item.name || ''} ${item.category || ''}`)
        );

        const originalPrice = menuBurger ? Number(menuBurger.price) : 100;
        const discountedPrice = Math.round(originalPrice * 0.5);

        const promoItem = {
            id: menuBurger ? (menuBurger.id ?? menuBurger._id) : 'hero-burger-50',
            _id: menuBurger?._id,
            name: menuBurger?.name || 'Classic Cheese Burger',
            category: menuBurger?.category || 'Burger',
            imageUrl: menuBurger?.imageUrl || menuBurger?.image || '/images/cheese_burger.png',
            originalPrice,
            price: discountedPrice,
            discountLabel: '50% OFF',
        };

        addToCart(promoItem);
        toast.success(`${promoItem.name} added with 50% OFF (₹${discountedPrice})!`);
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
                        fetchPriority="high"
                        decoding="async"
                        style={{ objectFit: 'cover', objectPosition: 'center', width: '100%', height: '100%' }}
                    />
                </div>
            </div>
        </section>
    );
};

export default React.memo(Hero);
