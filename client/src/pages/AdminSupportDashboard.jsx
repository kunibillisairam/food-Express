import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { useRealtimeUpdates } from '../hooks/useRealtimeUpdates';
import {
    FaHeadset, FaSync, FaTicketAlt, FaFolderOpen, FaSpinner,
    FaCheckCircle, FaMoneyBillWave, FaClock, FaSearch, FaTimes,
    FaPaperPlane, FaLock, FaHistory, FaChartBar, FaUserTie, FaShieldAlt,
    FaStar, FaThumbsUp, FaThumbsDown, FaComments, FaWallet, FaGift
} from 'react-icons/fa';
import {
    ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid,
    Tooltip, PieChart, Pie, Cell, AreaChart, Area, Legend
} from 'recharts';
import {
    fetchAdminSupportOverview,
    fetchAdminTickets,
    fetchAdminTicketDetail,
    assignAdminTicket,
    updateAdminTicketStatus,
    replyAdminTicket,
    addAdminInternalNote,
    fetchAdminRefunds,
    updateAdminRefundStatus,
    fetchAdminFeedbackAnalytics,
    fetchAdminSupportChats,
    replyAdminSupportChat,
    endAdminSupportChat,
    executeTicketWalletAction,
} from '../services/adminSupportApi';
import './AdminSupportDashboard.css';
import { LoadingOverlay, LoadingBlock } from '../components/LoadingSpinner';

const ISSUE_CATEGORIES = [
    'All',
    'Missing Item',
    'Wrong Item Delivered',
    'Food Quality Issue',
    'Damaged Packaging',
    'Late Delivery',
    'Order Not Delivered',
    'Payment Deducted but Order Not Confirmed',
    'Other Issues',
];

const TICKET_STATUSES = ['All', 'Open', 'In Progress', 'Waiting for Customer', 'Resolved', 'Closed'];
const REFUND_STATUSES = ['All', 'Requested', 'Under Review', 'Approved', 'Rejected', 'Processing', 'Completed'];

const STATUS_TRANSITIONS = {
    'Requested': ['Under Review', 'Approved', 'Rejected'],
    'Under Review': ['Approved', 'Rejected'],
    'Approved': ['Processing', 'Rejected', 'Completed'],
    'Processing': ['Completed', 'Rejected'],
    'Rejected': ['Under Review'],
    'Completed': [],
};

const PIE_COLORS = ['#F47721', '#2B6CB0', '#B7791F', '#299B55', '#777777'];

const statusPillClass = (status = '') => {
    const key = String(status).toLowerCase().replace(/[^a-z]/g, '');
    if (key === 'open') return 'asd-pill asd-pill-open';
    if (key === 'inprogress') return 'asd-pill asd-pill-inprogress';
    if (key === 'waitingforcustomer') return 'asd-pill asd-pill-waiting';
    if (key === 'resolved') return 'asd-pill asd-pill-resolved';
    if (key === 'closed') return 'asd-pill asd-pill-closed';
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
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const formatResolutionTime = (hrs) => {
    if (hrs === null || hrs === undefined) return 'N/A';
    if (hrs < 1) return `${Math.max(1, Math.round(hrs * 60))}m`;
    if (hrs < 24) return `${hrs}h`;
    return `${(hrs / 24).toFixed(1)}d`;
};

const QUICK_REPLY_PRESETS = [
    'We are checking this with the restaurant and will update you shortly.',
    'We have refunded the amount to your FoodExpress Wallet.',
    'Could you please share a clear photo of the item or packaging?',
    'Thank you for your patience. Your issue has now been resolved.',
];

const AdminSupportDashboard = ({ onOpenRefunds }) => {
    const [activeSubTab, setActiveSubTab] = useState('overview');
    const [volumeMode, setVolumeMode] = useState('daily');
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState('');

    // Data
    const [overview, setOverview] = useState(null);
    const [tickets, setTickets] = useState([]);
    const [refunds, setRefunds] = useState([]);
    const [chats, setChats] = useState([]);
    const [activeChat, setActiveChat] = useState(null);
    const [chatReplyText, setChatReplyText] = useState('');
    const [feedbackAnalytics, setFeedbackAnalytics] = useState(null);

    // Ticket filters
    const [ticketSearch, setTicketSearch] = useState('');
    const [ticketCategory, setTicketCategory] = useState('All');
    const [ticketStatus, setTicketStatus] = useState('All');

    // Refund filters
    const [refundSearch, setRefundSearch] = useState('');
    const [refundStatus, setRefundStatus] = useState('All');

    // Selected ticket modal
    const [selectedTicketDetail, setSelectedTicketDetail] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [replyText, setReplyText] = useState('');
    const [markWaiting, setMarkWaiting] = useState(false);
    const [internalNoteText, setInternalNoteText] = useState('');
    const [statusNote, setStatusNote] = useState('');
    const [walletActionType, setWalletActionType] = useState('refund'); // 'refund' | 'compensation'
    const [walletActionAmount, setWalletActionAmount] = useState('');
    const [walletActionReason, setWalletActionReason] = useState('');
    const [walletCancelOrder, setWalletCancelOrder] = useState(false);
    const [actionBusy, setActionBusy] = useState(false);
    const [lightboxImg, setLightboxImg] = useState('');

    // Selected refund modal
    const [selectedRefund, setSelectedRefund] = useState(null);
    const [refundActionNote, setRefundActionNote] = useState('');
    const [refundRejectReason, setRefundRejectReason] = useState('');
    const [refundTxnRef, setRefundTxnRef] = useState('');

    const loadOverview = useCallback(async () => {
        try {
            const data = await fetchAdminSupportOverview();
            setOverview(data);
            setAuthError('');
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to load support analytics.';
            if (err.response?.status === 401 || err.response?.status === 403) {
                setAuthError(msg);
            } else {
                toast.error(msg);
            }
        }
    }, []);

    const loadTickets = useCallback(async () => {
        try {
            const list = await fetchAdminTickets({
                search: ticketSearch.trim(),
                category: ticketCategory,
                status: ticketStatus,
            });
            setTickets(list);
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to load tickets.';
            if (err.response?.status === 401 || err.response?.status === 403) {
                setAuthError(msg);
            } else {
                toast.error(msg);
            }
        }
    }, [ticketSearch, ticketCategory, ticketStatus]);

    const loadRefunds = useCallback(async () => {
        try {
            const list = await fetchAdminRefunds({
                search: refundSearch.trim(),
                status: refundStatus,
            });
            setRefunds(list);
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to load refund requests.';
            if (err.response?.status === 401 || err.response?.status === 403) {
                setAuthError(msg);
            } else {
                toast.error(msg);
            }
        }
    }, [refundSearch, refundStatus]);

    const loadFeedbackAnalytics = useCallback(async () => {
        try {
            const data = await fetchAdminFeedbackAnalytics();
            setFeedbackAnalytics(data);
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to load feedback analytics.';
            if (err.response?.status === 401 || err.response?.status === 403) {
                setAuthError(msg);
            } else {
                toast.error(msg);
            }
        }
    }, []);

    const loadChats = useCallback(async () => {
        try {
            const list = await fetchAdminSupportChats();
            setChats(list);
            setActiveChat((prev) => prev ? (list.find((c) => c.conversationId === prev.conversationId) || prev) : null);
        } catch (err) {
            if (err.response?.status === 401 || err.response?.status === 403) {
                setAuthError(err.response?.data?.message || 'Access denied.');
            } else {
                toast.error(err.response?.data?.message || 'Failed to load live chats.');
            }
        }
    }, []);

    const refreshAll = useCallback(async () => {
        setLoading(true);
        await Promise.all([loadOverview(), loadTickets(), loadRefunds(), loadFeedbackAnalytics(), loadChats()]);
        setLoading(false);
    }, [loadOverview, loadTickets, loadRefunds, loadFeedbackAnalytics, loadChats]);

    useEffect(() => {
        refreshAll();
    }, [refreshAll]);

    // Real-time Support Hub updates (new tickets, customer replies, reopened, refunds)
    useRealtimeUpdates({
        'ticket:new': () => { loadTickets(); loadOverview(); },
        'ticket:updated': () => { loadTickets(); loadOverview(); },
        'ticket:message': (data) => {
            loadTickets();
            loadOverview();
            if (data?.ticket?.ticketId) {
                setSelectedTicketDetail((prev) => prev?.ticket?.ticketId === data.ticket.ticketId ? { ...prev, ticket: data.ticket } : prev);
            }
        },
        'ticket:reopened': () => { loadTickets(); loadOverview(); },
        'refund:requested': () => { loadRefunds(); loadOverview(); },
        'refund:completed': () => { loadRefunds(); loadOverview(); },
    }, () => refreshAll());

    const openTicketModal = async (ticketId) => {
        setDetailLoading(true);
        setSelectedTicketDetail({ ticket: { ticketId }, loading: true });
        try {
            const data = await fetchAdminTicketDetail(ticketId);
            setSelectedTicketDetail(data);
            setReplyText('');
            setInternalNoteText('');
            setStatusNote('');
            setMarkWaiting(false);
            setWalletActionType('refund');
            const maxRef = data?.refundPolicy?.maxRefundable;
            const defaultAmt = maxRef !== undefined && maxRef !== null
                ? (maxRef > 0 ? String(maxRef) : '')
                : (data?.order?.totalAmount ? String(data.order.totalAmount) : '');
            setWalletActionAmount(defaultAmt);
            setWalletActionReason(
                data?.ticket?.issueCategory
                    ? (data?.refundPolicy?.isSplitCodWallet && !data?.refundPolicy?.isDelivered
                        ? `Wallet portion refund for undelivered COD order (${data.ticket.ticketId})`
                        : `Approved refund for ${data.ticket.issueCategory} (${data.ticket.ticketId})`)
                    : ''
            );
            setWalletCancelOrder(
                Boolean(data?.order && ['Pending', 'Preparing'].includes(data.order.status))
            );
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not load ticket details.');
            setSelectedTicketDetail(null);
        } finally {
            setDetailLoading(false);
        }
    };

    const handleAssignAgent = async (ticketId, agentId) => {
        setActionBusy(true);
        try {
            const res = await assignAdminTicket(ticketId, agentId);
            toast.success(res.message || 'Assignment updated.');
            setSelectedTicketDetail((prev) => prev ? { ...prev, ticket: res.ticket } : prev);
            loadTickets();
            loadOverview();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to assign ticket.');
        } finally {
            setActionBusy(false);
        }
    };

    const handleTicketStatusChange = async (ticketId, nextStatus) => {
        setActionBusy(true);
        try {
            const res = await updateAdminTicketStatus(ticketId, nextStatus, statusNote.trim());
            toast.success(res.message || 'Status updated.');
            setStatusNote('');
            setSelectedTicketDetail((prev) => prev ? { ...prev, ticket: res.ticket } : prev);
            loadTickets();
            loadOverview();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Status update failed.');
        } finally {
            setActionBusy(false);
        }
    };

    const handleWalletActionSubmit = async (e) => {
        e.preventDefault();
        if (!selectedTicketDetail?.ticket?.ticketId) return;
        const amt = Number(walletActionAmount);
        if (!Number.isFinite(amt) || amt <= 0) {
            return toast.error('Enter a valid amount greater than ₹0.');
        }
        if (walletActionReason.trim().length < 3) {
            return toast.error('Please enter a brief reason (shown in email & wallet history).');
        }
        setActionBusy(true);
        try {
            const res = await executeTicketWalletAction(selectedTicketDetail.ticket.ticketId, {
                actionType: walletActionType,
                amount: amt,
                reason: walletActionReason.trim(),
                cancelOrder: walletActionType === 'refund' ? walletCancelOrder : false,
            });
            toast.success(res.message || 'Credited to customer wallet!');
            setSelectedTicketDetail((prev) => prev ? {
                ...prev,
                ticket: res.ticket || prev.ticket,
                customer: res.customer ? { ...prev.customer, ...res.customer } : prev.customer,
                order: res.order || prev.order,
                refundPolicy: res.refundPolicy || prev.refundPolicy,
            } : prev);
            setWalletActionAmount(walletActionType === 'compensation' ? '' : walletActionAmount);
            setWalletActionReason('');
            loadTickets();
            loadRefunds();
            loadOverview();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to process wallet credit.');
        } finally {
            setActionBusy(false);
        }
    };

    const handleSendReply = async (e) => {
        e.preventDefault();
        if (!replyText.trim()) return toast.error('Enter a response message first.');
        setActionBusy(true);
        try {
            const tid = selectedTicketDetail.ticket.ticketId;
            const res = await replyAdminTicket(tid, replyText.trim(), markWaiting);
            toast.success(res.message || 'Reply sent.');
            setReplyText('');
            setSelectedTicketDetail((prev) => prev ? { ...prev, ticket: res.ticket } : prev);
            loadTickets();
            loadOverview();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to send reply.');
        } finally {
            setActionBusy(false);
        }
    };

    const handleAddInternalNote = async (e) => {
        e.preventDefault();
        if (!internalNoteText.trim()) return toast.error('Enter an internal note first.');
        setActionBusy(true);
        try {
            const tid = selectedTicketDetail.ticket.ticketId;
            const res = await addAdminInternalNote(tid, internalNoteText.trim());
            toast.success(res.message || 'Internal note saved.');
            setInternalNoteText('');
            setSelectedTicketDetail((prev) => prev ? { ...prev, ticket: res.ticket } : prev);
            loadOverview();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to save internal note.');
        } finally {
            setActionBusy(false);
        }
    };

    const handleSendChatReply = async (e) => {
        e.preventDefault();
        if (!activeChat || !chatReplyText.trim()) return;
        setActionBusy(true);
        try {
            const res = await replyAdminSupportChat(activeChat.conversationId, chatReplyText.trim());
            toast.success(res.message || 'Chat reply sent.');
            setChatReplyText('');
            setActiveChat(res.conversation);
            loadChats();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not send chat reply.');
        } finally {
            setActionBusy(false);
        }
    };

    const handleEndChat = async (conversationId) => {
        setActionBusy(true);
        try {
            const res = await endAdminSupportChat(conversationId);
            toast.success(res.message || 'Conversation ended.');
            setActiveChat(res.conversation);
            loadChats();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to end chat.');
        } finally {
            setActionBusy(false);
        }
    };

    const handleQuickTicketStatus = async (ticketId, nextStatus) => {
        setActionBusy(true);
        try {
            const res = await updateAdminTicketStatus(ticketId, nextStatus, `Quick status update to ${nextStatus}`);
            toast.success(res.message || `Ticket marked ${nextStatus}`);
            loadTickets();
            loadOverview();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Status update failed.');
        } finally {
            setActionBusy(false);
        }
    };

    const openRefundModal = (refund) => {
        setSelectedRefund(refund);
        setRefundActionNote(refund.adminNote || '');
        setRefundRejectReason(refund.rejectionReason || '');
        setRefundTxnRef(refund.transactionReference || '');
    };

    const handleRefundTransition = async (nextStatus) => {
        if (!selectedRefund) return;
        if (nextStatus === 'Rejected' && refundRejectReason.trim().length < 5) {
            return toast.error('Please enter a rejection reason (at least 5 characters).');
        }
        setActionBusy(true);
        try {
            const res = await updateAdminRefundStatus(selectedRefund.refundId, {
                status: nextStatus,
                note: refundActionNote.trim(),
                rejectionReason: refundRejectReason.trim(),
                transactionReference: refundTxnRef.trim(),
            });
            toast.success(res.message || `Refund marked as ${nextStatus}.`);
            setSelectedRefund(res.refund);
            loadRefunds();
            loadOverview();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Refund update failed.');
        } finally {
            setActionBusy(false);
        }
    };

    if (authError) {
        return (
            <div className="asd-container">
                <div className="asd-error-box">
                    <h3 style={{ margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FaShieldAlt /> Restricted Access
                    </h3>
                    <p style={{ margin: 0 }}>{authError}</p>
                    <p style={{ margin: '8px 0 0', fontSize: '12px' }}>
                        Please sign out and log back in with an authorized <strong>admin</strong> or <strong>support</strong> account.
                    </p>
                </div>
            </div>
        );
    }

    const kpis = overview?.kpis || {
        totalTickets: 0,
        openTickets: 0,
        inProgressTickets: 0,
        waitingTickets: 0,
        resolvedTickets: 0,
        pendingRefunds: 0,
        pendingRefundAmount: 0,
        avgResolutionHours: null,
    };

    const volumeData = volumeMode === 'daily'
        ? (overview?.charts?.dailyVolume || [])
        : (overview?.charts?.weeklyVolume || []);

    const categoryData = overview?.charts?.ticketsByCategory || [];
    const statusData = (overview?.charts?.ticketsByStatus || []).filter((s) => s.count > 0);
    const agents = overview?.agents || [];
    const auditLogs = overview?.recentAuditLog || [];

    return (
        <div className="asd-container">
            <div className="asd-header">
                <div>
                    <h1 className="asd-title">
                        <FaHeadset style={{ color: '#F47721' }} /> Support Management Dashboard
                    </h1>
                    <p className="asd-subtitle">
                        Live MongoDB tickets, customer complaints, refund reviews, analytics, and staff audit history.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {onOpenRefunds && (
                        <button className="asd-btn asd-btn-primary" onClick={onOpenRefunds}>
                            <FaMoneyBillWave /> Open Refunds Page
                        </button>
                    )}
                    <button className="asd-refresh-btn" onClick={refreshAll} disabled={loading}>
                        <FaSync className={loading ? 'fa-spin' : ''} /> Refresh Data
                    </button>
                </div>
            </div>

            {/* 6 Real Overview KPIs */}
            <LoadingOverlay active={loading} label="Refreshing support data...">
            <div className="asd-kpi-grid">
                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Total Tickets</span>
                        <span className="asd-kpi-icon"><FaTicketAlt /></span>
                    </div>
                    <div className="asd-kpi-value">{kpis.totalTickets}</div>
                    <div className="asd-kpi-meta">All-time support tickets</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Open Tickets</span>
                        <span className="asd-kpi-icon red"><FaFolderOpen /></span>
                    </div>
                    <div className="asd-kpi-value">{kpis.openTickets}</div>
                    <div className="asd-kpi-meta">Awaiting pickup</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">In Progress</span>
                        <span className="asd-kpi-icon"><FaSpinner /></span>
                    </div>
                    <div className="asd-kpi-value">{kpis.inProgressTickets}</div>
                    <div className="asd-kpi-meta">{kpis.waitingTickets} waiting on customer</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Resolved</span>
                        <span className="asd-kpi-icon green"><FaCheckCircle /></span>
                    </div>
                    <div className="asd-kpi-value">{kpis.resolvedTickets}</div>
                    <div className="asd-kpi-meta">Resolved & closed</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Pending Refunds</span>
                        <span className="asd-kpi-icon"><FaMoneyBillWave /></span>
                    </div>
                    <div className="asd-kpi-value">{kpis.pendingRefunds}</div>
                    <div className="asd-kpi-meta">₹{kpis.pendingRefundAmount.toFixed(0)} requested</div>
                </div>

                <div className="asd-kpi-card">
                    <div className="asd-kpi-top">
                        <span className="asd-kpi-label">Avg Resolution</span>
                        <span className="asd-kpi-icon green"><FaClock /></span>
                    </div>
                    <div className="asd-kpi-value">{formatResolutionTime(kpis.avgResolutionHours)}</div>
                    <div className="asd-kpi-meta">From real timestamps</div>
                </div>
            </div>
            </LoadingOverlay>

            {/* Sub-Navigation Tabs */}
            <div className="asd-tabs">
                <button
                    className={`asd-tab ${activeSubTab === 'overview' ? 'active' : ''}`}
                    onClick={() => setActiveSubTab('overview')}
                >
                    <FaChartBar /> Analytics
                </button>
                <button
                    className={`asd-tab ${activeSubTab === 'tickets' ? 'active' : ''}`}
                    onClick={() => { setActiveSubTab('tickets'); loadTickets(); }}
                >
                    <FaTicketAlt /> Tickets <span className="asd-badge-count">{tickets.length}</span>
                </button>
                <button
                    className={`asd-tab ${activeSubTab === 'chats' ? 'active' : ''}`}
                    onClick={() => { setActiveSubTab('chats'); loadChats(); }}
                >
                    <FaComments /> Live Chats <span className="asd-badge-count">{chats.filter((c) => c.status === 'active').length}</span>
                </button>
                <button
                    className={`asd-tab ${activeSubTab === 'refunds' ? 'active' : ''}`}
                    onClick={() => { setActiveSubTab('refunds'); loadRefunds(); }}
                >
                    <FaMoneyBillWave /> Refunds <span className="asd-badge-count">{refunds.length}</span>
                </button>
                <button
                    className={`asd-tab ${activeSubTab === 'feedback' ? 'active' : ''}`}
                    onClick={() => { setActiveSubTab('feedback'); loadFeedbackAnalytics(); }}
                >
                    <FaStar /> Feedback <span className="asd-badge-count">{feedbackAnalytics?.summary?.totalFeedback ?? 0}</span>
                </button>
                <button
                    className={`asd-tab ${activeSubTab === 'audit' ? 'active' : ''}`}
                    onClick={() => { setActiveSubTab('audit'); loadOverview(); }}
                >
                    <FaHistory /> Audit Log <span className="asd-badge-count">{auditLogs.length}</span>
                </button>
            </div>

            {/* OVERVIEW & ANALYTICS */}
            {activeSubTab === 'overview' && (
                <div className="asd-charts-grid">
                    <div className="asd-panel">
                        <div className="asd-panel-head">
                            <h3 className="asd-panel-title">Tickets by Category</h3>
                        </div>
                        {categoryData.length === 0 ? (
                            <div className="asd-empty">No ticket data recorded yet.</div>
                        ) : (
                            <div style={{ width: '100%', height: 260 }}>
                                <ResponsiveContainer>
                                    <BarChart data={categoryData} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DF" />
                                        <XAxis dataKey="shortName" tick={{ fontSize: 11, fill: '#666' }} angle={-18} textAnchor="end" interval={0} />
                                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#666' }} />
                                        <Tooltip />
                                        <Bar dataKey="count" name="Tickets" fill="#F47721" radius={[5, 5, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </div>

                    <div className="asd-panel">
                        <div className="asd-panel-head">
                            <h3 className="asd-panel-title">Tickets by Status</h3>
                        </div>
                        {statusData.length === 0 ? (
                            <div className="asd-empty">No ticket statuses recorded yet.</div>
                        ) : (
                            <div style={{ width: '100%', height: 260 }}>
                                <ResponsiveContainer>
                                    <PieChart>
                                        <Pie
                                            data={statusData}
                                            dataKey="count"
                                            nameKey="name"
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={52}
                                            outerRadius={86}
                                            paddingAngle={3}
                                            label={({ name, count }) => `${name}: ${count}`}
                                        >
                                            {statusData.map((entry, idx) => (
                                                <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                                            ))}
                                        </Pie>
                                        <Tooltip />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </div>

                    <div className="asd-panel">
                        <div className="asd-panel-head">
                            <h3 className="asd-panel-title">
                                {volumeMode === 'daily' ? 'Daily Ticket Volume (Last 7 Days)' : 'Weekly Ticket Volume (Last 4 Weeks)'}
                            </h3>
                            <div className="asd-toggle-group">
                                <button
                                    className={`asd-toggle-btn ${volumeMode === 'daily' ? 'active' : ''}`}
                                    onClick={() => setVolumeMode('daily')}
                                >
                                    Daily
                                </button>
                                <button
                                    className={`asd-toggle-btn ${volumeMode === 'weekly' ? 'active' : ''}`}
                                    onClick={() => setVolumeMode('weekly')}
                                >
                                    Weekly
                                </button>
                            </div>
                        </div>
                        <div style={{ width: '100%', height: 260 }}>
                            <ResponsiveContainer>
                                <AreaChart data={volumeData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DF" />
                                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#666' }} />
                                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#666' }} />
                                    <Tooltip />
                                    <Area type="monotone" dataKey="tickets" name="Submitted" stroke="#F47721" fill="#FFE6D1" strokeWidth={2} />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    <div className="asd-panel">
                        <div className="asd-panel-head">
                            <h3 className="asd-panel-title">Resolution Performance</h3>
                        </div>
                        <div style={{ width: '100%', height: 260 }}>
                            <ResponsiveContainer>
                                <BarChart data={volumeData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DF" />
                                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#666' }} />
                                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#666' }} />
                                    <Tooltip />
                                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                                    <Bar dataKey="resolved" name="Resolved" fill="#299B55" radius={[4, 4, 0, 0]} />
                                    <Bar dataKey="active" name="Open / Active" fill="#F47721" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                </div>
            )}

            {/* TICKET MANAGEMENT */}
            {activeSubTab === 'tickets' && (
                <div>
                    <div className="asd-filter-bar">
                        <div className="asd-search-wrap">
                            <FaSearch className="asd-search-icon" />
                            <input
                                className="asd-input"
                                type="text"
                                placeholder="Search by Ticket ID, Order ID, or customer..."
                                value={ticketSearch}
                                onChange={(e) => setTicketSearch(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && loadTickets()}
                            />
                        </div>
                        <select
                            className="asd-select asd-select-compact"
                            value={ticketCategory}
                            onChange={(e) => setTicketCategory(e.target.value)}
                        >
                            {ISSUE_CATEGORIES.map((c) => <option key={c} value={c}>{c === 'All' ? 'All Categories' : c}</option>)}
                        </select>
                        <select
                            className="asd-select asd-select-compact"
                            value={ticketStatus}
                            onChange={(e) => setTicketStatus(e.target.value)}
                        >
                            {TICKET_STATUSES.map((s) => <option key={s} value={s}>{s === 'All' ? 'All Statuses' : s}</option>)}
                        </select>
                        <button className="asd-btn asd-btn-primary" onClick={loadTickets}>Apply</button>
                    </div>

                    <div className="asd-table-wrap">
                        {tickets.length === 0 ? (
                            <div className="asd-empty">No support tickets match the selected filters.</div>
                        ) : (
                            <table className="asd-table">
                                <thead>
                                    <tr>
                                        <th>Ticket ID</th>
                                        <th>Customer</th>
                                        <th>Order ID</th>
                                        <th>Category</th>
                                        <th>Assignee</th>
                                        <th>Status</th>
                                        <th>Updated</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tickets.map((t) => (
                                        <tr key={t.ticketId}>
                                            <td><strong>{t.ticketId}</strong></td>
                                            <td>{t.userName}</td>
                                            <td>{t.orderId ? `#${String(t.orderId).slice(-6).toUpperCase()}` : '—'}</td>
                                            <td>{t.issueCategory}</td>
                                            <td>{t.assignedAgentName || <span style={{ color: '#999' }}>Unassigned</span>}</td>
                                            <td><span className={statusPillClass(t.status)}>{t.status}</span></td>
                                            <td style={{ fontSize: '11.5px', color: '#666' }}>{formatDate(t.updatedAt || t.createdAt)}</td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                                    {t.status === 'Open' && (
                                                        <button
                                                            className="asd-btn asd-btn-primary asd-btn-sm"
                                                            disabled={actionBusy}
                                                            onClick={() => handleQuickTicketStatus(t.ticketId, 'In Progress')}
                                                        >
                                                            Start
                                                        </button>
                                                    )}
                                                    {!['Resolved', 'Closed'].includes(t.status) && (
                                                        <button
                                                            className="asd-btn asd-btn-success asd-btn-sm"
                                                            disabled={actionBusy}
                                                            onClick={() => handleQuickTicketStatus(t.ticketId, 'Resolved')}
                                                        >
                                                            Resolve
                                                        </button>
                                                    )}
                                                    <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => openTicketModal(t.ticketId)}>
                                                        Manage
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            )}

            {/* LIVE CHATS MANAGEMENT */}
            {activeSubTab === 'chats' && (
                <div className="asd-detail-grid" style={{ gridTemplateColumns: 'minmax(260px, 340px) 1fr' }}>
                    <div className="asd-panel" style={{ padding: 10 }}>
                        <h3 className="asd-panel-title" style={{ margin: '4px 6px 10px' }}>All Customer Conversations ({chats.length})</h3>
                        {chats.length === 0 ? (
                            <div className="asd-empty">No live chat conversations yet.</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 460, overflowY: 'auto' }}>
                                {chats.map((c) => (
                                    <button
                                        key={c.conversationId}
                                        type="button"
                                        onClick={() => { setActiveChat(c); setChatReplyText(''); }}
                                        style={{
                                            textAlign: 'left',
                                            background: activeChat?.conversationId === c.conversationId ? '#FFF2E5' : '#FFFFFF',
                                            border: activeChat?.conversationId === c.conversationId ? '1px solid #F47721' : '1px solid #EFE8DF',
                                            borderRadius: 8,
                                            padding: '10px 12px',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                            <strong style={{ fontSize: 13 }}>{c.userName}</strong>
                                            <span className={statusPillClass(c.status === 'active' ? 'open' : 'closed')}>
                                                {c.status === 'active' ? 'Active' : 'Ended'}
                                            </span>
                                        </div>
                                        <div style={{ fontSize: 11.5, color: '#666', marginTop: 3 }}>{c.subject} • {c.conversationId}</div>
                                        <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>
                                            {(c.messages || []).length} messages · {formatDate(c.updatedAt)}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="asd-panel">
                        {!activeChat ? (
                            <div className="asd-empty">Select a conversation on the left to view messages and reply.</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                <div className="asd-panel-head" style={{ marginBottom: 0 }}>
                                    <div>
                                        <h3 className="asd-panel-title">{activeChat.userName} — {activeChat.subject}</h3>
                                        <div style={{ fontSize: 11.5, color: '#777' }}>{activeChat.conversationId}</div>
                                    </div>
                                    {activeChat.status === 'active' && (
                                        <button
                                            className="asd-btn asd-btn-danger asd-btn-sm"
                                            disabled={actionBusy}
                                            onClick={() => handleEndChat(activeChat.conversationId)}
                                        >
                                            End Chat
                                        </button>
                                    )}
                                </div>

                                <div className="asd-msg-list" style={{ maxHeight: 340 }}>
                                    {(activeChat.messages || []).length === 0 ? (
                                        <div style={{ fontSize: 12.5, color: '#777' }}>No messages yet.</div>
                                    ) : (
                                        activeChat.messages.map((m, idx) => (
                                            <div key={idx} className={`asd-msg ${m.senderRole === 'agent' ? 'support' : 'customer'}`}>
                                                <div className="asd-msg-meta">
                                                    <span>{m.senderName}</span>
                                                    <span>{formatDate(m.createdAt)}</span>
                                                </div>
                                                {m.text && <div>{m.text}</div>}
                                                {m.attachment?.dataUrl && (
                                                    <img
                                                        src={m.attachment.dataUrl}
                                                        alt="Chat attachment"
                                                        className="asd-evidence-img"
                                                        style={{ marginTop: 6 }}
                                                        onClick={() => setLightboxImg(m.attachment.dataUrl)}
                                                    />
                                                )}
                                            </div>
                                        ))
                                    )}
                                </div>

                                {activeChat.status === 'active' ? (
                                    <form onSubmit={handleSendChatReply} style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            className="asd-input"
                                            placeholder="Reply to customer live chat..."
                                            value={chatReplyText}
                                            onChange={(e) => setChatReplyText(e.target.value)}
                                        />
                                        <button className="asd-btn asd-btn-primary" type="submit" disabled={actionBusy}>
                                            <FaPaperPlane /> Send
                                        </button>
                                    </form>
                                ) : (
                                    <div style={{ fontSize: 12, color: '#777' }}>
                                        Ended {activeChat.endedAt ? `on ${formatDate(activeChat.endedAt)}` : ''} {activeChat.endedBy ? `by ${activeChat.endedBy}` : ''}.
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* REFUND MANAGEMENT */}
            {activeSubTab === 'refunds' && (
                <div>
                    <div className="asd-filter-bar">
                        <div className="asd-search-wrap">
                            <FaSearch className="asd-search-icon" />
                            <input
                                className="asd-input"
                                type="text"
                                placeholder="Search by Refund ID, Order ID, Ticket ID..."
                                value={refundSearch}
                                onChange={(e) => setRefundSearch(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && loadRefunds()}
                            />
                        </div>
                        <select
                            className="asd-select asd-select-compact"
                            value={refundStatus}
                            onChange={(e) => setRefundStatus(e.target.value)}
                        >
                            {REFUND_STATUSES.map((s) => <option key={s} value={s}>{s === 'All' ? 'All Statuses' : s}</option>)}
                        </select>
                        <button className="asd-btn asd-btn-primary" onClick={loadRefunds}>Apply</button>
                    </div>

                    <div className="asd-table-wrap">
                        {refunds.length === 0 ? (
                            <div className="asd-empty">No refund requests found.</div>
                        ) : (
                            <table className="asd-table">
                                <thead>
                                    <tr>
                                        <th>Refund ID</th>
                                        <th>Customer</th>
                                        <th>Order ID</th>
                                        <th>Amount</th>
                                        <th>Payment</th>
                                        <th>Ticket</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {refunds.map((r) => (
                                        <tr key={r.refundId}>
                                            <td><strong>{r.refundId}</strong></td>
                                            <td>{r.userName}</td>
                                            <td>#{String(r.orderId || '').slice(-6).toUpperCase()}</td>
                                            <td>
                                                <strong>₹{r.requestedAmount}</strong>
                                                <div style={{ fontSize: '11px', color: '#777' }}>of ₹{r.originalOrderAmount}</div>
                                            </td>
                                            <td>{r.paymentMethod || 'COD'}</td>
                                            <td>{r.ticketId || '—'}</td>
                                            <td><span className={statusPillClass(r.status)}>{r.status}</span></td>
                                            <td>
                                                <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => openRefundModal(r)}>
                                                    Review
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            )}

            {/* FEEDBACK ANALYTICS */}
            {activeSubTab === 'feedback' && (() => {
                const fbSum = feedbackAnalytics?.summary || {
                    totalFeedback: 0,
                    avgOverallRating: null,
                    avgResponseQuality: null,
                    avgResolutionRating: null,
                    positiveCount: 0,
                    neutralCount: 0,
                    negativeCount: 0,
                };
                const dist = feedbackAnalytics?.ratingDistribution || [];
                const complaints = feedbackAnalytics?.commonComplaints || [];
                const recent = feedbackAnalytics?.recentFeedback || [];
                return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <div className="asd-kpi-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', marginBottom: 0 }}>
                            <div className="asd-kpi-card">
                                <div className="asd-kpi-top">
                                    <span className="asd-kpi-label">Avg Support Rating</span>
                                    <span className="asd-kpi-icon"><FaStar /></span>
                                </div>
                                <div className="asd-kpi-value">
                                    {fbSum.avgOverallRating !== null ? `${fbSum.avgOverallRating} / 5` : 'N/A'}
                                </div>
                                <div className="asd-kpi-meta">
                                    Resp: {fbSum.avgResponseQuality ?? '—'} · Res: {fbSum.avgResolutionRating ?? '—'}
                                </div>
                            </div>
                            <div className="asd-kpi-card">
                                <div className="asd-kpi-top">
                                    <span className="asd-kpi-label">Total Feedback</span>
                                    <span className="asd-kpi-icon"><FaTicketAlt /></span>
                                </div>
                                <div className="asd-kpi-value">{fbSum.totalFeedback}</div>
                                <div className="asd-kpi-meta">Verified ticket ratings</div>
                            </div>
                            <div className="asd-kpi-card">
                                <div className="asd-kpi-top">
                                    <span className="asd-kpi-label">Positive (4–5★)</span>
                                    <span className="asd-kpi-icon green"><FaThumbsUp /></span>
                                </div>
                                <div className="asd-kpi-value">{fbSum.positiveCount}</div>
                                <div className="asd-kpi-meta">{fbSum.neutralCount} neutral (3★)</div>
                            </div>
                            <div className="asd-kpi-card">
                                <div className="asd-kpi-top">
                                    <span className="asd-kpi-label">Negative (1–2★)</span>
                                    <span className="asd-kpi-icon red"><FaThumbsDown /></span>
                                </div>
                                <div className="asd-kpi-value">{fbSum.negativeCount}</div>
                                <div className="asd-kpi-meta">Needs follow-up</div>
                            </div>
                        </div>

                        <div className="asd-charts-grid">
                            <div className="asd-panel">
                                <div className="asd-panel-head">
                                    <h3 className="asd-panel-title">Rating Distribution</h3>
                                </div>
                                <div style={{ width: '100%', height: 240 }}>
                                    <ResponsiveContainer>
                                        <BarChart data={dist} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DF" />
                                            <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#666' }} />
                                            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#666' }} />
                                            <Tooltip />
                                            <Bar dataKey="count" name="Ratings" fill="#F47721" radius={[5, 5, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>

                            <div className="asd-panel">
                                <div className="asd-panel-head">
                                    <h3 className="asd-panel-title">Common Customer Complaints</h3>
                                </div>
                                {complaints.length === 0 ? (
                                    <div className="asd-empty">No complaint data recorded yet.</div>
                                ) : (
                                    <div style={{ width: '100%', height: 240 }}>
                                        <ResponsiveContainer>
                                            <BarChart data={complaints} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                                                <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DF" />
                                                <XAxis dataKey="shortName" tick={{ fontSize: 11, fill: '#666' }} angle={-16} textAnchor="end" interval={0} />
                                                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#666' }} />
                                                <Tooltip />
                                                <Legend wrapperStyle={{ fontSize: '12px' }} />
                                                <Bar dataKey="totalTickets" name="Total Tickets" fill="#F47721" radius={[4, 4, 0, 0]} />
                                                <Bar dataKey="negativeFeedback" name="Negative Ratings" fill="#D94B4B" radius={[4, 4, 0, 0]} />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="asd-table-wrap">
                            {recent.length === 0 ? (
                                <div className="asd-empty">No customer support ratings received yet.</div>
                            ) : (
                                <table className="asd-table">
                                    <thead>
                                        <tr>
                                            <th>Ticket ID</th>
                                            <th>Customer</th>
                                            <th>Category</th>
                                            <th>Overall</th>
                                            <th>Response</th>
                                            <th>Resolution</th>
                                            <th>Comment</th>
                                            <th>Date</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recent.map((fb) => (
                                            <tr key={fb.ticketId}>
                                                <td><strong>{fb.ticketId}</strong></td>
                                                <td>{fb.userName}</td>
                                                <td>{fb.issueCategory}</td>
                                                <td><strong style={{ color: fb.overallRating >= 4 ? '#299B55' : fb.overallRating <= 2 ? '#D94B4B' : '#B7791F' }}>{fb.overallRating}/5 ★</strong></td>
                                                <td>{fb.responseQualityRating}/5</td>
                                                <td>{fb.resolutionRating}/5</td>
                                                <td style={{ maxWidth: 260, fontSize: '12px', color: '#555' }}>{fb.comment || '—'}</td>
                                                <td style={{ fontSize: '11.5px', color: '#666' }}>{formatDate(fb.createdAt)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                );
            })()}

            {/* AUDIT LOG */}
            {activeSubTab === 'audit' && (
                <div className="asd-table-wrap">
                    {auditLogs.length === 0 ? (
                        <div className="asd-empty">No staff audit actions recorded yet.</div>
                    ) : (
                        <table className="asd-table">
                            <thead>
                                <tr>
                                    <th>Timestamp</th>
                                    <th>Entity</th>
                                    <th>Action</th>
                                    <th>Staff Member</th>
                                    <th>Details</th>
                                </tr>
                            </thead>
                            <tbody>
                                {auditLogs.map((a, idx) => (
                                    <tr key={`${a.entityId}-${idx}`}>
                                        <td style={{ fontSize: '11.5px', color: '#666' }}>{formatDate(a.timestamp)}</td>
                                        <td><strong>{a.entityType}:</strong> {a.entityId}</td>
                                        <td>{a.action}</td>
                                        <td>{a.actorName} <span style={{ color: '#888', fontSize: '11px' }}>({a.actorRole})</span></td>
                                        <td style={{ fontSize: '12px', color: '#555' }}>{a.details || '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {/* TICKET MANAGEMENT MODAL */}
            {selectedTicketDetail && (
                <div className="asd-modal-overlay" onClick={() => setSelectedTicketDetail(null)}>
                    <div className="asd-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="asd-modal-header">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <strong style={{ fontSize: '16px' }}>{selectedTicketDetail.ticket?.ticketId}</strong>
                                {selectedTicketDetail.ticket?.status && (
                                    <span className={statusPillClass(selectedTicketDetail.ticket.status)}>
                                        {selectedTicketDetail.ticket.status}
                                    </span>
                                )}
                            </div>
                            <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => setSelectedTicketDetail(null)}>
                                <FaTimes /> Close
                            </button>
                        </div>

                        {detailLoading ? (
                            <LoadingBlock label="Loading ticket details..." />
                        ) : (
                            <div className="asd-modal-body">
                                <div className="asd-detail-grid">
                                    {/* Customer Info */}
                                    <div className="asd-info-box">
                                        <h4>Customer Details</h4>
                                        <div className="asd-info-row"><span>Name</span><strong>{selectedTicketDetail.customer?.username || selectedTicketDetail.ticket.userName}</strong></div>
                                        <div className="asd-info-row"><span>Email</span><span>{selectedTicketDetail.customer?.email || '—'}</span></div>
                                        <div className="asd-info-row"><span>Phone</span><span>{selectedTicketDetail.customer?.phone || '—'}</span></div>
                                        <div className="asd-info-row"><span>Wallet</span><span>₹{selectedTicketDetail.customer?.walletBalance ?? 0}</span></div>
                                    </div>

                                    {/* Order Info */}
                                    <div className="asd-info-box">
                                        <h4>Order Details</h4>
                                        {selectedTicketDetail.order ? (
                                            <>
                                                <div className="asd-info-row"><span>Order ID</span><strong>#{String(selectedTicketDetail.order._id).slice(-6).toUpperCase()}</strong></div>
                                                <div className="asd-info-row"><span>Total</span><strong>₹{selectedTicketDetail.order.totalAmount}</strong></div>
                                                <div className="asd-info-row">
                                                    <span>Payment</span>
                                                    <span>
                                                        {String(selectedTicketDetail.order.paymentMethod || '').toUpperCase()}
                                                        {selectedTicketDetail.refundPolicy?.isSplitCodWallet ? ' + Wallet Split' : ''}
                                                    </span>
                                                </div>
                                                {selectedTicketDetail.refundPolicy?.isCod ? (
                                                    <>
                                                        <div className="asd-info-row">
                                                            <span>Wallet Paid</span>
                                                            <strong style={{ color: '#299B55' }}>₹{selectedTicketDetail.refundPolicy.walletUsedAmount || 0}</strong>
                                                        </div>
                                                        <div className="asd-info-row">
                                                            <span>COD Payable</span>
                                                            <strong style={{ color: '#E96612' }}>
                                                                ₹{selectedTicketDetail.refundPolicy.cashPayableAmount ?? Math.max(0, Number(selectedTicketDetail.order.totalAmount || 0) - Number(selectedTicketDetail.refundPolicy.walletUsedAmount || 0))}
                                                            </strong>
                                                        </div>
                                                    </>
                                                ) : (
                                                    <div className="asd-info-row">
                                                        <span>Paid ({String(selectedTicketDetail.order.paymentMethod || '').toUpperCase()})</span>
                                                        <strong style={{ color: '#299B55' }}>₹{selectedTicketDetail.order.totalAmount}</strong>
                                                    </div>
                                                )}
                                                <div className="asd-info-row"><span>Status</span><span>{selectedTicketDetail.order.status}</span></div>
                                            </>
                                        ) : (
                                            <div style={{ fontSize: '12px', color: '#777' }}>No linked order for this ticket.</div>
                                        )}
                                    </div>
                                </div>

                                {/* Complaint Description & Evidence */}
                                <div className="asd-info-box">
                                    <h4>{selectedTicketDetail.ticket.issueCategory} • Requested: {selectedTicketDetail.ticket.requestedResolution}</h4>
                                    <p style={{ margin: '0 0 8px', lineHeight: 1.5 }}>{selectedTicketDetail.ticket.description}</p>
                                    {Array.isArray(selectedTicketDetail.ticket.attachments) && selectedTicketDetail.ticket.attachments.length > 0 && (
                                        <div className="asd-evidence-grid">
                                            {selectedTicketDetail.ticket.attachments.map((att, idx) => (
                                                <img
                                                    key={idx}
                                                    src={att.dataUrl}
                                                    alt={att.name || 'Evidence'}
                                                    className="asd-evidence-img"
                                                    onClick={() => setLightboxImg(att.dataUrl)}
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* Assignment & Status Controls */}
                                <div className="asd-detail-grid">
                                    <div className="asd-info-box">
                                        <h4><FaUserTie /> Assign Support Agent</h4>
                                        <select
                                            className="asd-select"
                                            value={selectedTicketDetail.ticket.assignedAgentId || ''}
                                            disabled={actionBusy}
                                            onChange={(e) => handleAssignAgent(selectedTicketDetail.ticket.ticketId, e.target.value)}
                                        >
                                            <option value="">Unassigned</option>
                                            {agents.map((ag) => (
                                                <option key={ag.id} value={ag.id}>{ag.username} ({ag.role})</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="asd-info-box">
                                        <h4>Update Ticket Status</h4>
                                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                            <select
                                                className="asd-select"
                                                style={{ flex: 1 }}
                                                value={selectedTicketDetail.ticket.status}
                                                disabled={actionBusy}
                                                onChange={(e) => handleTicketStatusChange(selectedTicketDetail.ticket.ticketId, e.target.value)}
                                            >
                                                {TICKET_STATUSES.filter((s) => s !== 'All').map((s) => (
                                                    <option key={s} value={s}>{s}</option>
                                                ))}
                                            </select>
                                            <button
                                                className="asd-btn asd-btn-success asd-btn-sm"
                                                disabled={actionBusy || selectedTicketDetail.ticket.status === 'Resolved'}
                                                onClick={() => handleTicketStatusChange(selectedTicketDetail.ticket.ticketId, 'Resolved')}
                                            >
                                                Resolve
                                            </button>
                                            <button
                                                className="asd-btn asd-btn-outline asd-btn-sm"
                                                disabled={actionBusy || selectedTicketDetail.ticket.status === 'Closed'}
                                                onClick={() => handleTicketStatusChange(selectedTicketDetail.ticket.ticketId, 'Closed')}
                                            >
                                                Close
                                            </button>
                                        </div>
                                        <input
                                            className="asd-input"
                                            style={{ marginTop: '8px' }}
                                            placeholder="Optional status update note..."
                                            value={statusNote}
                                            onChange={(e) => setStatusNote(e.target.value)}
                                        />
                                    </div>
                                </div>

                                {/* Instant Wallet Refund & Compensation Box */}
                                <form
                                    className="asd-info-box"
                                    onSubmit={handleWalletActionSubmit}
                                    style={{ background: '#F4FBF6', borderColor: '#B7E4C7' }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                                        <h4 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 7, color: '#1F5C38' }}>
                                            <FaWallet /> Instant Wallet Refund &amp; Compensation
                                        </h4>
                                        <div className="asd-toggle-group">
                                            <button
                                                type="button"
                                                className={`asd-toggle-btn ${walletActionType === 'refund' ? 'active' : ''}`}
                                                onClick={() => {
                                                    setWalletActionType('refund');
                                                    setWalletActionAmount(selectedTicketDetail.order?.totalAmount ? String(selectedTicketDetail.order.totalAmount) : '');
                                                    setWalletActionReason(`Approved refund for ${selectedTicketDetail.ticket.issueCategory} (${selectedTicketDetail.ticket.ticketId})`);
                                                }}
                                            >
                                                <FaMoneyBillWave style={{ marginRight: 4 }} /> Refund Order
                                            </button>
                                            <button
                                                type="button"
                                                className={`asd-toggle-btn ${walletActionType === 'compensation' ? 'active' : ''}`}
                                                onClick={() => {
                                                    setWalletActionType('compensation');
                                                    setWalletActionAmount('20');
                                                    setWalletActionReason(`Goodwill compensation for ${selectedTicketDetail.ticket.issueCategory}`);
                                                }}
                                            >
                                                <FaGift style={{ marginRight: 4 }} /> Compensation
                                            </button>
                                        </div>
                                    </div>

                                    <p style={{ margin: '0 0 10px', fontSize: 12, color: '#2D5A3E' }}>
                                        No automated bank/UPI gateway is connected yet — approving immediately credits the customer&apos;s FoodExpress Wallet, logs detailed history, and sends both an <strong>Email</strong> and <strong>Push Notification</strong>.
                                    </p>

                                    {/* COD Safety Guardrail Banner */}
                                    {walletActionType === 'refund' && selectedTicketDetail.refundPolicy?.isCod && !selectedTicketDetail.refundPolicy?.isDelivered && (
                                        <div style={{
                                            marginBottom: 10,
                                            padding: '9px 12px',
                                            borderRadius: 8,
                                            fontSize: 12,
                                            lineHeight: 1.45,
                                            background: selectedTicketDetail.refundPolicy.maxRefundable <= 0 ? '#FDECEC' : '#FEF9E7',
                                            border: selectedTicketDetail.refundPolicy.maxRefundable <= 0 ? '1px solid #F5C2C2' : '1px solid #F5E1A4',
                                            color: selectedTicketDetail.refundPolicy.maxRefundable <= 0 ? '#9B2226' : '#7C5300',
                                        }}>
                                            {selectedTicketDetail.refundPolicy.maxRefundable <= 0 ? (
                                                <>
                                                    <strong>COD Safety Guardrail:</strong> This Cash on Delivery order is <strong>not delivered yet</strong>, so <strong>₹0 cash was collected</strong>. Cancel the order instead of refunding (or switch to <strong>Compensation</strong> for a goodwill credit).
                                                </>
                                            ) : (
                                                <>
                                                    <strong>Split COD + Wallet Guardrail:</strong> This order is not delivered yet. Only the <strong>₹{selectedTicketDetail.refundPolicy.walletUsedAmount} Wallet portion</strong> is refundable. Do <strong>NOT</strong> refund the unpaid <strong>₹{selectedTicketDetail.refundPolicy.cashPayableAmount} cash</strong>.
                                                </>
                                            )}
                                        </div>
                                    )}

                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                                        {walletActionType === 'refund' && selectedTicketDetail.order?.totalAmount ? (
                                            <button
                                                type="button"
                                                className="asd-btn asd-btn-outline asd-btn-sm"
                                                onClick={() => setWalletActionAmount(String(selectedTicketDetail.order.totalAmount))}
                                            >
                                                Full Order ₹{selectedTicketDetail.order.totalAmount}
                                            </button>
                                        ) : null}
                                        {walletActionType === 'compensation' && [10, 20, 50, 100].map((amt) => (
                                            <button
                                                key={amt}
                                                type="button"
                                                className="asd-btn asd-btn-outline asd-btn-sm"
                                                onClick={() => setWalletActionAmount(String(amt))}
                                            >
                                                +₹{amt}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="asd-detail-grid" style={{ marginBottom: 8 }}>
                                        <input
                                            className="asd-input"
                                            type="number"
                                            step="0.01"
                                            min="1"
                                            max={walletActionType === 'refund' && selectedTicketDetail.order?.totalAmount ? selectedTicketDetail.order.totalAmount : undefined}
                                            placeholder="Amount in ₹"
                                            value={walletActionAmount}
                                            onChange={(e) => setWalletActionAmount(e.target.value)}
                                            required
                                        />
                                        <input
                                            className="asd-input"
                                            type="text"
                                            placeholder="Reason (shown in Email & Wallet History)..."
                                            value={walletActionReason}
                                            onChange={(e) => setWalletActionReason(e.target.value)}
                                            required
                                        />
                                    </div>

                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                        {walletActionType === 'refund' && selectedTicketDetail.order && ['Pending', 'Preparing'].includes(selectedTicketDetail.order.status) ? (
                                            <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6, color: '#1F5C38', fontWeight: 600 }}>
                                                <input
                                                    type="checkbox"
                                                    checked={walletCancelOrder}
                                                    onChange={(e) => setWalletCancelOrder(e.target.checked)}
                                                />
                                                Also cancel Order #{String(selectedTicketDetail.order._id).slice(-6).toUpperCase()} ({selectedTicketDetail.order.status})
                                            </label>
                                        ) : (
                                            <span style={{ fontSize: 12, color: '#2D5A3E' }}>
                                                Current Wallet: <strong>₹{selectedTicketDetail.customer?.walletBalance ?? 0}</strong>
                                            </span>
                                        )}

                                        <button
                                            type="submit"
                                            className="asd-btn asd-btn-success"
                                            disabled={
                                                actionBusy ||
                                                (walletActionType === 'refund' &&
                                                    selectedTicketDetail.refundPolicy?.isCod &&
                                                    !selectedTicketDetail.refundPolicy?.isDelivered &&
                                                    selectedTicketDetail.refundPolicy?.maxRefundable <= 0)
                                            }
                                        >
                                            {walletActionType === 'refund' ? <FaWallet /> : <FaGift />}
                                            {actionBusy
                                                ? 'Crediting...'
                                                : walletActionType === 'refund'
                                                    ? `Approve & Refund ₹${walletActionAmount || 0} to Wallet`
                                                    : `Send ₹${walletActionAmount || 0} Compensation`}
                                        </button>
                                    </div>
                                </form>

                                {/* Customer Conversation */}
                                <div className="asd-info-box">
                                    <h4>Customer Conversation</h4>
                                    <div className="asd-msg-list">
                                        {(selectedTicketDetail.ticket.messages || []).length === 0 ? (
                                            <div style={{ fontSize: '12px', color: '#777' }}>No replies yet.</div>
                                        ) : (
                                            selectedTicketDetail.ticket.messages.map((m, idx) => (
                                                <div key={idx} className={`asd-msg ${m.senderRole === 'support' ? 'support' : 'customer'}`}>
                                                    <div className="asd-msg-meta">
                                                        <span>{m.senderName}</span>
                                                        <span>{formatDate(m.createdAt)}</span>
                                                    </div>
                                                    <div>{m.message}</div>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                    <form onSubmit={handleSendReply} style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                            {QUICK_REPLY_PRESETS.map((preset) => (
                                                <button
                                                    key={preset}
                                                    type="button"
                                                    className="asd-btn asd-btn-outline asd-btn-sm"
                                                    style={{ fontSize: 11, fontWeight: 500 }}
                                                    onClick={() => setReplyText(preset)}
                                                >
                                                    {preset.slice(0, 34)}…
                                                </button>
                                            ))}
                                        </div>
                                        <textarea
                                            className="asd-textarea"
                                            rows={2}
                                            placeholder="Write a customer-visible response..."
                                            value={replyText}
                                            onChange={(e) => setReplyText(e.target.value)}
                                        />
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                            <label style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', color: '#555' }}>
                                                <input type="checkbox" checked={markWaiting} onChange={(e) => setMarkWaiting(e.target.checked)} />
                                                Set status to Waiting for Customer
                                            </label>
                                            <button className="asd-btn asd-btn-primary asd-btn-sm" type="submit" disabled={actionBusy}>
                                                <FaPaperPlane /> Send Response
                                            </button>
                                        </div>
                                    </form>
                                </div>

                                {/* Internal Notes (Staff-only) */}
                                <div className="asd-info-box">
                                    <h4><FaLock style={{ color: '#B7791F' }} /> Internal Staff Notes (Hidden from Customer)</h4>
                                    <div className="asd-msg-list" style={{ maxHeight: 160 }}>
                                        {(selectedTicketDetail.ticket.internalNotes || []).length === 0 ? (
                                            <div style={{ fontSize: '12px', color: '#777' }}>No internal notes added yet.</div>
                                        ) : (
                                            selectedTicketDetail.ticket.internalNotes.map((n, idx) => (
                                                <div key={idx} className="asd-msg internal">
                                                    <div className="asd-msg-meta">
                                                        <span>{n.authorName} ({n.authorRole})</span>
                                                        <span>{formatDate(n.createdAt)}</span>
                                                    </div>
                                                    <div>{n.note}</div>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                    <form onSubmit={handleAddInternalNote} style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
                                        <input
                                            className="asd-input"
                                            placeholder="Add internal note (customers cannot see this)..."
                                            value={internalNoteText}
                                            onChange={(e) => setInternalNoteText(e.target.value)}
                                        />
                                        <button className="asd-btn asd-btn-outline asd-btn-sm" type="submit" disabled={actionBusy}>
                                            Save Note
                                        </button>
                                    </form>
                                </div>

                                {/* Customer Orders & Itemized Breakdown */}
                                <div className="asd-info-box">
                                    <h4>Customer Orders &amp; Items ({(selectedTicketDetail.customerOrders || []).length})</h4>
                                    {selectedTicketDetail.order && Array.isArray(selectedTicketDetail.order.items) && selectedTicketDetail.order.items.length > 0 && (
                                        <div style={{
                                            marginBottom: 12,
                                            padding: '10px 12px',
                                            background: '#FFFFFF',
                                            border: '1px solid #F2D8C0',
                                            borderRadius: 8,
                                        }}>
                                            <div style={{ fontSize: 12, fontWeight: 700, color: '#E96612', marginBottom: 6 }}>
                                                Linked Order #{String(selectedTicketDetail.order._id).slice(-6).toUpperCase()} — Ordered Items
                                            </div>
                                            {selectedTicketDetail.order.items.map((it, i) => {
                                                const qty = Number(it.quantity || 1);
                                                const price = Number(String(it.price || 0).replace(/[^\d.]/g, '')) || 0;
                                                return (
                                                    <div key={i} className="asd-info-row" style={{ borderBottom: '1px dashed #F0E6DA', padding: '4px 0' }}>
                                                        <span>{qty} × <strong>{it.name}</strong></span>
                                                        <span>₹{(price * qty).toFixed(0)}</span>
                                                    </div>
                                                );
                                            })}
                                            <div className="asd-info-row" style={{ paddingTop: 6, fontWeight: 700, color: '#222' }}>
                                                <span>Order Total ({String(selectedTicketDetail.order.paymentMethod || '').toUpperCase()})</span>
                                                <span>₹{selectedTicketDetail.order.totalAmount}</span>
                                            </div>
                                        </div>
                                    )}

                                    {(selectedTicketDetail.customerOrders || []).length === 0 ? (
                                        <div style={{ fontSize: 12, color: '#777' }}>No orders found for this customer.</div>
                                    ) : (
                                        <div style={{ overflowX: 'auto' }}>
                                            <table className="asd-table" style={{ minWidth: 560, fontSize: 12 }}>
                                                <thead>
                                                    <tr>
                                                        <th>Order ID</th>
                                                        <th>Items Placed</th>
                                                        <th>Total</th>
                                                        <th>Payment</th>
                                                        <th>Status</th>
                                                        <th>Date</th>
                                                        <th>Action</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {selectedTicketDetail.customerOrders.map((ord) => {
                                                        const shortId = String(ord._id).slice(-6).toUpperCase();
                                                        const isLinked = selectedTicketDetail.order && String(selectedTicketDetail.order._id) === String(ord._id);
                                                        const itemsSummary = (ord.items || [])
                                                            .map((it) => `${it.quantity || 1}× ${it.name}`)
                                                            .join(', ');
                                                        const method = String(ord.paymentMethod || '').toUpperCase();
                                                        const wUsed = Number(ord.walletUsedAmount || 0);
                                                        return (
                                                            <tr key={ord._id} style={isLinked ? { background: '#FFF7EF' } : undefined}>
                                                                <td>
                                                                    <strong>#{shortId}</strong>
                                                                    {isLinked && <div style={{ fontSize: 10, color: '#E96612', fontWeight: 700 }}>LINKED</div>}
                                                                </td>
                                                                <td style={{ maxWidth: 220 }}>{itemsSummary || '—'}</td>
                                                                <td><strong>₹{ord.totalAmount}</strong></td>
                                                                <td>
                                                                    {method}
                                                                    {method === 'COD' && wUsed > 0 && (
                                                                        <div style={{ fontSize: 10.5, color: '#299B55' }}>Wallet: ₹{wUsed}</div>
                                                                    )}
                                                                </td>
                                                                <td><span className={statusPillClass(ord.status)}>{ord.status}</span></td>
                                                                <td style={{ fontSize: 11, color: '#666', whiteSpace: 'nowrap' }}>{formatDate(ord.createdAt)}</td>
                                                                <td>
                                                                    <button
                                                                        type="button"
                                                                        className="asd-btn asd-btn-outline asd-btn-sm"
                                                                        onClick={() => {
                                                                            setWalletActionType('refund');
                                                                            setWalletActionAmount(String(ord.totalAmount || ''));
                                                                            setWalletActionReason(`Refund for Order #${shortId} (${selectedTicketDetail.ticket.ticketId})`);
                                                                            toast.success(`Filled ₹${ord.totalAmount} from Order #${shortId} in refund box above.`);
                                                                        }}
                                                                    >
                                                                        Use ₹{ord.totalAmount}
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>

                                {/* Ticket Audit History */}
                                <div className="asd-info-box">
                                    <h4><FaHistory /> Ticket Audit History</h4>
                                    {(selectedTicketDetail.ticket.auditLog || []).length === 0 ? (
                                        <div style={{ fontSize: '12px', color: '#777' }}>No admin actions recorded for this ticket yet.</div>
                                    ) : (
                                        selectedTicketDetail.ticket.auditLog.slice().reverse().map((a, i) => (
                                            <div key={i} className="asd-info-row" style={{ borderBottom: '1px solid #EFE8DF', padding: '5px 0' }}>
                                                <span><strong>{a.action}</strong> — {a.actorName} ({a.details})</span>
                                                <span style={{ color: '#888', fontSize: '11px', whiteSpace: 'nowrap' }}>{formatDate(a.timestamp)}</span>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* REFUND REVIEW MODAL */}
            {selectedRefund && (
                <div className="asd-modal-overlay" onClick={() => setSelectedRefund(null)}>
                    <div className="asd-modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
                        <div className="asd-modal-header">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <strong style={{ fontSize: '16px' }}>{selectedRefund.refundId}</strong>
                                <span className={statusPillClass(selectedRefund.status)}>{selectedRefund.status}</span>
                            </div>
                            <button className="asd-btn asd-btn-outline asd-btn-sm" onClick={() => setSelectedRefund(null)}>
                                <FaTimes /> Close
                            </button>
                        </div>

                        <div className="asd-modal-body">
                            <div className="asd-info-box">
                                <div className="asd-info-row"><span>Customer</span><strong>{selectedRefund.userName}</strong></div>
                                <div className="asd-info-row"><span>Order ID</span><strong>#{String(selectedRefund.orderId || '').slice(-6).toUpperCase()}</strong></div>
                                <div className="asd-info-row"><span>Requested / Original</span><strong>₹{selectedRefund.requestedAmount} / ₹{selectedRefund.originalOrderAmount}</strong></div>
                                <div className="asd-info-row"><span>Payment Method</span><span>{selectedRefund.paymentMethod}</span></div>
                                <div className="asd-info-row"><span>Linked Ticket</span><span>{selectedRefund.ticketId || 'None'}</span></div>
                                <p style={{ margin: '8px 0 0', fontSize: '12.5px' }}><strong>Reason:</strong> {selectedRefund.reason}</p>
                            </div>

                            {(STATUS_TRANSITIONS[selectedRefund.status] || []).length > 0 && (
                                <div className="asd-info-box">
                                    <h4>Review & Process Refund</h4>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        <input
                                            className="asd-input"
                                            placeholder="Transaction reference (if Processing / Completed)..."
                                            value={refundTxnRef}
                                            onChange={(e) => setRefundTxnRef(e.target.value)}
                                        />
                                        <textarea
                                            className="asd-textarea"
                                            rows={2}
                                            placeholder="Admin note for refund history..."
                                            value={refundActionNote}
                                            onChange={(e) => setRefundActionNote(e.target.value)}
                                        />
                                        {STATUS_TRANSITIONS[selectedRefund.status].includes('Rejected') && (
                                            <input
                                                className="asd-input"
                                                placeholder="Rejection reason (required if rejecting)..."
                                                value={refundRejectReason}
                                                onChange={(e) => setRefundRejectReason(e.target.value)}
                                            />
                                        )}
                                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                                            {STATUS_TRANSITIONS[selectedRefund.status].map((nextSt) => (
                                                <button
                                                    key={nextSt}
                                                    disabled={actionBusy}
                                                    className={`asd-btn asd-btn-sm ${
                                                        nextSt === 'Rejected' ? 'asd-btn-danger'
                                                            : (nextSt === 'Approved' || nextSt === 'Completed') ? 'asd-btn-success'
                                                                : 'asd-btn-primary'
                                                    }`}
                                                    onClick={() => handleRefundTransition(nextSt)}
                                                >
                                                    Mark {nextSt}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="asd-info-box">
                                <h4>Refund Status History</h4>
                                {(selectedRefund.history || []).length === 0 ? (
                                    <div style={{ fontSize: '12px', color: '#777' }}>No history yet.</div>
                                ) : (
                                    selectedRefund.history.slice().reverse().map((h, i) => (
                                        <div key={i} className="asd-info-row" style={{ borderBottom: '1px solid #EFE8DF', padding: '5px 0' }}>
                                            <span><strong>{h.status}</strong> — {h.note} ({h.actor})</span>
                                            <span style={{ color: '#888', fontSize: '11px', whiteSpace: 'nowrap' }}>{formatDate(h.timestamp)}</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Evidence Lightbox */}
            {lightboxImg && (
                <div className="asd-modal-overlay" onClick={() => setLightboxImg('')}>
                    <img
                        src={lightboxImg}
                        alt="Evidence preview"
                        style={{ maxWidth: '90vw', maxHeight: '85vh', borderRadius: '10px', border: '2px solid #FFF' }}
                    />
                </div>
            )}
        </div>
    );
};

export default AdminSupportDashboard;
