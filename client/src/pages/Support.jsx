import React, { useState, useContext, useEffect, useMemo, useCallback } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import {
    FiSearch, FiX, FiPackage, FiCreditCard, FiTruck, FiSlash,
    FiUser, FiTag, FiHeadphones, FiMail, FiPhone, FiClock,
    FiChevronDown, FiChevronRight, FiThumbsUp, FiThumbsDown,
    FiMessageSquare, FiCheckCircle, FiUpload, FiRefreshCw
} from 'react-icons/fi';
import { AuthContext } from '../context/AuthContext';
import API_BASE_URL from '../config';
import { readDeviceCache, writeDeviceCache } from '../utils/deviceCache';
import {
    createSupportTicket,
    fetchMyTickets,
    fetchSupportTicketById,
    reopenSupportTicket,
} from '../services/supportApi';
import './CustomerPages.css';
import './Support.css';

const SUPPORT_EMAIL = 'support@foodexpress.app';
const SUPPORT_PHONE = '+9118001234567';
const SUPPORT_PHONE_DISPLAY = '+91 1800 123 4567';

const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const POPULAR_SEARCHES = [
    'Order tracking',
    'Refund status',
    'Cancel order',
    'Missing item',
    'Contact support',
];

const SUPPORT_CATEGORIES = [
    { id: 'orders', title: 'Orders & Tracking', desc: 'Track or report order problems', icon: FiPackage },
    { id: 'payments', title: 'Payments & Refunds', desc: 'Payment, refund and billing', icon: FiCreditCard },
    { id: 'delivery', title: 'Delivery Problems', desc: 'Late delivery or missing items', icon: FiTruck },
    { id: 'cancellations', title: 'Cancellations', desc: 'Cancel orders and refund rules', icon: FiSlash },
    { id: 'account', title: 'Account & Profile', desc: 'Login, address and notifications', icon: FiUser },
    { id: 'offers', title: 'Offers & Coupons', desc: 'Use promo codes and rewards', icon: FiTag },
];

const COMPLAINT_CATEGORIES = [
    'Missing Item',
    'Wrong Item Delivered',
    'Food Quality Issue',
    'Damaged Packaging',
    'Late Delivery',
    'Order Not Delivered',
    'Payment Deducted but Order Not Confirmed',
    'Other Issues',
];

const RESOLUTION_OPTIONS = ['Refund', 'Replacement', 'Support Assistance'];

const FAQS = [
    {
        id: 'faq-refund',
        category: 'payments',
        frequent: true,
        q: 'How do I get a refund?',
        a: 'Cancelled orders are refunded to your FoodExpress Wallet automatically. If you paid online and have not received your refund within 3–5 business days, click Get Help on that order to submit a complaint.'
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
        a: 'Select your recent order under "Your Recent Orders" above, click Get Help, choose Missing Item, attach a photo if available, and submit your complaint.'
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

const fileToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
});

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

    // Real recent orders (instant device cache + MongoDB sync)
    const [recentOrders, setRecentOrders] = useState(() => {
        const cached = readDeviceCache('orders', user);
        return Array.isArray(cached) ? cached.slice(0, 3) : [];
    });
    const [loadingOrders, setLoadingOrders] = useState(false);

    // Real MongoDB support tickets (instant device cache + MongoDB sync)
    const [tickets, setTickets] = useState(() => {
        const cached = readDeviceCache('support_tickets', user);
        return Array.isArray(cached) ? cached : [];
    });
    const [loadingTickets, setLoadingTickets] = useState(false);

    // Issue Submission Modal states
    const [showIssueModal, setShowIssueModal] = useState(false);
    const [issueOrder, setIssueOrder] = useState(null);
    const [issueCategory, setIssueCategory] = useState('Missing Item');
    const [issueDesc, setIssueDesc] = useState('');
    const [requestedResolution, setRequestedResolution] = useState('Refund');
    const [attachments, setAttachments] = useState([]);
    const [formError, setFormError] = useState('');
    const [submittingTicket, setSubmittingTicket] = useState(false);

    // Ticket Details Modal states
    const [activeTicket, setActiveTicket] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [reopening, setReopening] = useState(false);

    const loadTickets = useCallback(async (retryCount = 0) => {
        if (!user) {
            setTickets([]);
            return;
        }
        const cached = readDeviceCache('support_tickets', user);
        if (Array.isArray(cached)) {
            setTickets(cached);
        } else {
            setLoadingTickets(true);
        }
        try {
            const list = await fetchMyTickets();
            setTickets(list);
            writeDeviceCache('support_tickets', user, list);
        } catch (err) {
            if (err.response?.status === 401 && retryCount < 1 && localStorage.getItem('authToken')) {
                setTimeout(() => loadTickets(retryCount + 1), 350);
                return;
            }
            console.warn('Could not load support tickets:', err.message);
        } finally {
            setLoadingTickets(false);
        }
    }, [user]);

    useEffect(() => {
        if (!user?.username) {
            setRecentOrders([]);
            setTickets([]);
            return;
        }
        const cachedOrders = readDeviceCache('orders', user);
        if (Array.isArray(cachedOrders) && cachedOrders.length > 0) {
            setRecentOrders(cachedOrders.slice(0, 3));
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

        loadTickets();
    }, [user?._id, user?.username, user?.authToken]);

    useEffect(() => {
        if (!showIssueModal && !activeTicket) return;
        const onKey = (e) => {
            if (e.key === 'Escape' && !submittingTicket && !reopening) {
                setShowIssueModal(false);
                setActiveTicket(null);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showIssueModal, activeTicket, submittingTicket, reopening]);

    const scrollToFaq = () => {
        const el = document.getElementById('fe-sup-faq-section');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const handleCategoryClick = (catId) => {
        if (catId === 'payments') {
            setView('refund-support');
            return;
        }
        setSelectedCategory(catId);
        setFaqSearch('');
        setSearchQuery('');
        const firstMatch = FAQS.find(f => f.category === catId);
        if (firstMatch) setOpenFaqId(firstMatch.id);
        scrollToFaq();
    };

    const handlePopularChip = (term) => {
        if (term === 'Contact support') {
            setView('support-chat');
            return;
        }
        if (term === 'Refund status') {
            setView('refund-support');
            return;
        }
        setSearchQuery(term);
        setSelectedCategory('all');
        scrollToFaq();
    };

    const openIssueForm = (order = null, defaultCategory = 'Missing Item') => {
        if (!user) {
            toast('Please login to report an issue', { icon: '🔒' });
            setView('login');
            return;
        }
        setIssueOrder(order);
        setIssueCategory(defaultCategory);
        setIssueDesc('');
        setRequestedResolution(order ? 'Refund' : 'Support Assistance');
        setAttachments([]);
        setFormError('');
        setShowIssueModal(true);
    };

    const handleFileSelect = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (files.length === 0) return;
        setFormError('');

        if (attachments.length + files.length > MAX_ATTACHMENTS) {
            setFormError(`You can upload up to ${MAX_ATTACHMENTS} evidence images.`);
            return;
        }

        const added = [];
        for (const file of files) {
            if (!ALLOWED_MIME_TYPES.includes(file.type)) {
                setFormError('Only JPEG, PNG, and WEBP image files are allowed.');
                return;
            }
            if (file.size > MAX_FILE_BYTES) {
                setFormError(`"${file.name}" exceeds the 2 MB size limit.`);
                return;
            }
            try {
                const dataUrl = await fileToDataUrl(file);
                added.push({
                    name: file.name,
                    mimeType: file.type,
                    size: file.size,
                    dataUrl,
                });
            } catch {
                setFormError(`Could not read "${file.name}".`);
                return;
            }
        }
        setAttachments(prev => [...prev, ...added]);
    };

    const handleRemoveAttachment = (idx) => {
        setAttachments(prev => prev.filter((_, i) => i !== idx));
    };

    const handleSubmitTicket = async (e) => {
        e.preventDefault();
        setFormError('');

        const cleanDesc = issueDesc.trim();
        if (cleanDesc.length < 10) {
            setFormError('Please describe the issue in at least 10 characters.');
            return;
        }

        setSubmittingTicket(true);
        try {
            const payload = {
                orderId: issueOrder?._id || null,
                restaurantName: 'FoodExpress',
                issueCategory,
                description: cleanDesc,
                attachments,
                requestedResolution,
            };
            const res = await createSupportTicket(payload);
            const created = res.ticket;
            if (created) {
                const updated = [created, ...tickets.filter(t => t.ticketId !== created.ticketId)];
                setTickets(updated);
                writeDeviceCache('support_tickets', user, updated);
                toast.success(`Complaint submitted! Ticket ID: ${created.ticketId}`);
            } else {
                toast.success('Complaint submitted successfully!');
                loadTickets();
            }
            setShowIssueModal(false);
            setIssueOrder(null);
            setAttachments([]);
            setIssueDesc('');
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to submit complaint. Please try again.';
            setFormError(msg);
            toast.error(msg);
        } finally {
            setSubmittingTicket(false);
        }
    };

    const handleOpenTicket = async (tkt) => {
        setActiveTicket(tkt);
        setLoadingDetail(true);
        try {
            const fresh = await fetchSupportTicketById(tkt.ticketId);
            if (fresh) {
                setActiveTicket(fresh);
                setTickets(prev => {
                    const next = prev.map(item => item.ticketId === fresh.ticketId ? fresh : item);
                    writeDeviceCache('support_tickets', user, next);
                    return next;
                });
            }
        } catch {
            // Keep cached ticket snapshot
        } finally {
            setLoadingDetail(false);
        }
    };

    const handleReopenTicket = async (ticketId) => {
        setReopening(true);
        try {
            const res = await reopenSupportTicket(ticketId);
            const updatedTicket = res.ticket;
            if (updatedTicket) {
                setActiveTicket(updatedTicket);
                setTickets(prev => {
                    const next = prev.map(item => item.ticketId === updatedTicket.ticketId ? updatedTicket : item);
                    writeDeviceCache('support_tickets', user, next);
                    return next;
                });
            }
            toast.success(`Ticket ${ticketId} reopened!`);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not reopen ticket.');
        } finally {
            setReopening(false);
        }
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
                                <span className="fe-sup-cat-icon"><Icon /></span>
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
                            <p>Sign in to view your recent orders and report order-specific issues.</p>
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
                                            onClick={() => openIssueForm(order, 'Missing Item')}
                                        >
                                            Get Help
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>

                <section className="fe-sup-panel" aria-label="My support tickets">
                    <div className="fe-sup-section-head">
                        <h2 className="fe-sup-section-title">My Support Tickets</h2>
                        <button
                            type="button"
                            className="fe-sup-link-btn"
                            onClick={() => setView('support-tickets')}
                        >
                            View all tickets →
                        </button>
                    </div>

                    {!user ? (
                        <div className="fe-sup-empty">
                            <p>Sign in to view and submit support requests.</p>
                            <button type="button" className="fe-sup-help-btn" onClick={() => setView('login')}>
                                Sign In
                            </button>
                        </div>
                    ) : loadingTickets ? (
                        <div className="fe-sup-empty">Loading your support tickets...</div>
                    ) : tickets.length === 0 ? (
                        <div className="fe-sup-empty">
                            <FiCheckCircle size={22} color="#F47721" />
                            <p>No support tickets submitted yet. Need help with an order? Click <strong>Get Help</strong> or <strong>+ New ticket</strong>.</p>
                        </div>
                    ) : (
                        <div className="fe-sup-ticket-list">
                            {tickets.slice(0, 6).map(tkt => (
                                <button
                                    key={tkt.ticketId}
                                    type="button"
                                    className="fe-sup-ticket-card"
                                    onClick={() => handleOpenTicket(tkt)}
                                >
                                    <span className="fe-sup-ticket-icon">
                                        <FiMessageSquare size={17} />
                                    </span>
                                    <span className="fe-sup-ticket-body">
                                        <span className="fe-sup-ticket-id">#{tkt.ticketId}</span>
                                        <span className="fe-sup-ticket-sub" style={{ display: 'block' }}>
                                            {tkt.issueCategory}{tkt.orderId ? ` • Order #${String(tkt.orderId).slice(-6).toUpperCase()}` : ''}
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

            {/* 5 & 6. FAQ + Contact Support */}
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
                        onClick={() => setView('support-chat')}
                    >
                        <FiMessageSquare size={16} /> Live Support Chat
                    </button>

                    <div className="fe-sup-hours">
                        <FiClock size={14} />
                        <span>Mon – Sun: 9:00 AM – 11:00 PM IST</span>
                    </div>
                </aside>
            </div>

            {/* Order Issue Reporting Modal (Connected to MongoDB) */}
            {showIssueModal && (
                <div className="fe-sup-modal-backdrop" onClick={() => !submittingTicket && setShowIssueModal(false)}>
                    <div
                        className="fe-sup-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Report an order issue"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="fe-sup-modal-head">
                            <h3>
                                {issueOrder
                                    ? `Report Issue • Order #${String(issueOrder._id || '').slice(-6).toUpperCase()}`
                                    : 'Submit Support Complaint'}
                            </h3>
                            <button
                                type="button"
                                className="fe-sup-modal-close"
                                aria-label="Close modal"
                                disabled={submittingTicket}
                                onClick={() => setShowIssueModal(false)}
                            >
                                <FiX size={16} />
                            </button>
                        </div>

                        {issueOrder && (
                            <div className="fe-sup-order-info-box">
                                <div>
                                    <strong>FoodExpress</strong>
                                    <div style={{ color: '#666666', fontSize: '11.5px' }}>
                                        Order #{String(issueOrder._id || '').slice(-6).toUpperCase()} • ₹{issueOrder.totalAmount}
                                    </div>
                                </div>
                                <span className={`fe-sup-status-pill ${getStatusClass(issueOrder.status)}`}>
                                    {issueOrder.status}
                                </span>
                            </div>
                        )}

                        <form onSubmit={handleSubmitTicket}>
                            <div className="fe-sup-form-group">
                                <label htmlFor="sup-cat">Issue Category *</label>
                                <select
                                    id="sup-cat"
                                    className="fe-sup-select"
                                    value={issueCategory}
                                    onChange={(e) => setIssueCategory(e.target.value)}
                                    required
                                >
                                    {COMPLAINT_CATEGORIES.map(cat => (
                                        <option key={cat} value={cat}>{cat}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="fe-sup-form-group">
                                <label>Preferred Resolution</label>
                                <div className="fe-sup-res-pills" role="radiogroup" aria-label="Preferred resolution">
                                    {RESOLUTION_OPTIONS.map(opt => (
                                        <button
                                            key={opt}
                                            type="button"
                                            role="radio"
                                            aria-checked={requestedResolution === opt}
                                            className={`fe-sup-res-pill ${requestedResolution === opt ? 'active' : ''}`}
                                            onClick={() => setRequestedResolution(opt)}
                                        >
                                            {opt}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="fe-sup-form-group">
                                <label htmlFor="sup-desc">
                                    Detailed Issue Description *{' '}
                                    <span style={{ color: '#888888', fontWeight: 400 }}>({issueDesc.length}/2000)</span>
                                </label>
                                <textarea
                                    id="sup-desc"
                                    rows={3}
                                    maxLength={2000}
                                    className="fe-sup-textarea"
                                    placeholder="Describe what went wrong (minimum 10 characters)..."
                                    value={issueDesc}
                                    onChange={(e) => setIssueDesc(e.target.value)}
                                    required
                                />
                            </div>

                            <div className="fe-sup-form-group">
                                <label>Evidence Photos (optional, max 3 • JPEG/PNG/WEBP • 2 MB each)</label>
                                {attachments.length < MAX_ATTACHMENTS && (
                                    <label className="fe-sup-upload-box">
                                        <FiUpload size={15} />
                                        <span>Upload Evidence Image</span>
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            multiple
                                            style={{ display: 'none' }}
                                            onChange={handleFileSelect}
                                        />
                                    </label>
                                )}
                                {attachments.length > 0 && (
                                    <div className="fe-sup-att-grid">
                                        {attachments.map((att, idx) => (
                                            <div key={`${att.name}-${idx}`} className="fe-sup-att-item">
                                                <img src={att.dataUrl} alt={att.name} />
                                                <button
                                                    type="button"
                                                    className="fe-sup-att-remove"
                                                    aria-label={`Remove ${att.name}`}
                                                    onClick={() => handleRemoveAttachment(idx)}
                                                >
                                                    <FiX size={11} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {formError && <div className="fe-sup-error-text">{formError}</div>}

                            <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
                                <button
                                    type="button"
                                    className="fe-secondary-btn"
                                    style={{ flex: 1 }}
                                    disabled={submittingTicket}
                                    onClick={() => setShowIssueModal(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="fe-sup-help-btn"
                                    style={{ flex: 1, height: '40px', opacity: submittingTicket ? 0.7 : 1 }}
                                    disabled={submittingTicket}
                                >
                                    {submittingTicket ? 'Submitting...' : 'Submit Complaint'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Ticket Details Modal */}
            {activeTicket && (
                <div className="fe-sup-modal-backdrop" onClick={() => !reopening && setActiveTicket(null)}>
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

                        {loadingDetail && (
                            <div style={{ fontSize: '12px', color: '#888888', marginBottom: '8px' }}>
                                Refreshing latest status...
                            </div>
                        )}

                        <div className="fe-sup-detail-row">
                            <span>Status</span>
                            <span className={`fe-sup-status-pill ${getStatusClass(activeTicket.status)}`}>
                                {activeTicket.status}
                            </span>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Related Order</span>
                            <strong>{activeTicket.orderId ? `#${String(activeTicket.orderId).slice(-6).toUpperCase()}` : 'General'}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Restaurant</span>
                            <strong>{activeTicket.restaurantName || 'FoodExpress'}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Category</span>
                            <strong>{activeTicket.issueCategory}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Resolution</span>
                            <strong>{activeTicket.requestedResolution || 'Support Assistance'}</strong>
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
                                Issue Description
                            </div>
                            <p style={{ margin: 0, fontSize: '13px', color: '#555555', lineHeight: 1.5 }}>
                                {activeTicket.description}
                            </p>
                        </div>

                        {Array.isArray(activeTicket.attachments) && activeTicket.attachments.length > 0 && (
                            <div style={{ marginTop: '12px' }}>
                                <div style={{ fontSize: '12px', fontWeight: 700, color: '#444444', marginBottom: '6px' }}>
                                    Evidence Photos ({activeTicket.attachments.length})
                                </div>
                                <div className="fe-sup-att-grid">
                                    {activeTicket.attachments.map((att, idx) => (
                                        <a
                                            key={idx}
                                            href={att.dataUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="fe-sup-att-item"
                                        >
                                            <img src={att.dataUrl} alt={att.name || `Evidence ${idx + 1}`} />
                                        </a>
                                    ))}
                                </div>
                            </div>
                        )}

                        {activeTicket.adminResponse && (
                            <div className="fe-sup-admin-reply">
                                <strong>FoodExpress Support Reply:</strong>
                                <div>{activeTicket.adminResponse}</div>
                            </div>
                        )}

                        <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                            {['Resolved', 'Closed'].includes(activeTicket.status) && (
                                <button
                                    type="button"
                                    className="fe-secondary-btn"
                                    style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                                    disabled={reopening}
                                    onClick={() => handleReopenTicket(activeTicket.ticketId)}
                                >
                                    <FiRefreshCw size={14} /> {reopening ? 'Reopening...' : 'Reopen Ticket'}
                                </button>
                            )}
                            <button
                                type="button"
                                className="fe-sup-contact-btn"
                                style={{ flex: 1, height: '38px' }}
                                onClick={() => setActiveTicket(null)}
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Support;
