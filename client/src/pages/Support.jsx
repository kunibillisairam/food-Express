import React, { useState, useContext, useEffect, useMemo } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import {
    FiSearch, FiX, FiPackage, FiCreditCard, FiTruck, FiSlash,
    FiUser, FiTag, FiHeadphones, FiMail, FiPhone, FiClock,
    FiChevronDown, FiChevronRight, FiThumbsUp, FiThumbsDown,
    FiMessageSquare, FiCheckCircle
} from 'react-icons/fi';
import { AuthContext } from '../context/AuthContext';
import API_BASE_URL from '../config';
import { readDeviceCache, writeDeviceCache } from '../utils/deviceCache';
import './CustomerPages.css';
import './Support.css';

const SUPPORT_EMAIL = 'support@foodexpress.app';
const SUPPORT_PHONE = '+9118001234567';
const SUPPORT_PHONE_DISPLAY = '+91 1800 123 4567';

const POPULAR_SEARCHES = [
    'Order tracking',
    'Refund status',
    'Cancel order',
    'Missing item',
    'Contact support',
];

const SUPPORT_CATEGORIES = [
    {
        id: 'orders',
        title: 'Orders & Tracking',
        desc: 'Track or report order problems',
        icon: FiPackage,
    },
    {
        id: 'payments',
        title: 'Payments & Refunds',
        desc: 'Payment, refund and billing',
        icon: FiCreditCard,
    },
    {
        id: 'delivery',
        title: 'Delivery Problems',
        desc: 'Late delivery or missing items',
        icon: FiTruck,
    },
    {
        id: 'cancellations',
        title: 'Cancellations',
        desc: 'Cancel orders and refund rules',
        icon: FiSlash,
    },
    {
        id: 'account',
        title: 'Account & Profile',
        desc: 'Login, address and notifications',
        icon: FiUser,
    },
    {
        id: 'offers',
        title: 'Offers & Coupons',
        desc: 'Use promo codes and rewards',
        icon: FiTag,
    },
];

const FAQS = [
    {
        id: 'faq-refund',
        category: 'payments',
        frequent: true,
        q: 'How do I get a refund?',
        a: 'Cancelled orders are refunded to your FoodExpress Wallet automatically. If you paid online and have not received your refund within 3–5 business days, click Get Help on that order to submit a request.'
    },
    {
        id: 'faq-cancel',
        category: 'cancellations',
        frequent: true,
        q: 'How can I cancel my order?',
        a: 'Open My Orders and click Cancel Order while the order status is Pending. Once preparation or delivery starts, cancellation may no longer be available from the app.'
    },
    {
        id: 'faq-coupon',
        category: 'offers',
        frequent: true,
        q: 'How do I use a coupon?',
        a: 'Open your Cart page and click "View all →" next to Apply Promo Code to pick any eligible offer directly. The discount applies to your total automatically before payment.'
    },
    {
        id: 'faq-delayed',
        category: 'delivery',
        frequent: true,
        q: 'Why is my order delayed?',
        a: 'Heavy traffic, weather, or peak kitchen hours can occasionally delay deliveries. You can track live status in My Orders or tap Get Help on the delayed order for assistance.'
    },
    {
        id: 'faq-address',
        category: 'account',
        frequent: true,
        q: 'Can I change my delivery address?',
        a: 'Before placing an order, switch or add your delivery address anytime from the "Delivery to" dropdown in the top bar or inside Profile → Delivery Addresses.'
    },
    {
        id: 'faq-track',
        category: 'orders',
        frequent: false,
        q: 'How do I track my order live?',
        a: 'Go to Orders in the sidebar and click Track on any active order to view live status updates from preparation through doorstep delivery.'
    },
    {
        id: 'faq-missing',
        category: 'delivery',
        frequent: false,
        q: 'What if an item is missing from my order?',
        a: 'Select your recent order under "Your Recent Orders" above, click Get Help, and choose Delivery Problems to report the missing item right away.'
    },
    {
        id: 'faq-burger-offer',
        category: 'offers',
        frequent: false,
        q: 'How does the 50% OFF first-order burger offer work?',
        a: 'New users receive 50% OFF on 1 burger until their first order is marked Delivered. Extra burgers in the same cart are charged at regular price.'
    },
    {
        id: 'faq-freedel',
        category: 'offers',
        frequent: false,
        q: 'How do I unlock FREE Delivery?',
        a: 'Add items worth ₹199 or more to your cart and the ₹29 delivery fee is automatically waived at checkout.'
    },
    {
        id: 'faq-notifs',
        category: 'account',
        frequent: false,
        q: 'How do I turn on or turn off notifications?',
        a: 'Visit Profile → Notifications to control Push, In-App, SMS, Email, and WhatsApp alerts separately for orders, offers, reminders, and reviews.'
    },
];

const getStatusClass = (status) => {
    const s = String(status || '').toLowerCase();
    if (s.includes('progress')) return 'in-progress';
    if (s.includes('waiting')) return 'waiting';
    if (s.includes('resolved') || s.includes('delivered')) return 'resolved';
    if (s.includes('closed') || s.includes('cancelled')) return 'closed';
    return 'open';
};

const formatDateShort = (value) => {
    if (!value) return '';
    try {
        return new Date(value).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        });
    } catch {
        return '';
    }
};

const getTicketStorageKey = (user) => {
    const uid = user?._id || user?.username;
    return uid ? `fe_support_tickets_${uid}` : null;
};

const Support = ({ setView }) => {
    const { user } = useContext(AuthContext);
    const [searchQuery, setSearchQuery] = useState('');
    const [faqSearch, setFaqSearch] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [openFaqId, setOpenFaqId] = useState('faq-refund');
    const [faqVotes, setFaqVotes] = useState(() => {
        try {
            const raw = localStorage.getItem('fe_faq_votes');
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    });

    // Real recent orders from MongoDB + instant device cache
    const [recentOrders, setRecentOrders] = useState(() => {
        const cached = readDeviceCache('orders', user);
        return Array.isArray(cached) ? cached.slice(0, 3) : [];
    });
    const [loadingOrders, setLoadingOrders] = useState(false);

    // Phase 1 local ticket drafts (MongoDB Ticket backend planned for Phase 2)
    const [tickets, setTickets] = useState(() => {
        const key = getTicketStorageKey(user);
        if (!key) return [];
        try {
            const raw = localStorage.getItem(key);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    });

    // Modals
    const [showIssueModal, setShowIssueModal] = useState(false);
    const [issueOrder, setIssueOrder] = useState(null);
    const [issueCategory, setIssueCategory] = useState('orders');
    const [issueSubject, setIssueSubject] = useState('');
    const [issueDesc, setIssueDesc] = useState('');
    const [activeTicket, setActiveTicket] = useState(null);

    // Load real orders for logged-in user
    useEffect(() => {
        if (!user?.username) {
            setRecentOrders([]);
            return;
        }
        const cached = readDeviceCache('orders', user);
        if (Array.isArray(cached) && cached.length > 0) {
            setRecentOrders(cached.slice(0, 3));
        } else {
            setLoadingOrders(true);
        }
        axios.get(`${API_BASE_URL}/api/orders/user/${encodeURIComponent(user.username)}`)
            .then(res => {
                if (Array.isArray(res.data)) {
                    writeDeviceCache('orders', user, res.data);
                    setRecentOrders(res.data.slice(0, 3));
                }
            })
            .catch(() => { /* keep cached orders */ })
            .finally(() => setLoadingOrders(false));
    }, [user?._id, user?.username]);

    // Sync local tickets when account changes
    useEffect(() => {
        const key = getTicketStorageKey(user);
        if (!key) {
            setTickets([]);
            return;
        }
        try {
            const raw = localStorage.getItem(key);
            const parsed = raw ? JSON.parse(raw) : [];
            setTickets(Array.isArray(parsed) ? parsed : []);
        } catch {
            setTickets([]);
        }
    }, [user?._id, user?.username]);

    // Close modals on Escape
    useEffect(() => {
        if (!showIssueModal && !activeTicket) return;
        const onKey = (e) => {
            if (e.key === 'Escape') {
                setShowIssueModal(false);
                setActiveTicket(null);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showIssueModal, activeTicket]);

    const scrollToFaq = () => {
        const el = document.getElementById('fe-sup-faq-section');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const handleCategoryClick = (catId) => {
        setSelectedCategory(catId);
        setFaqSearch('');
        setSearchQuery('');
        const firstMatch = FAQS.find(f => f.category === catId);
        if (firstMatch) setOpenFaqId(firstMatch.id);
        scrollToFaq();
    };

    const handlePopularChip = (term) => {
        if (term === 'Contact support') {
            openIssueForm(null, 'orders');
            return;
        }
        setSearchQuery(term);
        setSelectedCategory('all');
        scrollToFaq();
    };

    const openIssueForm = (order = null, defaultCategory = 'orders') => {
        if (!user) {
            toast('Please login to submit a support request', { icon: '🔒' });
            setView('login');
            return;
        }
        setIssueOrder(order);
        setIssueCategory(defaultCategory);
        setIssueSubject(order ? `Help with Order #${String(order._id || '').slice(-6).toUpperCase()}` : '');
        setIssueDesc('');
        setShowIssueModal(true);
    };

    const handleSubmitTicket = (e) => {
        e.preventDefault();
        if (!issueSubject.trim() || !issueDesc.trim()) {
            toast.error('Please enter both a subject and issue description.');
            return;
        }
        const catMeta = SUPPORT_CATEGORIES.find(c => c.id === issueCategory);
        const nowIso = new Date().toISOString();
        const ticketId = `TKT-${String(Date.now()).slice(-5)}`;
        const newTicket = {
            ticketId,
            orderId: issueOrder?._id ? `#${String(issueOrder._id).slice(-6).toUpperCase()}` : 'General',
            category: catMeta?.title || 'General Inquiry',
            subject: issueSubject.trim(),
            description: issueDesc.trim(),
            status: 'Open',
            createdAt: nowIso,
            updatedAt: nowIso,
        };
        const updated = [newTicket, ...tickets];
        setTickets(updated);
        const key = getTicketStorageKey(user);
        if (key) {
            try {
                localStorage.setItem(key, JSON.stringify(updated));
            } catch { /* ignore */ }
        }
        setShowIssueModal(false);
        setIssueOrder(null);
        toast.success(`Support request ${ticketId} saved! Backend ticket sync arrives in Phase 2.`);
    };

    const handleVote = (faqId, choice) => {
        const next = { ...faqVotes, [faqId]: choice };
        setFaqVotes(next);
        try {
            localStorage.setItem('fe_faq_votes', JSON.stringify(next));
        } catch { /* ignore */ }
        toast.success(choice === 'up' ? 'Thanks for your feedback!' : 'Thanks — we will improve this answer.');
    };

    const filteredFaqs = useMemo(() => {
        const q = (searchQuery || faqSearch).trim().toLowerCase();
        return FAQS
            .filter(faq => {
                if (selectedCategory !== 'all' && faq.category !== selectedCategory) return false;
                if (!q) return true;
                return `${faq.q} ${faq.a} ${faq.category}`.toLowerCase().includes(q);
            })
            .sort((a, b) => Number(b.frequent) - Number(a.frequent));
    }, [searchQuery, faqSearch, selectedCategory]);

    return (
        <div className="fe-page-wrap fe-sup-page">
            {/* 1. Main Support Hero */}
            <section className="fe-sup-hero" aria-label="Support search">
                <div className="fe-sup-hero-content">
                    <h1>How can we help you today?</h1>
                    <p className="fe-sup-hero-sub">
                        Find quick answers or get assistance with your FoodExpress orders, payments, and account.
                    </p>

                    <div className="fe-sup-search-box">
                        <FiSearch className="fe-sup-search-icon" />
                        <input
                            type="text"
                            className="fe-sup-search-input"
                            aria-label="Search FAQs and help topics"
                            placeholder="Search for help, orders, refunds..."
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                if (e.target.value) setSelectedCategory('all');
                            }}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                className="fe-sup-search-clear"
                                aria-label="Clear search"
                                onClick={() => setSearchQuery('')}
                            >
                                <FiX size={13} />
                            </button>
                        )}
                    </div>

                    <div className="fe-sup-popular">
                        <span className="fe-sup-popular-label">Popular searches:</span>
                        {POPULAR_SEARCHES.map(topic => (
                            <button
                                key={topic}
                                type="button"
                                className="fe-sup-topic-chip"
                                onClick={() => handlePopularChip(topic)}
                            >
                                {topic}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="fe-sup-hero-visual" aria-hidden="true">
                    <div className="fe-sup-hero-badge">
                        <FiHeadphones size={48} />
                    </div>
                    <span className="fe-sup-hero-bubble">We&apos;re here to help!</span>
                </div>
            </section>

            {/* 2. Support Categories */}
            <section aria-label="Support categories">
                <div className="fe-sup-section-head">
                    <h2 className="fe-sup-section-title">Support Categories</h2>
                    <button
                        type="button"
                        className="fe-sup-link-btn"
                        onClick={() => {
                            setSelectedCategory('all');
                            setSearchQuery('');
                            setFaqSearch('');
                            scrollToFaq();
                        }}
                    >
                        View all →
                    </button>
                </div>

                <div className="fe-sup-cats-grid">
                    {SUPPORT_CATEGORIES.map(cat => {
                        const Icon = cat.icon;
                        const isActive = selectedCategory === cat.id;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                className={`fe-sup-cat-card ${isActive ? 'active' : ''}`}
                                onClick={() => handleCategoryClick(cat.id)}
                            >
                                <span className="fe-sup-cat-icon">
                                    <Icon />
                                </span>
                                <span className="fe-sup-cat-name">{cat.title}</span>
                                <span className="fe-sup-cat-desc">{cat.desc}</span>
                                <span className="fe-sup-cat-cta">Get assistance →</span>
                            </button>
                        );
                    })}
                </div>
            </section>

            {/* 3 & 4. Recent Orders + My Support Tickets */}
            <div className="fe-sup-two-col">
                <section className="fe-sup-panel" aria-label="Your recent orders">
                    <div className="fe-sup-section-head">
                        <h2 className="fe-sup-section-title">Your Recent Orders</h2>
                        <button type="button" className="fe-sup-link-btn" onClick={() => setView('my-orders')}>
                            View all orders →
                        </button>
                    </div>

                    {!user ? (
                        <div className="fe-sup-empty">
                            <p>Sign in to view your recent orders and get order-specific help.</p>
                            <button type="button" className="fe-sup-help-btn" onClick={() => setView('login')}>
                                Sign In
                            </button>
                        </div>
                    ) : loadingOrders ? (
                        <div className="fe-sup-empty">Loading your recent orders...</div>
                    ) : recentOrders.length === 0 ? (
                        <div className="fe-sup-empty">
                            <p>No recent orders found yet.</p>
                            <button type="button" className="fe-sup-help-btn" onClick={() => setView('home')}>
                                Browse Menu
                            </button>
                        </div>
                    ) : (
                        <div className="fe-sup-order-list">
                            {recentOrders.map(order => {
                                const shortId = String(order._id || '').slice(-6).toUpperCase();
                                const itemsList = Array.isArray(order.items) ? order.items : [];
                                const firstImg = itemsList[0]?.image || '/images/cheese_burger.png';
                                const itemSummary = itemsList.length > 0
                                    ? itemsList.map(i => i.name).join(', ')
                                    : 'FoodExpress Order';
                                return (
                                    <div key={order._id} className="fe-sup-order-card">
                                        <img
                                            src={firstImg}
                                            alt={itemSummary}
                                            className="fe-sup-order-thumb"
                                            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/images/veg_pizza.png'; }}
                                        />
                                        <div className="fe-sup-order-body">
                                            <div className="fe-sup-order-title">Order #{shortId}</div>
                                            <div className="fe-sup-order-sub">
                                                FoodExpress • {itemSummary} • ₹{order.totalAmount}
                                            </div>
                                            <div className="fe-sup-order-meta">
                                                <span className={`fe-sup-status-pill ${getStatusClass(order.status)}`}>
                                                    {order.status}
                                                </span>
                                                <span>{formatDateShort(order.createdAt)}</span>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className="fe-sup-help-btn"
                                            onClick={() => openIssueForm(order, 'orders')}
                                        >
                                            Get Help
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>

                <section className="fe-sup-panel" aria-label="My support requests">
                    <div className="fe-sup-section-head">
                        <h2 className="fe-sup-section-title">My Support Tickets</h2>
                        <button
                            type="button"
                            className="fe-sup-link-btn"
                            onClick={() => openIssueForm(null, 'orders')}
                        >
                            + New ticket
                        </button>
                    </div>

                    {!user ? (
                        <div className="fe-sup-empty">
                            <p>Sign in to view and submit support requests.</p>
                            <button type="button" className="fe-sup-help-btn" onClick={() => setView('login')}>
                                Sign In
                            </button>
                        </div>
                    ) : tickets.length === 0 ? (
                        <div className="fe-sup-empty">
                            <FiCheckCircle size={22} color="#F47721" />
                            <p>No support tickets submitted yet. Need help with an order? Click <strong>Get Help</strong> or <strong>+ New ticket</strong>.</p>
                        </div>
                    ) : (
                        <div className="fe-sup-ticket-list">
                            {tickets.slice(0, 4).map(tkt => (
                                <button
                                    key={tkt.ticketId}
                                    type="button"
                                    className="fe-sup-ticket-card"
                                    onClick={() => setActiveTicket(tkt)}
                                >
                                    <span className="fe-sup-ticket-icon">
                                        <FiMessageSquare size={17} />
                                    </span>
                                    <span className="fe-sup-ticket-body">
                                        <span className="fe-sup-ticket-id">#{tkt.ticketId}</span>
                                        <span className="fe-sup-ticket-sub" style={{ display: 'block' }}>
                                            {tkt.category} • {tkt.orderId !== 'General' ? `Order ${tkt.orderId}` : tkt.subject}
                                        </span>
                                    </span>
                                    <span className="fe-sup-ticket-right">
                                        <span className={`fe-sup-status-pill ${getStatusClass(tkt.status)}`}>
                                            {tkt.status}
                                        </span>
                                        <span className="fe-sup-ticket-date">
                                            {formatDateShort(tkt.updatedAt || tkt.createdAt)}
                                        </span>
                                    </span>
                                    <FiChevronRight color="#999999" size={16} />
                                </button>
                            ))}
                        </div>
                    )}
                </section>
            </div>

            {/* 5 & 6. Frequently Asked Questions + Contact Support */}
            <div className="fe-sup-bottom-grid" id="fe-sup-faq-section">
                <section className="fe-sup-panel" aria-label="Frequently asked questions">
                    <div className="fe-sup-faq-head">
                        <h2 className="fe-sup-section-title">Frequently Asked Questions</h2>
                        <div className="fe-sup-faq-search">
                            <FiSearch className="fe-sup-faq-search-icon" />
                            <input
                                type="text"
                                aria-label="Search FAQs"
                                placeholder="Search FAQs..."
                                value={faqSearch}
                                onChange={(e) => {
                                    setFaqSearch(e.target.value);
                                    if (searchQuery) setSearchQuery('');
                                }}
                            />
                        </div>
                    </div>

                    <div className="fe-sup-faq-filters">
                        <button
                            type="button"
                            className={`fe-sup-faq-chip ${selectedCategory === 'all' ? 'active' : ''}`}
                            onClick={() => setSelectedCategory('all')}
                        >
                            All
                        </button>
                        {SUPPORT_CATEGORIES.map(cat => (
                            <button
                                key={cat.id}
                                type="button"
                                className={`fe-sup-faq-chip ${selectedCategory === cat.id ? 'active' : ''}`}
                                onClick={() => setSelectedCategory(cat.id)}
                            >
                                {cat.title.split(' ')[0]}
                            </button>
                        ))}
                    </div>

                    {filteredFaqs.length === 0 ? (
                        <div className="fe-sup-empty">
                            <p>No matching FAQs found for &ldquo;{searchQuery || faqSearch}&rdquo;.</p>
                            <button
                                type="button"
                                className="fe-sup-help-btn"
                                onClick={() => {
                                    setSearchQuery('');
                                    setFaqSearch('');
                                    setSelectedCategory('all');
                                }}
                            >
                                Reset Filters
                            </button>
                        </div>
                    ) : (
                        filteredFaqs.map(faq => {
                            const isOpen = openFaqId === faq.id;
                            const vote = faqVotes[faq.id];
                            return (
                                <div key={faq.id} className="fe-sup-faq-item">
                                    <button
                                        type="button"
                                        className="fe-sup-faq-q"
                                        aria-expanded={isOpen}
                                        onClick={() => setOpenFaqId(isOpen ? '' : faq.id)}
                                    >
                                        <span>{faq.q}</span>
                                        <FiChevronDown
                                            style={{
                                                transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                                transition: 'transform 0.18s ease',
                                                flexShrink: 0,
                                            }}
                                        />
                                    </button>
                                    {isOpen && (
                                        <>
                                            <p className="fe-sup-faq-a">{faq.a}</p>
                                            <div className="fe-sup-faq-feedback">
                                                <span>Was this helpful?</span>
                                                <button
                                                    type="button"
                                                    className={`fe-sup-vote-btn ${vote === 'up' ? 'active' : ''}`}
                                                    onClick={() => handleVote(faq.id, 'up')}
                                                >
                                                    <FiThumbsUp size={12} /> Helpful
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`fe-sup-vote-btn ${vote === 'down' ? 'active' : ''}`}
                                                    onClick={() => handleVote(faq.id, 'down')}
                                                >
                                                    <FiThumbsDown size={12} /> Not helpful
                                                </button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            );
                        })
                    )}
                </section>

                <aside className="fe-sup-contact-card" aria-label="Contact support">
                    <div className="fe-sup-contact-top">
                        <span className="fe-sup-contact-avatar">
                            <FiHeadphones size={26} />
                        </span>
                        <div>
                            <h2>Still need help?</h2>
                            <p>Our support team is ready to assist you.</p>
                        </div>
                    </div>

                    <div className="fe-sup-contact-actions">
                        <a href={`mailto:${SUPPORT_EMAIL}`} className="fe-sup-contact-tile">
                            <FiMail size={18} color="#C2520A" style={{ flexShrink: 0 }} />
                            <div style={{ minWidth: 0 }}>
                                <div className="fe-sup-contact-tile-label">Email Support</div>
                                <div className="fe-sup-contact-tile-val">{SUPPORT_EMAIL}</div>
                            </div>
                        </a>

                        <a href={`tel:${SUPPORT_PHONE}`} className="fe-sup-contact-tile">
                            <FiPhone size={18} color="#C2520A" style={{ flexShrink: 0 }} />
                            <div style={{ minWidth: 0 }}>
                                <div className="fe-sup-contact-tile-label">Call Support</div>
                                <div className="fe-sup-contact-tile-val">{SUPPORT_PHONE_DISPLAY}</div>
                            </div>
                        </a>
                    </div>

                    <button
                        type="button"
                        className="fe-sup-contact-btn"
                        onClick={() => openIssueForm(null, 'orders')}
                    >
                        <FiMessageSquare size={16} /> Contact Support
                    </button>

                    <div className="fe-sup-hours">
                        <FiClock size={14} />
                        <span>Mon – Sun: 9:00 AM – 11:00 PM IST</span>
                    </div>
                </aside>
            </div>

            {/* Issue Submission Modal */}
            {showIssueModal && (
                <div className="fe-sup-modal-backdrop" onClick={() => setShowIssueModal(false)}>
                    <div
                        className="fe-sup-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Submit a support request"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="fe-sup-modal-head">
                            <h3>
                                {issueOrder
                                    ? `Get Help • Order #${String(issueOrder._id || '').slice(-6).toUpperCase()}`
                                    : 'Submit Support Request'}
                            </h3>
                            <button
                                type="button"
                                className="fe-sup-modal-close"
                                aria-label="Close modal"
                                onClick={() => setShowIssueModal(false)}
                            >
                                <FiX size={16} />
                            </button>
                        </div>

                        <div className="fe-sup-modal-note">
                            Phase 1 preview: requests are saved locally on your device. Full MongoDB ticket tracking &amp; admin replies will be connected in Phase 2.
                        </div>

                        <form onSubmit={handleSubmitTicket}>
                            <div className="fe-sup-form-group">
                                <label htmlFor="sup-cat">Issue Category</label>
                                <select
                                    id="sup-cat"
                                    className="fe-sup-select"
                                    value={issueCategory}
                                    onChange={(e) => setIssueCategory(e.target.value)}
                                >
                                    {SUPPORT_CATEGORIES.map(cat => (
                                        <option key={cat.id} value={cat.id}>{cat.title}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="fe-sup-form-group">
                                <label htmlFor="sup-subject">Subject</label>
                                <input
                                    id="sup-subject"
                                    type="text"
                                    className="fe-sup-input"
                                    placeholder="Briefly summarize the issue"
                                    value={issueSubject}
                                    onChange={(e) => setIssueSubject(e.target.value)}
                                    required
                                />
                            </div>

                            <div className="fe-sup-form-group">
                                <label htmlFor="sup-desc">Description</label>
                                <textarea
                                    id="sup-desc"
                                    rows={3}
                                    className="fe-sup-textarea"
                                    placeholder="Tell us what happened so we can help quickly..."
                                    value={issueDesc}
                                    onChange={(e) => setIssueDesc(e.target.value)}
                                    required
                                />
                            </div>

                            <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
                                <button
                                    type="button"
                                    className="fe-secondary-btn"
                                    style={{ flex: 1 }}
                                    onClick={() => setShowIssueModal(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="fe-sup-help-btn"
                                    style={{ flex: 1, height: '40px' }}
                                >
                                    Submit Request
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Ticket Details Modal */}
            {activeTicket && (
                <div className="fe-sup-modal-backdrop" onClick={() => setActiveTicket(null)}>
                    <div
                        className="fe-sup-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-label={`Ticket ${activeTicket.ticketId} details`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="fe-sup-modal-head">
                            <h3>Ticket #{activeTicket.ticketId}</h3>
                            <button
                                type="button"
                                className="fe-sup-modal-close"
                                aria-label="Close ticket details"
                                onClick={() => setActiveTicket(null)}
                            >
                                <FiX size={16} />
                            </button>
                        </div>

                        <div className="fe-sup-detail-row">
                            <span>Status</span>
                            <span className={`fe-sup-status-pill ${getStatusClass(activeTicket.status)}`}>
                                {activeTicket.status}
                            </span>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Related Order</span>
                            <strong>{activeTicket.orderId}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Category</span>
                            <strong>{activeTicket.category}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Submitted</span>
                            <strong>{formatDateShort(activeTicket.createdAt)}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Last Updated</span>
                            <strong>{formatDateShort(activeTicket.updatedAt)}</strong>
                        </div>

                        <div style={{ marginTop: '12px' }}>
                            <div style={{ fontSize: '12px', fontWeight: 700, color: '#444444', marginBottom: '4px' }}>
                                {activeTicket.subject}
                            </div>
                            <p style={{ margin: 0, fontSize: '13px', color: '#555555', lineHeight: 1.5 }}>
                                {activeTicket.description}
                            </p>
                        </div>

                        <button
                            type="button"
                            className="fe-sup-contact-btn"
                            style={{ marginTop: '16px', height: '38px' }}
                            onClick={() => setActiveTicket(null)}
                        >
                            Close
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Support;
