import React, { useState } from 'react';
import { FiMail, FiClock, FiChevronDown, FiShoppingBag } from 'react-icons/fi';
import './CustomerPages.css';

const FAQS = [
    {
        q: 'How does the 50% OFF first-order burger offer work?',
        a: 'New users get 50% OFF on 1 burger until their first order is marked Delivered. Extra burgers in the same cart are charged at regular price.'
    },
    {
        q: 'How do I unlock FREE Delivery?',
        a: 'Add items worth ₹199 or more to your cart and the ₹29 delivery fee is automatically waived at checkout.'
    },
    {
        q: 'Where can I apply coupon codes?',
        a: 'Open your Cart page and click "View all →" next to Apply Promo Code to apply any active offer directly to your total.'
    },
    {
        q: 'How do I track or review my order?',
        a: 'Go to Orders in the left sidebar to see live status updates, past orders, and order details.'
    },
];

const Support = ({ setView }) => {
    const [openIdx, setOpenIdx] = useState(0);

    return (
        <div className="fe-page-wrap">
            <div className="fe-page-head">
                <h1>Support &amp; Help</h1>
                <p>Quick answers and assistance for your FoodExpress orders</p>
            </div>

            <div className="fe-support-grid">
                <div className="fe-support-card">
                    <h2>Frequently Asked Questions</h2>
                    {FAQS.map((faq, idx) => (
                        <div key={idx} className="fe-faq-item">
                            <button
                                type="button"
                                className="fe-faq-q"
                                onClick={() => setOpenIdx(openIdx === idx ? -1 : idx)}
                            >
                                <span>{faq.q}</span>
                                <FiChevronDown
                                    style={{
                                        transform: openIdx === idx ? 'rotate(180deg)' : 'rotate(0deg)',
                                        transition: 'transform 0.2s',
                                        flexShrink: 0
                                    }}
                                />
                            </button>
                            {openIdx === idx && <p className="fe-faq-a">{faq.a}</p>}
                        </div>
                    ))}
                </div>

                <div className="fe-support-card">
                    <h2>Contact FoodExpress</h2>
                    <div className="fe-contact-row">
                        <FiMail className="fe-contact-icon" />
                        <span>support@foodexpress.app</span>
                    </div>
                    <div className="fe-contact-row">
                        <FiClock className="fe-contact-icon" />
                        <span>Daily: 9:00 AM – 11:00 PM IST</span>
                    </div>
                    <div style={{ marginTop: '16px' }}>
                        <button
                            type="button"
                            className="fe-primary-btn"
                            style={{ width: '100%' }}
                            onClick={() => setView('my-orders')}
                        >
                            <FiShoppingBag /> Get Order Help
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Support;
