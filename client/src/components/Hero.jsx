import React from 'react';
import { FiArrowRight, FiZap } from 'react-icons/fi';

const Hero = () => {
    return (
        <section className="fe-hero-banner">
            <div className="fe-hero-inner">
                <div className="fe-hero-text">
                    <span className="fe-hero-label">
                        <FiZap /> Fast Delivery
                    </span>
                    <h1 className="fe-hero-title">
                        Fresh food delivered to your doorstep
                    </h1>
                    <p className="fe-hero-subtitle">
                        Order your favorite dishes from FoodExpress — hot, fresh, and delivered fast with live order tracking.
                    </p>
                    <button
                        className="fe-hero-cta"
                        onClick={() => {
                            const el = document.getElementById('food-explore');
                            if (el) el.scrollIntoView({ behavior: 'smooth' });
                        }}
                    >
                        Order Now <FiArrowRight />
                    </button>
                </div>

                <div className="fe-hero-image-col">
                    <img
                        src="/hero_food.png"
                        alt="Delicious Food from FoodExpress"
                        width="420"
                        height="220"
                        fetchPriority="high"
                        decoding="async"
                    />
                </div>
            </div>
        </section>
    );
};

export default React.memo(Hero);
