import React from 'react';
import { FiArrowRight, FiTag } from 'react-icons/fi';

const Hero = () => {
    return (
        <section className="fe-hero-banner" style={{ margin: '0 0 20px', padding: 0, maxWidth: 'none' }}>
            <div className="fe-hero-inner" style={{ minHeight: '205px' }}>
                <div className="fe-hero-text">
                    <span className="fe-hero-label" style={{ background: '#FFF2E5', border: '1px solid #F4C7A1', color: '#F47721' }}>
                        <FiTag /> 50% OFF on your first order
                    </span>
                    <h1 className="fe-hero-title" style={{ fontSize: '28px', fontWeight: 700, margin: '4px 0 0' }}>
                        Good Food<br />Good Mood
                    </h1>
                    <p className="fe-hero-subtitle" style={{ fontSize: '13.5px', color: '#555555', margin: '4px 0 12px' }}>
                        Order your favorite burgers and dishes from FoodExpress!
                    </p>
                    <button
                        type="button"
                        className="fe-hero-cta"
                        onClick={() => {
                            const el = document.getElementById('food-explore');
                            if (el) el.scrollIntoView({ behavior: 'smooth' });
                        }}
                    >
                        Order Now <FiArrowRight />
                    </button>
                </div>

                <div className="fe-hero-image-col" style={{ flex: '0 0 50%', maxHeight: '215px' }}>
                    <img
                        src="/images/cheese_burger.png"
                        alt="Delicious burger from FoodExpress"
                        width="480"
                        height="215"
                        fetchPriority="high"
                        decoding="async"
                        style={{ objectFit: 'cover', width: '100%', height: '100%' }}
                    />
                </div>
            </div>
        </section>
    );
};

export default React.memo(Hero);
