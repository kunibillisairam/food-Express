import React, { useEffect, useState } from 'react';
import { FiPercent, FiTruck, FiGift, FiCopy, FiCheck } from 'react-icons/fi';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';
import './Offers.css';

const FALLBACK_OFFERS = [
    {
        code: 'WELCOME50',
        title: '50% OFF First Order',
        description: 'Flat 50% off on your first burger or meal order',
        tone: 'orange',
    },
    {
        code: 'FREEDEL',
        title: 'Free Delivery',
        description: 'Free delivery on orders above ₹199',
        tone: 'green',
    },
    {
        code: 'SAVE30',
        title: 'Flat 30% OFF',
        description: 'Up to ₹100 off on orders above ₹299',
        tone: 'red',
    },
];

const Offers = ({ setView }) => {
    const [coupons, setCoupons] = useState([]);
    const [loading, setLoading] = useState(true);
    const [copiedCode, setCopiedCode] = useState('');

    useEffect(() => {
        axios.get(`${API_BASE_URL}/api/coupons/active`)
            .then(res => {
                if (Array.isArray(res.data) && res.data.length > 0) {
                    setCoupons(res.data);
                } else {
                    setCoupons([]);
                }
            })
            .catch(() => setCoupons([]))
            .finally(() => setLoading(false));
    }, []);

    const handleCopy = (code) => {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(code);
        }
        setCopiedCode(code);
        toast.success(`Coupon code ${code} copied!`);
        setTimeout(() => setCopiedCode(''), 2000);
    };

    const tones = ['orange', 'green', 'red'];

    const displayList = coupons.length > 0
        ? coupons.map((c, idx) => ({
            code: c.code,
            title: c.discountType === 'percentage'
                ? `Flat ${c.discountValue}% OFF`
                : `Flat ₹${c.discountValue} OFF`,
            description: c.description || `Min order ₹${c.minOrderAmount || 0}${c.maxDiscountAmount ? ` • Max ₹${c.maxDiscountAmount}` : ''}`,
            tone: tones[idx % tones.length],
        }))
        : FALLBACK_OFFERS;

    const renderIcon = (tone) => {
        if (tone === 'green') return <FiTruck />;
        if (tone === 'red') return <FiGift />;
        return <FiPercent />;
    };

    return (
        <div className="fe-offers-page">
            <div className="fe-offers-card">
                <div className="fe-offers-header">
                    <h1>Exclusive Offers</h1>
                    <button
                        type="button"
                        className="fe-offers-view-all"
                        onClick={() => setView('cart')}
                    >
                        Apply in Cart →
                    </button>
                </div>

                {loading ? (
                    <div className="fe-offers-loading">Loading offers...</div>
                ) : (
                    <div className="fe-offers-list">
                        {displayList.map((offer, idx) => (
                            <div key={offer.code + idx} className="fe-offer-item">
                                <div className={`fe-offer-icon tone-${offer.tone}`}>
                                    {renderIcon(offer.tone)}
                                </div>

                                <div className="fe-offer-content">
                                    <div className="fe-offer-title">{offer.title}</div>
                                    <div className="fe-offer-desc">{offer.description}</div>

                                    <div className="fe-coupon-row">
                                        <span className={`fe-coupon-code tone-${offer.tone}`}>
                                            {offer.code}
                                        </span>
                                        <button
                                            type="button"
                                            className="fe-coupon-copy-btn"
                                            aria-label={`Copy ${offer.code}`}
                                            onClick={() => handleCopy(offer.code)}
                                        >
                                            {copiedCode === offer.code ? <FiCheck /> : <FiCopy />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default Offers;
