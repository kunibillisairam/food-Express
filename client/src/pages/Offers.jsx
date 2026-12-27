import React, { useEffect, useState, useContext } from 'react';
import { FiPercent, FiTruck, FiGift, FiCopy, FiCheck } from 'react-icons/fi';
import axios from 'axios';
import API_BASE_URL from '../config';
import { AuthContext } from '../context/AuthContext';
import { toast } from 'react-hot-toast';
import { DEFAULT_OFFERS } from '../data/defaultOffers';
import './Offers.css';

const Offers = ({ setView }) => {
    const { user } = useContext(AuthContext);
    const [coupons, setCoupons] = useState([]);
    const [loading, setLoading] = useState(true);
    const [copiedCode, setCopiedCode] = useState('');
    const [isNewUserEligible, setIsNewUserEligible] = useState(true);

    useEffect(() => {
        const load = async () => {
            try {
                const couponRes = await axios.get(`${API_BASE_URL}/api/coupons/active`);
                setCoupons(Array.isArray(couponRes.data) ? couponRes.data : []);
            } catch {
                setCoupons([]);
            }

            if (user?.username) {
                try {
                    const eligRes = await axios.get(
                        `${API_BASE_URL}/api/offers/first-burger-eligibility/${encodeURIComponent(user.username)}`
                    );
                    setIsNewUserEligible(Boolean(eligRes.data?.eligible));
                } catch {
                    setIsNewUserEligible(true);
                }
            } else {
                setIsNewUserEligible(true);
            }

            setLoading(false);
        };
        load();
    }, [user]);

    const handleCopy = (code) => {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(code);
        }
        setCopiedCode(code);
        toast.success(`Coupon code ${code} copied!`);
        setTimeout(() => setCopiedCode(''), 2000);
    };

    const tones = ['orange', 'green', 'red'];

    const mappedDbCoupons = coupons.map((c, idx) => ({
        code: c.code,
        title: c.discountType === 'percentage'
            ? `Flat ${c.discountValue}% OFF`
            : `Flat ₹${c.discountValue} OFF`,
        description: c.description || `Min order ₹${c.minOrderAmount || 0}${c.maxDiscountAmount ? ` • Max ₹${c.maxDiscountAmount}` : ''}`,
        tone: tones[idx % tones.length],
    }));

    const baseList = mappedDbCoupons.length > 0 ? mappedDbCoupons : DEFAULT_OFFERS;
    const hasWelcome50 = baseList.some(o => (o.code || '').toUpperCase() === 'WELCOME50');
    const welcomeOffer = DEFAULT_OFFERS.find(o => o.code === 'WELCOME50');

    // Always display WELCOME50 at the top for eligible new users (no Delivered orders yet)
    const displayList = isNewUserEligible
        ? (hasWelcome50 ? baseList : [welcomeOffer, ...baseList])
        : baseList.filter(o => (o.code || '').toUpperCase() !== 'WELCOME50');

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
