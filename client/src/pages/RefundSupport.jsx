import React, { useContext, useEffect, useMemo, useState, useCallback } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import {
    FiArrowLeft, FiPlus, FiDollarSign, FiInfo, FiX, FiChevronRight, FiExternalLink
} from 'react-icons/fi';
import { AuthContext } from '../context/AuthContext';
import { useRealtimeUpdates } from '../hooks/useRealtimeUpdates';
import API_BASE_URL from '../config';
import { readDeviceCache, writeDeviceCache } from '../utils/deviceCache';
import { createRefundRequest, fetchMyRefunds, fetchRefundById } from '../services/refundApi';
import { fetchMyTickets } from '../services/supportApi';
import './CustomerPages.css';
import './Support.css';
import './SupportTickets.css';
import './RefundSupport.css';
import { LoadingBlock } from '../components/LoadingSpinner';

const STATUS_TABS = ['All', 'Requested', 'Under Review', 'Approved', 'Rejected', 'Processing', 'Completed'];

const getStatusClass = (status) =>
    String(status || 'Requested').toLowerCase().replace(/\s+/g, '-');

const formatDateTime = (value) => {
    if (!value) return '';
    try {
        return new Date(value).toLocaleString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });
    } catch {
        return '';
    }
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

const RefundSupport = ({ setView }) => {
    const { user } = useContext(AuthContext);
    const [refunds, setRefunds] = useState([]);
    const [orders, setOrders] = useState(() => {
        const cached = readDeviceCache('orders', user);
        return Array.isArray(cached) ? cached : [];
    });
    const [tickets, setTickets] = useState(() => {
        const cached = readDeviceCache('support_tickets', user);
        return Array.isArray(cached) ? cached : [];
    });
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('All');

    // Request Modal
    const [showNewModal, setShowNewModal] = useState(false);
    const [selectedOrderId, setSelectedOrderId] = useState('');
    const [requestedAmount, setRequestedAmount] = useState('');
    const [reason, setReason] = useState('');
    const [linkedTicketId, setLinkedTicketId] = useState('');
    const [txnRef, setTxnRef] = useState('');
    const [formError, setFormError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Detail Modal
    const [activeRefund, setActiveRefund] = useState(null);

    const loadData = useCallback(async () => {
        if (!user?.username) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const [rList, oRes, tList] = await Promise.all([
                fetchMyRefunds().catch(() => []),
                axios.get(`${API_BASE_URL}/api/orders/user/${encodeURIComponent(user.username)}`).catch(() => ({ data: [] })),
                fetchMyTickets().catch(() => []),
            ]);
            setRefunds(Array.isArray(rList) ? rList : []);
            if (Array.isArray(oRes.data)) {
                setOrders(oRes.data);
                writeDeviceCache('orders', user, oRes.data);
            }
            if (Array.isArray(tList)) {
                setTickets(tList);
                writeDeviceCache('support_tickets', user, tList);
            }
        } finally {
            setLoading(false);
        }
    }, [user]);

    useEffect(() => {
        loadData();
    }, [user?._id, user?.username, user?.authToken]);

    // Real-time refund status updates from Admin
    useRealtimeUpdates({
        'refund:approved': () => loadData(),
        'refund:rejected': () => loadData(),
        'refund:completed': () => loadData(),
        'refund:updated': () => loadData(),
    }, () => loadData());

    useEffect(() => {
        if (!showNewModal && !activeRefund) return;
        const onKey = (e) => {
            if (e.key === 'Escape' && !submitting) {
                setShowNewModal(false);
                setActiveRefund(null);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showNewModal, activeRefund, submitting]);

    const openNewRefundModal = () => {
        if (!user) {
            toast('Please login to request a refund', { icon: '🔒' });
            setView('login');
            return;
        }
        const firstOrder = orders[0];
        setSelectedOrderId(firstOrder?._id || '');
        setRequestedAmount(firstOrder ? String(firstOrder.totalAmount) : '');
        setReason('');
        setLinkedTicketId('');
        setTxnRef('');
        setFormError('');
        setShowNewModal(true);
    };

    const handleOrderChange = (orderId) => {
        setSelectedOrderId(orderId);
        const match = orders.find(o => o._id === orderId);
        setRequestedAmount(match ? String(match.totalAmount) : '');
    };

    const handleSubmitRefund = async (e) => {
        e.preventDefault();
        setFormError('');

        if (!selectedOrderId) {
            setFormError('Please select an order.');
            return;
        }
        const amt = Number(requestedAmount);
        const orderDoc = orders.find(o => o._id === selectedOrderId);
        if (!Number.isFinite(amt) || amt <= 0) {
            setFormError('Enter a valid refund amount greater than ₹0.');
            return;
        }
        if (orderDoc && amt > Number(orderDoc.totalAmount || 0)) {
            setFormError(`Refund amount cannot exceed ₹${orderDoc.totalAmount}.`);
            return;
        }
        if (reason.trim().length < 10) {
            setFormError('Please explain the refund reason in at least 10 characters.');
            return;
        }

        setSubmitting(true);
        try {
            const res = await createRefundRequest({
                orderId: selectedOrderId,
                requestedAmount: amt,
                reason: reason.trim(),
                ticketId: linkedTicketId || null,
                transactionReference: txnRef.trim(),
            });
            if (res.refund) {
                setRefunds(prev => [res.refund, ...prev]);
                toast.success(`Refund request ${res.refund.refundId} submitted for admin review.`);
            } else {
                toast.success('Refund request submitted for admin review.');
                loadData();
            }
            setShowNewModal(false);
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to submit refund request.';
            setFormError(msg);
            toast.error(msg);
        } finally {
            setSubmitting(false);
        }
    };

    const handleOpenRefund = async (rfd) => {
        setActiveRefund(rfd);
        try {
            const fresh = await fetchRefundById(rfd.refundId);
            if (fresh) {
                setActiveRefund(fresh);
                setRefunds(prev => prev.map(item => item.refundId === fresh.refundId ? fresh : item));
            }
        } catch {
            // keep local snapshot
        }
    };

    const filteredRefunds = useMemo(() => {
        if (activeTab === 'All') return refunds;
        return refunds.filter(r => r.status === activeTab);
    }, [refunds, activeTab]);

    const tabCount = (tab) => (tab === 'All' ? refunds.length : refunds.filter(r => r.status === tab).length);

    if (!user) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <h2>Sign in to view Refund &amp; Payment Support</h2>
                    <p>Track refund requests and review status updates for your orders.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="fe-page-wrap fe-rfd-page">
            <div className="fe-rfd-header">
                <div className="fe-rfd-header-left">
                    <button
                        type="button"
                        className="fe-rfd-back-btn"
                        aria-label="Back to Support Center"
                        onClick={() => setView('support')}
                    >
                        <FiArrowLeft size={18} />
                    </button>
                    <div>
                        <h1>Refund &amp; Payment Support</h1>
                        <p>Request and track order refunds reviewed by the FoodExpress team</p>
                    </div>
                </div>
                <button type="button" className="fe-sup-help-btn" onClick={openNewRefundModal} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <FiPlus size={14} /> Request Refund
                </button>
            </div>

            <div className="fe-rfd-notice">
                <FiInfo size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                    <strong>Admin-Reviewed Refunds:</strong> Automated payment gateway refunds are not enabled yet. Every request starts as <strong>Requested</strong> and is reviewed manually by our team before any refund is approved or completed.
                </span>
            </div>

            <div className="fe-rfd-tabs" role="tablist" aria-label="Filter refunds by status">
                {STATUS_TABS.map(tab => (
                    <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab}
                        className={`fe-rfd-tab ${activeTab === tab ? 'active' : ''}`}
                        onClick={() => setActiveTab(tab)}
                    >
                        {tab} ({tabCount(tab)})
                    </button>
                ))}
            </div>

            {loading ? (
                <LoadingBlock label="Loading refund requests..." />
            ) : filteredRefunds.length === 0 ? (
                <div className="fe-sup-empty" style={{ padding: '32px 16px' }}>
                    <FiDollarSign size={24} color="#F47721" />
                    <p style={{ marginTop: '8px' }}>
                        {activeTab === 'All'
                            ? 'No refund requests submitted yet.'
                            : `No refund requests with status "${activeTab}".`}
                    </p>
                    {activeTab === 'All' && orders.length > 0 && (
                        <button type="button" className="fe-sup-help-btn" onClick={openNewRefundModal}>
                            Request a Refund
                        </button>
                    )}
                </div>
            ) : (
                <div className="fe-rfd-list">
                    {filteredRefunds.map(rfd => (
                        <button
                            key={rfd.refundId}
                            type="button"
                            className="fe-rfd-card"
                            onClick={() => handleOpenRefund(rfd)}
                        >
                            <span className="fe-rfd-icon"><FiDollarSign size={18} /></span>
                            <span className="fe-rfd-body">
                                <span className="fe-rfd-top">
                                    <span className="fe-rfd-id">#{rfd.refundId}</span>
                                    <span className="fe-rfd-order">• Order #{String(rfd.orderId || '').slice(-6).toUpperCase()}</span>
                                    {rfd.ticketId && <span className="fe-rfd-order">• Ticket #{rfd.ticketId}</span>}
                                </span>
                                <span className="fe-rfd-reason" style={{ display: 'block' }}>{rfd.reason}</span>
                                <span className="fe-rfd-meta">
                                    <span>Method: {rfd.paymentMethod || 'COD'}</span>
                                    <span>Requested: {formatDateShort(rfd.createdAt)}</span>
                                    {rfd.transactionReference && <span>Ref: {rfd.transactionReference}</span>}
                                </span>
                            </span>
                            <span className="fe-rfd-right">
                                <span className="fe-rfd-amount">
                                    ₹{rfd.requestedAmount} <small>/ ₹{rfd.originalOrderAmount}</small>
                                </span>
                                <span className={`fe-rfd-pill ${getStatusClass(rfd.status)}`}>
                                    {rfd.status}
                                </span>
                                <span style={{ fontSize: '11.5px', color: '#C2520A', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                    Details <FiChevronRight size={13} />
                                </span>
                            </span>
                        </button>
                    ))}
                </div>
            )}

            {/* New Refund Request Modal */}
            {showNewModal && (
                <div className="fe-sup-modal-backdrop" onClick={() => !submitting && setShowNewModal(false)}>
                    <div
                        className="fe-sup-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Submit refund request"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="fe-sup-modal-head">
                            <h3>Submit Refund Request</h3>
                            <button
                                type="button"
                                className="fe-sup-modal-close"
                                aria-label="Close modal"
                                disabled={submitting}
                                onClick={() => setShowNewModal(false)}
                            >
                                <FiX size={16} />
                            </button>
                        </div>

                        {orders.length === 0 ? (
                            <div className="fe-sup-empty">
                                You have no orders to request a refund for yet.
                            </div>
                        ) : (
                            <form onSubmit={handleSubmitRefund}>
                                <div className="fe-sup-form-group">
                                    <label htmlFor="rfd-order">Select Order *</label>
                                    <select
                                        id="rfd-order"
                                        className="fe-sup-select"
                                        value={selectedOrderId}
                                        onChange={(e) => handleOrderChange(e.target.value)}
                                        required
                                    >
                                        {orders.map(ord => (
                                            <option key={ord._id} value={ord._id}>
                                                Order #{String(ord._id).slice(-6).toUpperCase()} — ₹{ord.totalAmount} ({ord.paymentMethod || 'COD'} • {ord.status})
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="fe-sup-form-group">
                                    <label htmlFor="rfd-amount">Requested Refund Amount (₹) *</label>
                                    <input
                                        id="rfd-amount"
                                        type="number"
                                        min="1"
                                        step="1"
                                        className="fe-sup-input"
                                        value={requestedAmount}
                                        onChange={(e) => setRequestedAmount(e.target.value)}
                                        required
                                    />
                                </div>

                                <div className="fe-sup-form-group">
                                    <label htmlFor="rfd-ticket">Link Support Ticket (optional)</label>
                                    <select
                                        id="rfd-ticket"
                                        className="fe-sup-select"
                                        value={linkedTicketId}
                                        onChange={(e) => setLinkedTicketId(e.target.value)}
                                    >
                                        <option value="">None</option>
                                        {tickets.map(tkt => (
                                            <option key={tkt.ticketId} value={tkt.ticketId}>
                                                #{tkt.ticketId} — {tkt.issueCategory} ({tkt.status})
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="fe-sup-form-group">
                                    <label htmlFor="rfd-ref">Transaction Reference (optional)</label>
                                    <input
                                        id="rfd-ref"
                                        type="text"
                                        className="fe-sup-input"
                                        placeholder="UPI / bank reference if applicable"
                                        value={txnRef}
                                        onChange={(e) => setTxnRef(e.target.value)}
                                    />
                                </div>

                                <div className="fe-sup-form-group">
                                    <label htmlFor="rfd-reason">Refund Reason * ({reason.length}/1000)</label>
                                    <textarea
                                        id="rfd-reason"
                                        rows={3}
                                        maxLength={1000}
                                        className="fe-sup-textarea"
                                        placeholder="Explain why you are requesting this refund (min 10 characters)..."
                                        value={reason}
                                        onChange={(e) => setReason(e.target.value)}
                                        required
                                    />
                                </div>

                                {formError && <div className="fe-sup-error-text">{formError}</div>}

                                <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
                                    <button
                                        type="button"
                                        className="fe-secondary-btn"
                                        style={{ flex: 1 }}
                                        disabled={submitting}
                                        onClick={() => setShowNewModal(false)}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="fe-sup-help-btn"
                                        style={{ flex: 1, height: '40px', opacity: submitting ? 0.7 : 1 }}
                                        disabled={submitting}
                                    >
                                        {submitting ? 'Submitting...' : 'Submit Request'}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}

            {/* Refund Details & History Modal */}
            {activeRefund && (
                <div className="fe-sup-modal-backdrop" onClick={() => setActiveRefund(null)}>
                    <div
                        className="fe-sup-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-label={`Refund ${activeRefund.refundId} details`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="fe-sup-modal-head">
                            <h3>Refund #{activeRefund.refundId}</h3>
                            <button
                                type="button"
                                className="fe-sup-modal-close"
                                aria-label="Close refund details"
                                onClick={() => setActiveRefund(null)}
                            >
                                <FiX size={16} />
                            </button>
                        </div>

                        <div className="fe-sup-detail-row">
                            <span>Status</span>
                            <span className={`fe-rfd-pill ${getStatusClass(activeRefund.status)}`}>
                                {activeRefund.status}
                            </span>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Order ID</span>
                            <strong>#{String(activeRefund.orderId || '').slice(-6).toUpperCase()}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Original Order Amount</span>
                            <strong>₹{activeRefund.originalOrderAmount}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Requested Refund</span>
                            <strong>₹{activeRefund.requestedAmount}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Payment Method</span>
                            <strong>{activeRefund.paymentMethod || 'COD'}</strong>
                        </div>
                        <div className="fe-sup-detail-row">
                            <span>Transaction Reference</span>
                            <strong>{activeRefund.transactionReference || 'Not provided / Pending'}</strong>
                        </div>
                        {activeRefund.ticketId && (
                            <div className="fe-sup-detail-row">
                                <span>Linked Support Ticket</span>
                                <button
                                    type="button"
                                    className="fe-sup-link-btn"
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                    onClick={() => {
                                        setActiveRefund(null);
                                        setView('support-tickets');
                                    }}
                                >
                                    #{activeRefund.ticketId} <FiExternalLink size={12} />
                                </button>
                            </div>
                        )}

                        <div style={{ marginTop: '12px' }}>
                            <div style={{ fontSize: '12px', fontWeight: 700, color: '#444444', marginBottom: '4px' }}>
                                Refund Reason
                            </div>
                            <p style={{ margin: 0, fontSize: '13px', color: '#555555', lineHeight: 1.5 }}>
                                {activeRefund.reason}
                            </p>
                        </div>

                        {activeRefund.adminNote && (
                            <div className="fe-sup-admin-reply">
                                <strong>Admin Note:</strong>
                                <div>{activeRefund.adminNote}</div>
                            </div>
                        )}

                        {Array.isArray(activeRefund.history) && activeRefund.history.length > 0 && (
                            <div style={{ marginTop: '14px' }}>
                                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#222222', marginBottom: '8px' }}>
                                    Refund History
                                </div>
                                <div className="fe-tkt-timeline">
                                    {activeRefund.history.map((step, idx) => (
                                        <div key={idx} className="fe-tkt-tl-item">
                                            <span className="fe-tkt-tl-dot" />
                                            <div className="fe-tkt-tl-event">{step.status}</div>
                                            {step.note && <div className="fe-tkt-tl-note">{step.note}</div>}
                                            <div className="fe-tkt-tl-time">
                                                {formatDateTime(step.timestamp)} {step.actor ? `• ${step.actor}` : ''}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <button
                            type="button"
                            className="fe-sup-contact-btn"
                            style={{ marginTop: '16px', height: '38px' }}
                            onClick={() => setActiveRefund(null)}
                        >
                            Close
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default RefundSupport;
