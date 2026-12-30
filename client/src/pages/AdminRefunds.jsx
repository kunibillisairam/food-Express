import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { useRealtimeUpdates } from '../hooks/useRealtimeUpdates';
import {
    FaMoneyBillWave, FaWallet, FaBan, FaCommentDots, FaPlus,
    FaSearch, FaSync, FaTimes, FaCheckCircle, FaClock, FaShieldAlt,
    FaGift, FaCalendarAlt
} from 'react-icons/fa';
import API_BASE_URL from '../config';
import {
    fetchAdminRefunds,
    fetchAdminRefundSummary,
    fetchAdminCompensations,
    issueAdminWalletRefund,
    sendAdminRefundMessage,
    issueAdminDirectRefund,
    updateAdminRefundStatus,
} from '../services/adminSupportApi';
import './AdminSupportDashboard.css';
import { LoadingOverlay, Spinner } from '../components/LoadingSpinner';

const REFUND_TABS = ['All', 'Requested', 'Under Review', 'Approved', 'Processing', 'Completed', 'Rejected', 'Compensations'];

const toDateInput = (d) => d.toISOString().split('T')[0];

const NO_REFUND_PRESETS = [
    'Order was delivered accurately and within the promised time.',
    'Refund policy window has expired for this order.',
    'No valid evidence provided for missing or damaged items.',
    'Order is still in preparation / out for delivery.',
    'Duplicate refund request already processed.',
];

const STATUS_TRANSITIONS = {
    'Requested': ['Under Review', 'Approved', 'Rejected'],
    'Under Review': ['Approved', 'Rejected'],
    'Approved': ['Processing', 'Rejected', 'Completed'],
    'Processing': ['Completed', 'Rejected'],
    'Rejected': ['Under Review'],
    'Completed': [],
};

const statusPillClass = (status = '') => {
    const key = String(status).toLowerCase().replace(/[^a-z]/g, '');
    if (key === 'requested') return 'asd-pill asd-pill-requested';
    if (key === 'underreview') return 'asd-pill asd-pill-underreview';
    if (key === 'approved') return 'asd-pill asd-pill-approved';
    if (key === 'processing') return 'asd-pill asd-pill-processing';
    if (key === 'completed') return 'asd-pill asd-pill-completed';
    if (key === 'rejected') return 'asd-pill asd-pill-rejected';
    return 'asd-pill asd-pill-closed';
};

const formatDate = (val) => {
    if (!val) return '—';
    return new Date(val).toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
};

const AdminRefunds = () => {
    const [refunds, setRefunds] = useState([]);
    const [summary, setSummary] = useState(null);
    const [compensations, setCompensations] = useState([]);
    const [compSummary, setCompSummary] = useState({ totalAmount: 0, totalCount: 0, uniqueUsers: 0 });
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState('');

    const [activeStatus, setActiveStatus] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [busy, setBusy] = useState(false);

    // Action modals
    const [walletModal, setWalletModal] = useState(null);
    const [walletAmt, setWalletAmt] = useState('');
    const [walletNote, setWalletNote] = useState('');

    const [rejectModal, setRejectModal] = useState(null);
    const [rejectReason, setRejectReason] = useState('');

    const [msgModal, setMsgModal] = useState(null);
    const [msgText, setMsgText] = useState('');

    const [detailModal, setDetailModal] = useState(null);
    const [detailNote, setDetailNote] = useState('');
    const [detailRef, setDetailRef] = useState('');

    // Direct Refund Modal
    const [showDirectModal, setShowDirectModal] = useState(false);
    const [directOrderId, setDirectOrderId] = useState('');
    const [directAmount, setDirectAmount] = useState('');
    const [directMode, setDirectMode] = useState('wallet');
    const [directReason, setDirectReason] = useState('');
    const [directMsg, setDirectMsg] = useState('');

    const loadAll = useCallback(async (overrideFrom = fromDate, overrideTo = toDate) => {
        setLoading(true);
        try {
            const dateParams = {};
            if (overrideFrom) dateParams.from = overrideFrom;
            if (overrideTo) dateParams.to = overrideTo;

            const refundTabParam = activeStatus === 'Compensations' ? 'All' : activeStatus;
            const [list, sum, compData] = await Promise.all([
                fetchAdminRefunds({ status: refundTabParam, search: searchQuery.trim(), ...dateParams }),
                fetchAdminRefundSummary(dateParams),
                fetchAdminCompensations({ search: searchQuery.trim(), ...dateParams }),
            ]);
            setRefunds(list);
            setSummary(sum);
            setCompensations(Array.isArray(compData?.compensations) ? compData.compensations : []);
            setCompSummary(compData?.summary || { totalAmount: 0, totalCount: 0, uniqueUsers: 0 });
            setAuthError('');
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to load refunds.';
            if (err.response?.status === 401 || err.response?.status === 403) {
                setAuthError(msg);
            } else {
                toast.error(msg);
            }
        } finally {
            setLoading(false);
        }
    }, [activeStatus, searchQuery, fromDate, toDate]);

    const applyDatePreset = (days) => {
        if (days === null) {
            setFromDate('');
            setToDate('');
            loadAll('', '');
            return;
        }
        const end = new Date();
        const start = new Date();
        if (days > 0) start.setDate(start.getDate() - (days - 1));
        const f = toDateInput(start);
        const t = toDateInput(end);
        setFromDate(f);
        setToDate(t);
        loadAll(f, t);
    };

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    // Real-time Refund Center updates
    useRealtimeUpdates({
        'refund:requested': () => loadAll(),
        'refund:approved': () => loadAll(),
        'refund:rejected': () => loadAll(),
        'refund:completed': () => loadAll(),
    }, () => loadAll());

    const openDirectRefundModal = async () => {
        setShowDirectModal(true);
        setDirectOrderId('');
        setDirectAmount('');
        setDirectReason('');
        setDirectMsg('');
        setDirectMode('wallet');
        try {
            const res = await axios.get(`${API_BASE_URL}/api/orders`);
            setOrders(Array.isArray(res.data) ? res.data.slice(0, 60) : []);
        } catch {
            toast.error('Could not load recent orders list.');
        }
    };

    const handleSelectDirectOrder = (orderId) => {
        setDirectOrderId(orderId);
        const found = orders.find((o) => String(o._id) === String(orderId));
        if (found) setDirectAmount(String(found.totalAmount || ''));
    };

    const submitDirectRefund = async (e) => {
        e.preventDefault();
        if (!directOrderId) return toast.error('Please select an order.');
        if (!directAmount || Number(directAmount) <= 0) return toast.error('Enter a valid refund amount.');
        if (directReason.trim().length < 10) return toast.error('Reason must be at least 10 characters.');

        setBusy(true);
        try {
            const res = await issueAdminDirectRefund({
                orderId: directOrderId,
                amount: Number(directAmount),
                mode: directMode,
                reason: directReason.trim(),
                message: directMsg.trim(),
            });
            toast.success(res.message || 'Direct refund processed!');
            setShowDirectModal(false);
            loadAll();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Direct refund failed.');
        } finally {
            setBusy(false);
        }
    };

    const submitWalletRefund = async (e) => {
        e.preventDefault();
        if (!walletModal) return;
        setBusy(true);
        try {
            const res = await issueAdminWalletRefund(walletModal.refundId, {
                amount: Number(walletAmt),
                note: walletNote.trim(),
            });
            toast.success(res.message || 'Refunded to FoodExpress Wallet!');
            setWalletModal(null);
            loadAll();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Wallet refund failed.');
        } finally {
            setBusy(false);
        }
    };

    const submitRejectRefund = async (e) => {
        e.preventDefault();
        if (!rejectModal) return;
        if (rejectReason.trim().length < 5) {
            return toast.error('Please enter a No Refund reason (at least 5 characters).');
        }
        setBusy(true);
        try {
            const res = await updateAdminRefundStatus(rejectModal.refundId, {
                status: 'Rejected',
                rejectionReason: rejectReason.trim(),
                note: rejectReason.trim(),
            });
            toast.success(res.message || 'Marked as No Refund / Rejected.');
            setRejectModal(null);
            loadAll();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not reject refund.');
        } finally {
            setBusy(false);
        }
    };

    const submitRefundMessage = async (e) => {
        e.preventDefault();
        if (!msgModal) return;
        if (msgText.trim().length < 3) return toast.error('Type a message first.');
        setBusy(true);
        try {
            const res = await sendAdminRefundMessage(msgModal.refundId, msgText.trim());
            toast.success(res.message || 'Message sent to customer.');
            setMsgModal(null);
            loadAll();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to send message.');
        } finally {
            setBusy(false);
        }
    };

    const handleWorkflowTransition = async (nextStatus) => {
        if (!detailModal) return;
        setBusy(true);
        try {
            const res = await updateAdminRefundStatus(detailModal.refundId, {
                status: nextStatus,
                note: detailNote.trim(),
                transactionReference: detailRef.trim(),
            });
            toast.success(res.message || `Updated to ${nextStatus}`);
            setDetailModal(res.refund);
            setDetailNote('');
            loadAll();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Update failed.');
        } finally {
            setBusy(false);
        }
    };

    if (authError) {
        return (
            <div className="asd-container">
                <div className="asd-error-box">
                    <h3 style={{ margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <FaShieldAlt /> Restricted Access
                    </h3>
                    <p style={{ margin: 0 }}>{authError}</p>
                </div>
            </div>
        );
    }

    const s = summary || {
        totalRefunds: 0, pendingCount: 0, completedCount: 0, rejectedCount: 0,
        totalRefundedAmount: 0, pendingAmount: 0,
    };

    return (
        <div className="asd-container">
            <div className="asd-header">
                <div>
                    <h1 className="asd-title">
                        <FaMoneyBillWave style={{ color: '#F47721' }} /> Refund Management Center
                    </h1>
                    <p className="asd-subtitle">
                        Issue instant FoodExpress Wallet refunds, send No Refund messages, or manage manual payouts until a payment gateway is connected.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="asd-btn asd-btn-primary" onClick={openDirectRefundModal}>
                        <FaPlus /> Issue Direct Refund
                    </button>
                    <button className="asd-refresh-btn" onClick={loadAll} disabled={loading}>
                        <FaSync className={loading ? 'fa-spin' : ''} /> Refresh
                    </button>
                </div>
            </div>

            {/* 5 Live Refund & Compensation KPI Cards */}
            <div className="asd-kpi-grid" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Total Requests</span>
                        <span className="asd-kpi-icon"><FaMoneyBillWave /></span>
                    </div>
                    <div className="asd-kpi-value">{s.totalRefunds}</div>
                    <div className="asd-kpi-meta">{fromDate || toDate ? 'Filtered date range' : 'All MongoDB records'}</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Pending Action</span>
                        <span className="asd-kpi-icon"><FaClock /></span>
                    </div>
                    <div className="asd-kpi-value">{s.pendingCount}</div>
                    <div className="asd-kpi-meta">₹{s.pendingAmount} awaiting decision</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Total Refunded</span>
                        <span className="asd-kpi-icon green"><FaCheckCircle /></span>
                    </div>
                    <div className="asd-kpi-value">₹{s.totalRefundedAmount}</div>
                    <div className="asd-kpi-meta">{s.completedCount} completed refunds</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Compensation Given</span>
                        <span className="asd-kpi-icon"><FaGift /></span>
                    </div>
                    <div className="asd-kpi-value">₹{compSummary.totalAmount}</div>
                    <div className="asd-kpi-meta">{compSummary.totalCount} credits · {compSummary.uniqueUsers} users</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">No Refund / Rejected</span>
                        <span className="asd-kpi-icon red"><FaBan /></span>
                    </div>
                    <div className="asd-kpi-value">{s.rejectedCount}</div>
                    <div className="asd-kpi-meta">Closed without refund</div>
                </div>
            </div>

            {/* Custom Date Filter Bar */}
            <div className="asd-panel" style={{ marginBottom: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#222' }}>
                    <FaCalendarAlt style={{ color: '#F47721' }} /> Custom Date:
                </span>
                <input
                    type="date"
                    className="asd-input"
                    style={{ width: 'auto', minWidth: 140 }}
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                />
                <span style={{ fontSize: 12, color: '#777' }}>to</span>
                <input
                    type="date"
                    className="asd-input"
                    style={{ width: 'auto', minWidth: 140 }}
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                />
                <button className="asd-btn asd-btn-primary asd-btn-sm" onClick={() => loadAll()} disabled={loading}>
                    {loading ? <Spinner size="sm" light /> : null} {loading ? 'Loading...' : 'Apply Date'}
                </button>
                <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => applyDatePreset(1)}>Today</button>
                <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => applyDatePreset(7)}>7 Days</button>
                <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => applyDatePreset(30)}>30 Days</button>
                {(fromDate || toDate) && (
                    <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => applyDatePreset(null)}>All Time</button>
                )}
            </div>

            {/* Status Tabs */}
            <div className="asd-tabs">
                {REFUND_TABS.map((tab) => (
                    <button
                        key={tab}
                        className={`asd-tab ${activeStatus === tab ? 'active' : ''}`}
                        onClick={() => setActiveStatus(tab)}
                    >
                        {tab === 'Compensations' ? (
                            <>
                                <FaGift /> Compensations <span className="asd-badge-count">{compSummary.totalCount}</span>
                            </>
                        ) : tab}
                    </button>
                ))}
            </div>

            {/* Search */}
            <div className="asd-filter-bar">
                <div className="asd-search-wrap">
                    <FaSearch className="asd-search-icon" />
                    <input
                        className="asd-input"
                        placeholder="Search by Refund ID, Order ID, Ticket ID, or customer..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && loadAll()}
                    />
                </div>
                <button className="asd-btn asd-btn-primary" onClick={loadAll}>Search</button>
            </div>

            {/* Refunds OR Compensations Table */}
            <LoadingOverlay active={loading} label="Loading refund records...">
            {activeStatus === 'Compensations' ? (
                <div className="asd-table-wrap">
                    {compensations.length === 0 ? (
                        <div className="asd-empty">No wallet compensations given in the selected date range.</div>
                    ) : (
                        <table className="asd-table">
                            <thead>
                                <tr>
                                    <th>Reference</th>
                                    <th>Customer</th>
                                    <th>Ticket / Order</th>
                                    <th>Amount</th>
                                    <th>Reason</th>
                                    <th>Date &amp; Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                {compensations.map((c) => (
                                    <tr key={c.id}>
                                        <td><strong>{c.refId}</strong></td>
                                        <td>
                                            <strong>{c.userName}</strong>
                                            {c.userEmail && <div style={{ fontSize: 11, color: '#888' }}>{c.userEmail}</div>}
                                        </td>
                                        <td>
                                            {c.ticketId || '—'}
                                            {c.orderId && <div style={{ fontSize: 11, color: '#888' }}>{c.orderId}</div>}
                                        </td>
                                        <td><strong style={{ color: '#299B55' }}>+₹{c.amount}</strong></td>
                                        <td style={{ maxWidth: 260, fontSize: 12, color: '#555' }}>{c.reason}</td>
                                        <td style={{ fontSize: 11.5, color: '#666' }}>{formatDate(c.date)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            ) : (
                <div className="asd-table-wrap">
                    {refunds.length === 0 ? (
                        <div className="asd-empty">No refund requests match this filter.</div>
                    ) : (
                        <table className="asd-table">
                            <thead>
                                <tr>
                                    <th>Refund ID</th>
                                    <th>Customer</th>
                                    <th>Order</th>
                                    <th>Amount</th>
                                    <th>Status</th>
                                    <th>Reason</th>
                                    <th>Admin Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {refunds.map((r) => {
                                    const canAct = r.status !== 'Completed' && r.status !== 'Rejected';
                                    return (
                                        <tr key={r.refundId}>
                                            <td>
                                                <strong>{r.refundId}</strong>
                                                {r.ticketId && <div style={{ fontSize: 11, color: '#888' }}>{r.ticketId}</div>}
                                            </td>
                                            <td>{r.userName}</td>
                                            <td>#{String(r.orderId || '').slice(-6).toUpperCase()}</td>
                                            <td>
                                                <strong>₹{r.requestedAmount}</strong>
                                                <div style={{ fontSize: 11, color: '#777' }}>of ₹{r.originalOrderAmount}</div>
                                            </td>
                                            <td><span className={statusPillClass(r.status)}>{r.status}</span></td>
                                            <td style={{ maxWidth: 200, fontSize: 12, color: '#555' }}>
                                                {r.reason?.slice(0, 70)}{r.reason?.length > 70 ? '…' : ''}
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                    {canAct && (
                                                        <>
                                                            <button
                                                                className="asd-btn asd-btn-success asd-btn-sm"
                                                                onClick={() => {
                                                                    setWalletModal(r);
                                                                    setWalletAmt(String(r.requestedAmount));
                                                                    setWalletNote('');
                                                                }}
                                                            >
                                                                <FaWallet /> Refund
                                                            </button>
                                                            <button
                                                                className="asd-btn asd-btn-danger asd-btn-sm"
                                                                onClick={() => {
                                                                    setRejectModal(r);
                                                                    setRejectReason('');
                                                                }}
                                                            >
                                                                <FaBan /> No Refund
                                                            </button>
                                                        </>
                                                    )}
                                                    <button
                                                        className="asd-btn asd-btn-outline asd-btn-sm"
                                                        onClick={() => {
                                                            setMsgModal(r);
                                                            setMsgText('');
                                                        }}
                                                    >
                                                        <FaCommentDots /> Msg
                                                    </button>
                                                    <button
                                                        className="asd-btn asd-btn-outline asd-btn-sm"
                                                        onClick={() => {
                                                            setDetailModal(r);
                                                            setDetailNote('');
                                                            setDetailRef(r.transactionReference || '');
                                                        }}
                                                    >
                                                        Details
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            )}
            </LoadingOverlay>

            {/* Instant Wallet Refund Modal */}
            {walletModal && (
                <div className="asd-modal-overlay" onClick={() => setWalletModal(null)}>
                    <div className="asd-modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
                        <div className="asd-modal-header">
                            <strong><FaWallet style={{ color: '#299B55' }} /> Refund to Customer Wallet</strong>
                            <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => setWalletModal(null)}><FaTimes /></button>
                        </div>
                        <form className="asd-modal-body" onSubmit={submitWalletRefund}>
                            <div className="asd-info-box">
                                <div className="asd-info-row"><span>Refund ID</span><strong>{walletModal.refundId}</strong></div>
                                <div className="asd-info-row"><span>Customer</span><strong>{walletModal.userName}</strong></div>
                                <div className="asd-info-row"><span>Order Total</span><strong>₹{walletModal.originalOrderAmount}</strong></div>
                            </div>
                            <label style={{ fontSize: 12.5, fontWeight: 600 }}>
                                Amount to Credit (₹)
                                <input
                                    className="asd-input"
                                    style={{ marginTop: 4 }}
                                    type="number"
                                    step="0.01"
                                    min="1"
                                    max={walletModal.originalOrderAmount}
                                    value={walletAmt}
                                    onChange={(e) => setWalletAmt(e.target.value)}
                                    required
                                />
                            </label>
                            <label style={{ fontSize: 12.5, fontWeight: 600 }}>
                                Message to Customer (Optional)
                                <textarea
                                    className="asd-textarea"
                                    style={{ marginTop: 4 }}
                                    rows={2}
                                    placeholder="e.g. Sorry for the inconvenience! Refund credited to your FoodExpress Wallet."
                                    value={walletNote}
                                    onChange={(e) => setWalletNote(e.target.value)}
                                />
                            </label>
                            <button className="asd-btn asd-btn-success" type="submit" disabled={busy}>
                                <FaWallet /> {busy ? 'Processing...' : `Confirm ₹${walletAmt || 0} Wallet Refund`}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* No Refund / Reject Modal */}
            {rejectModal && (
                <div className="asd-modal-overlay" onClick={() => setRejectModal(null)}>
                    <div className="asd-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
                        <div className="asd-modal-header">
                            <strong><FaBan style={{ color: '#D94B4B' }} /> Send "No Refund" / Reject ({rejectModal.refundId})</strong>
                            <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => setRejectModal(null)}><FaTimes /></button>
                        </div>
                        <form className="asd-modal-body" onSubmit={submitRejectRefund}>
                            <div style={{ fontSize: 12, color: '#666' }}>Quick preset reasons (click to fill):</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                {NO_REFUND_PRESETS.map((preset) => (
                                    <button
                                        key={preset}
                                        type="button"
                                        className="asd-btn asd-btn-outline asd-btn-sm"
                                        style={{ fontWeight: 500, fontSize: 11.5 }}
                                        onClick={() => setRejectReason(preset)}
                                    >
                                        {preset}
                                    </button>
                                ))}
                            </div>
                            <textarea
                                className="asd-textarea"
                                rows={3}
                                placeholder="Enter clear No Refund message for the customer (min 5 characters)..."
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                required
                            />
                            <button className="asd-btn asd-btn-danger" type="submit" disabled={busy}>
                                <FaBan /> {busy ? 'Sending...' : 'Reject & Notify Customer'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Message Customer Modal */}
            {msgModal && (
                <div className="asd-modal-overlay" onClick={() => setMsgModal(null)}>
                    <div className="asd-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
                        <div className="asd-modal-header">
                            <strong><FaCommentDots style={{ color: '#F47721' }} /> Message Customer ({msgModal.refundId})</strong>
                            <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => setMsgModal(null)}><FaTimes /></button>
                        </div>
                        <form className="asd-modal-body" onSubmit={submitRefundMessage}>
                            <div style={{ fontSize: 12.5, color: '#555' }}>
                                Customer: <strong>{msgModal.userName}</strong> • Current status: <strong>{msgModal.status}</strong>
                            </div>
                            <textarea
                                className="asd-textarea"
                                rows={3}
                                placeholder="Send a refund update or request extra info from the customer..."
                                value={msgText}
                                onChange={(e) => setMsgText(e.target.value)}
                                required
                            />
                            <button className="asd-btn asd-btn-primary" type="submit" disabled={busy}>
                                {busy ? 'Sending...' : 'Send Message & Notify'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Full Refund Detail & History Modal */}
            {detailModal && (
                <div className="asd-modal-overlay" onClick={() => setDetailModal(null)}>
                    <div className="asd-modal" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
                        <div className="asd-modal-header">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <strong>{detailModal.refundId}</strong>
                                <span className={statusPillClass(detailModal.status)}>{detailModal.status}</span>
                            </div>
                            <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => setDetailModal(null)}><FaTimes /></button>
                        </div>
                        <div className="asd-modal-body">
                            <div className="asd-info-box">
                                <div className="asd-info-row"><span>Customer</span><strong>{detailModal.userName}</strong></div>
                                <div className="asd-info-row"><span>Order ID</span><strong>#{String(detailModal.orderId || '').slice(-6).toUpperCase()}</strong></div>
                                <div className="asd-info-row"><span>Amount</span><strong>₹{detailModal.requestedAmount} / ₹{detailModal.originalOrderAmount}</strong></div>
                                <div className="asd-info-row"><span>Payment Method</span><span>{detailModal.paymentMethod}</span></div>
                                <div className="asd-info-row"><span>Transaction Ref</span><span>{detailModal.transactionReference || '—'}</span></div>
                                <p style={{ margin: '8px 0 0', fontSize: 12.5 }}><strong>Reason:</strong> {detailModal.reason}</p>
                            </div>

                            {(STATUS_TRANSITIONS[detailModal.status] || []).filter((s) => s !== 'Rejected').length > 0 && (
                                <div className="asd-info-box">
                                    <h4>Update Refund Workflow</h4>
                                    <input
                                        className="asd-input"
                                        style={{ marginBottom: 8 }}
                                        placeholder="Optional external transaction ref..."
                                        value={detailRef}
                                        onChange={(e) => setDetailRef(e.target.value)}
                                    />
                                    <input
                                        className="asd-input"
                                        style={{ marginBottom: 8 }}
                                        placeholder="Optional admin note..."
                                        value={detailNote}
                                        onChange={(e) => setDetailNote(e.target.value)}
                                    />
                                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                        {STATUS_TRANSITIONS[detailModal.status].filter((s) => s !== 'Rejected').map((st) => (
                                            <button
                                                key={st}
                                                className={`asd-btn asd-btn-sm ${st === 'Completed' || st === 'Approved' ? 'asd-btn-success' : 'asd-btn-primary'}`}
                                                disabled={busy}
                                                onClick={() => handleWorkflowTransition(st)}
                                            >
                                                Mark {st}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="asd-info-box">
                                <h4>Refund History</h4>
                                {(detailModal.history || []).length === 0 ? (
                                    <div style={{ fontSize: 12, color: '#777' }}>No history recorded yet.</div>
                                ) : (
                                    detailModal.history.slice().reverse().map((h, i) => (
                                        <div key={i} className="asd-info-row" style={{ borderBottom: '1px solid #EFE8DF', padding: '5px 0' }}>
                                            <span><strong>{h.status}</strong> — {h.note}</span>
                                            <span style={{ color: '#888', fontSize: 11, whiteSpace: 'nowrap' }}>{formatDate(h.timestamp)}</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Issue Direct Refund Modal */}
            {showDirectModal && (
                <div className="asd-modal-overlay" onClick={() => setShowDirectModal(false)}>
                    <div className="asd-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
                        <div className="asd-modal-header">
                            <strong><FaPlus style={{ color: '#F47721' }} /> Issue Direct Refund</strong>
                            <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => setShowDirectModal(false)}><FaTimes /></button>
                        </div>
                        <form className="asd-modal-body" onSubmit={submitDirectRefund}>
                            <label style={{ fontSize: 12.5, fontWeight: 600 }}>
                                Select Customer Order
                                <select
                                    className="asd-select"
                                    style={{ marginTop: 4 }}
                                    value={directOrderId}
                                    onChange={(e) => handleSelectDirectOrder(e.target.value)}
                                    required
                                >
                                    <option value="">Choose an order...</option>
                                    {orders.map((o) => (
                                        <option key={o._id} value={o._id}>
                                            #{String(o._id).slice(-6).toUpperCase()} — {o.userName} (₹{o.totalAmount} · {o.status})
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <div className="asd-detail-grid">
                                <label style={{ fontSize: 12.5, fontWeight: 600 }}>
                                    Refund Amount (₹)
                                    <input
                                        className="asd-input"
                                        style={{ marginTop: 4 }}
                                        type="number"
                                        step="0.01"
                                        min="1"
                                        value={directAmount}
                                        onChange={(e) => setDirectAmount(e.target.value)}
                                        required
                                    />
                                </label>
                                <label style={{ fontSize: 12.5, fontWeight: 600 }}>
                                    Method
                                    <select
                                        className="asd-select"
                                        style={{ marginTop: 4 }}
                                        value={directMode}
                                        onChange={(e) => setDirectMode(e.target.value)}
                                    >
                                        <option value="wallet">Instant FoodExpress Wallet Credit</option>
                                        <option value="manual">Approve Manual External Refund</option>
                                    </select>
                                </label>
                            </div>
                            <label style={{ fontSize: 12.5, fontWeight: 600 }}>
                                Reason (min 10 characters)
                                <input
                                    className="asd-input"
                                    style={{ marginTop: 4 }}
                                    placeholder="e.g. Missing item confirmed by restaurant kitchen"
                                    value={directReason}
                                    onChange={(e) => setDirectReason(e.target.value)}
                                    required
                                />
                            </label>
                            <label style={{ fontSize: 12.5, fontWeight: 600 }}>
                                Message to Customer (Optional)
                                <textarea
                                    className="asd-textarea"
                                    style={{ marginTop: 4 }}
                                    rows={2}
                                    placeholder="Custom message shown to customer in Refund History & notification..."
                                    value={directMsg}
                                    onChange={(e) => setDirectMsg(e.target.value)}
                                />
                            </label>
                            <button className="asd-btn asd-btn-success" type="submit" disabled={busy}>
                                <FaWallet /> {busy ? 'Processing...' : directMode === 'wallet' ? 'Credit Wallet & Complete Refund' : 'Approve Manual Refund'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminRefunds;
